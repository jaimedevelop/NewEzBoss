import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, X } from 'lucide-react';
import { useAuthContext } from '../../contexts/AuthContext';
import ClientSelectModal from '../estimates/components/estimateDashboard/estimateTab/ClientSelectModal';
import { loadLeads, mutate, newLead, type Catalog, type Lead } from './api';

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
  relationship: '',
  from: '',
  to: '',
};

export default function Leads() {
  const { membershipId } = useAuthContext();
  return <Workspace key={membershipId} />;
}

function Workspace() {
  const { canPerform } = useAuthContext();
  const write = canPerform('write:estimates');
  const navigate = useNavigate();
  const [items, setItems] = useState<Lead[]>([]);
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
    loadLeads()
      .then((result) => {
        if (current) {
          setItems(result.items);
          setCatalog(result.catalog);
        }
      })
      .catch((e) => {
        if (current) setError(e.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [revision]);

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
  function save(item: Lead) {
    if (
      item.status === 'closed' &&
      !confirm('Close this lead and start an estimate?')
    )
      return;
    return run(async () => {
      await mutate(item.id, 'PUT', item);
      setEditing(null);
      if (item.status === 'closed')
        navigate('/estimates/new?leadId=' + item.id);
      else setRevision((r) => r + 1);
    });
  }
  function remove(item: Lead) {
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
  const query = filters.search.trim().toLowerCase();
  const filtered = items.filter(
    (item) =>
      (!filters.status || item.status === filters.status) &&
      (!filters.source || item.source === filters.source) &&
      (!filters.relationship || item.relationship === filters.relationship) &&
      (!filters.from || item.leadDate >= filters.from) &&
      (!filters.to || item.leadDate <= filters.to) &&
      ([
        item.leadName,
        item.customerName,
        item.customerEmail,
        item.customerPhone,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query) ||
        (!!query.replace(/\D/g, '') &&
          item.customerPhone
            .replace(/\D/g, '')
            .includes(query.replace(/\D/g, '')))),
  );
  if (byName) filtered.sort((a, b) => a.leadName.localeCompare(b.leadName));
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(filtered.length / 25) - 1),
  );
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
            {(kind === 'status' ? statuses : catalog[kind]).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        {kind !== 'status' && !view && (
          <button type="button" className={action} onClick={() => add(kind)}>
            + Add
          </button>
        )}
      </div>
    );
  }
  return (
    <section className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Leads</h1>
        {write && (
          <button
            className={primary}
            disabled={loading}
            onClick={() => open(newLead())}
          >
            <Plus size={17} /> New lead
          </button>
        )}
      </header>
      <div className="card p-4">
        <div className="flex flex-wrap gap-2">
          {(
            [
              'search',
              'status',
              'source',
              'relationship',
              'from',
              'to',
            ] as const
          ).map((key) => {
            const props = {
              className: control + ' capitalize',
              'aria-label': key,
              value: filters[key],
              onChange: (
                e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
              ) => {
                setPage(0);
                setFilters({ ...filters, [key]: e.target.value });
              },
            };
            return key === 'search' || key === 'from' || key === 'to' ? (
              <label
                key={key}
                className="flex items-center gap-1 text-sm capitalize"
              >
                {key !== 'search' && key}
                <input
                  {...props}
                  type={key === 'search' ? 'search' : 'date'}
                  placeholder="Search leads or customers"
                />
              </label>
            ) : (
              <select key={key} {...props}>
                <option value="">
                  All {key === 'status' ? 'statuses' : key + 's'}
                </option>
                {(key === 'status' ? statuses : catalog[key]).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            );
          })}
          <button
            className={action}
            onClick={() => {
              setFilters(initialFilters);
              setPage(0);
            }}
          >
            Clear
          </button>
        </div>
        {!editing && notice}
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="hidden bg-gray-50 text-gray-600 md:table-header-group">
              <tr>
                <th className="p-3">
                  <button onClick={() => setByName(false)}>Date ↓</button>
                </th>
                <th>
                  <button onClick={() => setByName(true)}>Lead name</button>
                </th>
                <th>Customer info</th>
                <th>Source</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(current * 25, current * 25 + 25).map((item) => (
                <tr
                  key={item.id}
                  className="grid gap-2 border-t py-3 md:table-row"
                >
                  <td className="md:p-3">{item.leadDate}</td>
                  <td>
                    <button className={action} onClick={() => open(item, true)}>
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
                    {item.source} {item.relationship}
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
                      {statuses.map((s) => (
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
                          (item.estimateId || write) && (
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
                                onClick={() => open(item)}
                              >
                                Edit
                              </button>
                              <button
                                className={action}
                                disabled={busy}
                                onClick={() =>
                                  save({ ...item, status: 'closed' })
                                }
                              >
                                Send to Estimates
                              </button>
                            </>
                          )}
                          {canPerform('delete:estimates') && (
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
        <div className="flex justify-between py-4 text-sm">
          <span>
            {loading
              ? 'Loading…'
              : filtered.length
                ? filtered.length + ' leads'
                : items.length
                  ? 'No matches'
                  : 'No leads yet'}
          </span>
          <div className="flex gap-3">
            <button disabled={!current} onClick={() => setPage(current - 1)}>
              Previous
            </button>
            {current + 1}
            <button
              disabled={(current + 1) * 25 >= filtered.length}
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
                {editing.status !== 'closed' && (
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
