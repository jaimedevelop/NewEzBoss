import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, Plus, Search, UsersRound, X } from 'lucide-react';
import { useAuthContext } from '../../contexts/AuthContext';
import VariableHeader from '../../mainComponents/ui/VariableHeader';
import ClientSelectModal from '../estimates/components/estimateDashboard/estimateTab/ClientSelectModal';
import { loadLead, loadLeads, type LeadSummary, mutate, newLead, type Catalog, type Lead } from './api';

const control =
  'rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 focus:ring-2 focus:ring-orange-400';
const primary =
  'inline-flex items-center justify-center gap-1 rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50';
const action = 'text-sm font-medium text-orange-700 hover:underline';
const statuses = ['pending', 'active', 'closed'];
const initialFilters = {
  search: '',
  status: '',
  source: '',
  from: '',
  to: '',
};

export default function Leads() {
  const { membershipId } = useAuthContext();
  return <Workspace key={membershipId} />;
}

function Workspace() {
  const { canPerform } = useAuthContext();
  const write = canPerform('write:leads');
  const handoff = write && canPerform('read:estimates') && canPerform('write:estimates');
  const choices = handoff ? statuses : statuses.slice(0, 2);
  const [total, setTotal] = useState(0);
  const navigate = useNavigate();
  const [items, setItems] = useState<LeadSummary[]>([]);
  const [catalog, setCatalog] = useState<Catalog>({
    source: [],
    relationship: [],
  });
  const [editing, setEditing] = useState<Lead | null>(null);
  const [view, setView] = useState(false);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(0);
  const [byName, setByName] = useState(false);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    const timer = window.setTimeout(() => loadLeads(filters, page, byName)
      .then((result) => {
        if (current) {
          if (page && !result.items.length) setPage(0);
          setTotal(result.total);
          setItems(result.items);
          setCatalog(result.catalog);
        }
      })
      .catch((e) => {
        if (current) { setItems([]); setTotal(0); setError(e.message); }
      })
      .finally(() => {
        if (current) setLoading(false);
      }), filters.search ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      current = false;
    };
  }, [revision, filters, page, byName]);

  function open(item: Lead, readonly = false) {
    setError('');
    setView(readonly);
    setEditing(item);
  }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save changes.');
    } finally {
      setBusy(false);
    }
  }
  function save(item: LeadSummary) {
    if (
      item.status === 'closed' &&
      !confirm('Close this lead and start an estimate?')
    )
      return;
    return run(async () => {
      const full = 'notes' in item ? item : await loadLead(item.id);
      // Submit the version displayed in the row, even if the detail changed.
      await mutate(item.id, 'PUT', {...full, status: item.status, version: item.version});
      setEditing(null);
      if (item.status === 'closed')
        navigate('/estimates/new?leadId=' + item.id);
      else setRevision((r) => r + 1);
    });
  }
  function remove(item: LeadSummary) {
    if (confirm('Delete ' + item.leadName + '?'))
      void run(async () => {
        await mutate(item.id, 'DELETE', { version: item.version });
        setRevision((r) => r + 1);
      });
  }
  function add(kind: keyof Catalog) {
    const label = prompt('New ' + kind + ' name')?.trim();
    if (label && editing)
      void run(async () => {
        setCatalog(await mutate<Catalog>('options', 'POST', { kind, label }));
        setEditing({
          ...editing,
          [kind]: label,
          detail: '',
          ...(kind === 'source' ? { relationship: '', referrer: '' } : {}),
        });
      });
  }
  function openRow(item: LeadSummary, readonly = false) {
    void run(async () => open(await loadLead(item.id), readonly));
  }
  const current = page;
  const notice = error && (
    <div role="alert" className="my-3 text-sm text-red-700">
      {error}{' '}
      {!editing && (
        <button className={action} onClick={() => setRevision((r) => r + 1)}>
          Retry
        </button>
      )}
    </div>
  );
  function field(
    key: keyof ReturnType<typeof newLead>,
    title: string,
    type = 'text',
    required = false,
  ) {
    if (!editing) return null;
    return (
      <label className="grid gap-1 text-sm">
        {title}
        {required ? ' *' : ''}
        <input
          className={control + ' w-full'}
          type={type}
          required={required}
          value={editing[key]}
          maxLength={key === 'leadName' ? 150 : 4000}
          onChange={(e) => setEditing({ ...editing, [key]: e.target.value })}
        />
      </label>
    );
  }
  function select(kind: 'source' | 'relationship' | 'status', title: string) {
    if (!editing) return null;
    return (
      <div className="flex items-end gap-2">
        <label className="grid flex-1 gap-1 text-sm">
          {title} *
          <select
            required
            className={control + ' capitalize'}
            value={editing[kind]}
            onChange={(e) =>
              setEditing({
                ...editing,
                [kind]: e.target.value,
                ...(kind === 'source'
                  ? { relationship: '', referrer: '', detail: '' }
                  : kind === 'relationship'
                    ? { detail: '' }
                    : {}),
              })
            }
          >
            <option value="">Select</option>
            {(kind === 'status' ? (view ? statuses : choices) : catalog[kind]).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        {kind !== 'status' && !view && canPerform('manage:lead-sources') && (
          <button type="button" className={action} onClick={() => add(kind)}>
            + Add
          </button>
        )}
      </div>
    );
  }
  function filterProps(key: keyof typeof initialFilters) {
    return {
      value: filters[key],
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        setPage(0);
        setFilters({ ...filters, [key]: event.target.value });
      },
    };
  }

  return (
    <section className="space-y-8">
      <VariableHeader
        title="Leads"
        subtitle="Track customer inquiries and turn leads into estimates."
        Icon={UsersRound}
        compactWithMobileMenu
        rightAction={loading ? undefined : {
          label: 'New Lead',
          capability: 'write:leads',
          Icon: Plus,
          onClick: () => open(newLead()),
        }}
      />
      <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          {(['from', 'to'] as const).map((key) => (
            <label key={key} className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium capitalize text-gray-600 sm:flex-none sm:flex-row sm:items-center sm:gap-2">
              {key}
              <input type="date" className={control + ' min-w-0 w-full sm:w-auto'} {...filterProps(key)} />
            </label>
          ))}
          <button
            className={action + ' ml-auto max-sm:w-full max-sm:text-right'}
            onClick={() => {
              setFilters(initialFilters);
              setPage(0);
            }}
          >
            Clear filters
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-[1fr_10rem_10rem]">
          <div className="relative col-span-2 min-w-0 md:col-span-1">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              maxLength={200} aria-label="Search leads"
              placeholder="Search leads or customers"
              className="w-full rounded-md border border-gray-300 py-2 pl-10 pr-3 text-sm focus:ring-2 focus:ring-orange-500"
              {...filterProps('search')}
            />
          </div>
          {(['status', 'source'] as const).map((key) => (
            <select
              key={key}
              aria-label={key}
              className="min-w-0 cursor-pointer rounded-md border border-orange-200 bg-orange-50 px-2 py-2 text-sm font-medium capitalize text-orange-700 hover:bg-orange-100 focus:ring-2 focus:ring-orange-500"
              {...filterProps(key)}
            >
              <option value="">{key === 'status' ? 'All statuses' : 'All sources'}</option>
              {(key === 'status' ? statuses : catalog.source).map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          ))}
        </div>
      </div>
      {!editing && notice}
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="block w-full divide-y divide-gray-200 text-left text-sm text-gray-500 md:table md:min-w-[960px]">
            <thead className="hidden border-b border-gray-200 bg-gray-50 md:table-header-group">
              <tr className="[&>th]:px-3 [&>th]:py-3 [&>th]:text-xs [&>th]:font-medium [&>th]:uppercase [&>th]:tracking-wider">
                <th aria-sort={byName ? 'none' : 'descending'}>
                  <button className="flex items-center gap-1 uppercase tracking-wider aria-pressed:text-orange-700" aria-pressed={!byName} onClick={() => setByName(false)}>
                    Date {!byName && <ArrowDown size={14} />}
                  </button>
                </th>
                <th aria-sort={byName ? 'ascending' : 'none'}>
                  <button className="flex items-center gap-1 uppercase tracking-wider aria-pressed:text-orange-700" aria-pressed={byName} onClick={() => setByName(true)}>
                    Lead name {byName && <ArrowUp size={14} />}
                  </button>
                </th>
                <th>Customer info</th>
                <th>Source</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-gray-100 bg-white md:table-row-group">
              {items.map((item) => (
                <tr
                  key={item.id}
                  className="grid gap-2 break-words p-4 transition-colors hover:bg-gray-50 md:table-row md:[&>td]:px-3 md:[&>td]:py-4"
                >
                  <td className="whitespace-nowrap">{item.leadDate}</td>
                  <td>
                    <button className="text-left font-medium text-gray-900 hover:text-orange-700" onClick={() => openRow(item, true)}>
                      {item.leadName}
                    </button>
                  </td>
                  <td>
                    {item.customerName}
                    <div className="text-xs text-gray-500">
                      {item.customerPhone} {item.customerEmail}
                    </div>
                  </td>
                  <td>
                    {item.source}
                    <div className="text-xs">{item.relationship}</div>
                  </td>
                  <td>
                    <select
                      aria-label={'Status for ' + item.leadName}
                      disabled={!write || busy || item.status === 'closed'}
                      value={item.status}
                      className={
                        'rounded-full px-2 py-1 capitalize ' +
                        (item.status === 'closed'
                          ? 'bg-gray-100'
                          : item.status === 'active'
                            ? 'bg-green-100 text-green-800'
                            : 'bg-amber-100 text-amber-800')
                      }
                      onChange={(e) =>
                        save({ ...item, status: e.target.value })
                      }
                    >
                      {(item.status === 'closed' ? statuses : choices).map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-3">
                      {item.status === 'closed' ? (
                        item.unavailable ? (
                          'Estimate unavailable'
                        ) : (
                          (item.estimateId ? canPerform('read:estimates') : handoff) && (
                            <button
                              className={action}
                              onClick={() =>
                                navigate(
                                  item.estimateId
                                    ? '/estimates/' + item.estimateId
                                    : '/estimates/new?leadId=' + item.id,
                                )
                              }
                            >
                              {item.estimateId
                                ? 'View estimate'
                                : 'Resume estimate'}
                            </button>
                          )
                        )
                      ) : (
                        <>
                          {write && (
                            <>
                              <button
                                className={action}
                                onClick={() => openRow(item)}
                              >
                                Edit
                              </button>
                              <button
                                className={action}
                                hidden={!handoff}
                                disabled={busy}
                                onClick={() =>
                                  save({ ...item, status: 'closed' })
                                }
                              >
                                Send to Estimates
                              </button>
                            </>
                          )}
                          {canPerform('delete:leads') && (
                            <button
                              disabled={busy}
                              className="text-red-700"
                              onClick={() => remove(item)}
                            >
                              Delete
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex justify-between border-t border-gray-200 p-4 text-sm text-gray-600 [&_button:disabled]:opacity-50">
          <span>
            {loading
              ? 'Loading…'
              : total
                ? total + ' leads'
                : Object.values(filters).some(Boolean)
                  ? 'No matches'
                  : 'No leads yet'}
          </span>
          <div className="flex gap-3">
            <button disabled={!current} onClick={() => setPage(current - 1)}>
              Previous
            </button>
            {current + 1}
            <button
              disabled={(current + 1) * 25 >= total}
              onClick={() => setPage(current + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>
      {editing && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-black/40 p-2 md:p-8">
          <form
            role="dialog"
            aria-label="Lead"
            className="mx-auto max-w-2xl space-y-4 rounded-xl bg-white p-5 shadow-xl"
            onSubmit={(e) => {
              e.preventDefault();
              if (!view) void save(editing);
            }}
          >
            <header className="flex justify-between">
              <h2 className="text-xl font-semibold">
                {view
                  ? 'Lead details'
                  : editing.version
                    ? 'Edit lead'
                    : 'New lead'}
              </h2>
              <button
                type="button"
                disabled={busy}
                aria-label="Close"
                onClick={() => {
                  if (view || confirm('Discard changes?')) {
                    setEditing(null);
                    setError('');
                  }
                }}
              >
                <X />
              </button>
            </header>
            <fieldset
              disabled={busy || view}
              className="grid gap-3 sm:grid-cols-2"
            >
              {field('leadDate', 'Date', 'date', true)}
              {field('leadName', 'Lead name', 'text', true)}
              {select('source', 'Source')}
              {select('status', 'Status')}
              {editing.source === 'Referral' && (
                <>
                  {select('relationship', 'Relationship')}
                  {field('referrer', 'Referred by')}
                </>
              )}
              {(editing.relationship === 'Other' ||
                editing.source === 'Other') &&
                field('detail', 'Source detail', 'text', true)}
              <div className="flex justify-between sm:col-span-2">
                <strong>Customer</strong>
                {!view && (
                  <button
                    type="button"
                    hidden={!editing.customerId && !canPerform('read:clients')}
                    className={action}
                    onClick={() =>
                      editing.customerId
                        ? setEditing({ ...editing, customerId: '' })
                        : setPicker(true)
                    }
                  >
                    {editing.customerId
                      ? 'Unlink client'
                      : 'Select existing client'}
                  </button>
                )}
              </div>
              {field('customerName', 'Customer name', 'text', true)}
              {field('customerPhone', 'Phone', 'tel', !editing.customerEmail)}
              {field('customerEmail', 'Email', 'email', !editing.customerPhone)}
              {field('serviceAddress', 'Service address')}
              {field('serviceAddress2', 'Unit')}
              {field('serviceCity', 'City')}
              {field('serviceState', 'State')}
              {field('serviceZipCode', 'ZIP code')}
              {(['jobDescription', 'notes'] as const).map((key) => (
                <label key={key} className="grid gap-1 text-sm sm:col-span-2">
                  {key === 'notes' ? 'Internal notes' : 'Job description'}
                  <textarea
                    className={control}
                    maxLength={4000}
                    value={editing[key]}
                    onChange={(e) =>
                      setEditing({ ...editing, [key]: e.target.value })
                    }
                  />
                </label>
              ))}
            </fieldset>
            {notice}
            {!view && (
              <footer className="flex justify-end gap-4">
                {handoff && editing.status !== 'closed' && (
                  <button
                    type="button"
                    disabled={busy}
                    className={action}
                    onClick={(e) => {
                      if (e.currentTarget.form?.reportValidity())
                        void save({ ...editing, status: 'closed' });
                    }}
                  >
                    Send to Estimates
                  </button>
                )}
                <button disabled={busy} className={primary}>
                  {editing.status === 'closed'
                    ? 'Close and start estimate'
                    : 'Save lead'}
                </button>
              </footer>
            )}
          </form>
        </div>
      )}
      {picker && editing && (
        <ClientSelectModal
          isOpen
          onClose={() => setPicker(false)}
          onSelectClient={(client) => {
            setEditing({
              ...editing,
              customerId: String(client.id),
              customerName: client.name || '',
              customerEmail: client.email || '',
              customerPhone: client.phoneMobile || client.phoneOther || '',
            });
            setPicker(false);
          }}
        />
      )}
    </section>
  );
}
