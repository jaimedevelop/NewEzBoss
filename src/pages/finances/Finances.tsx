import { registerKey } from '../pointOfSale/registerKey';
import { mergePosReceipts } from './posReceipts';
import { DOCUMENTS_UPDATED_EVENT, estimatesApiRequest } from '../../services/estimates/estimatesApi';
import type { ApiEstimateRow } from '../../services/estimates/estimates.mapper';
import { receiptNumber } from '../pointOfSale/receiptNumber';
import { EzBossLoader } from '../../mainComponents/ui/EzBossLoader';
import { InputField } from '../../mainComponents/forms/InputField';
import CellDetails from './CellDetails';
import LinkedPaymentCell, { paymentCellText, PaymentStatus } from './LinkedPaymentCell';
import { Link } from 'react-router-dom';
import { Fragment, useEffect, useRef, useState } from 'react';
import { DollarSign, Search, Plus, Upload,  FileText, Trash2, X, ArrowUp, ArrowDown, ArrowUpDown, ChevronDown } from 'lucide-react';
import { formatPayment, paymentInput, paymentAmount } from './payment';
import { dateInput } from './dateTime';
import { nextFinanceSort, sortFinanceRows, type FinanceSort } from './financeSort';
import { useFinanceAutosave } from './useFinanceAutosave';
import VariableHeader from '../../mainComponents/ui/VariableHeader';
import ModalPortal from '../../mainComponents/ui/ModalPortal';
import { CLIENTS_UPDATED_EVENT, clientsApiRequest as request } from '../../services/clients/clientsApi';
import { useAuthContext } from '../../contexts/AuthContext';
import { columns, emptyData, matchColumns, mapRows, readImport, type Field, type ImportSheet, type LedgerRow, type RowData } from './ledger';

const button = 'inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50';
const cellInput = 'h-7 w-full min-w-0 border-0 bg-transparent px-2 text-xs text-gray-500 placeholder:text-gray-300 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-blue-500 disabled:cursor-default disabled:opacity-75';
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900';

function financeRecordLabel(row: LedgerRow) {
  const { invoice, estimate, poNumber, completedFor, serviceAddress } = row.data;
  if (invoice?.trim()) return `Invoice ${invoice.trim()}`;
  if (estimate?.trim()) return `Estimate ${estimate.trim()}`;
  if (poNumber?.trim()) return `P.O. ${poNumber.trim()}`;
  const description = completedFor?.trim() || serviceAddress?.trim();
  return description ? `Finance record for ${description}` : 'Finance record';
}

export default function Finances() {
  const { currentUser, canPerform, membershipId } = useAuthContext();
  const [rows, setRows] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshIssue, setRefreshIssue] = useState<'stale' | 'receipts' | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const refreshRows = useRef<() => void>(() => {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [paymentFocus, setPaymentFocus] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [dateSort, setDateSort] = useState<'asc' | 'desc'>('desc');
  const [columnSort, setColumnSort] = useState<FinanceSort | null>(null);
  const autosave = useFinanceAutosave(`${currentUser?.uid ?? 'signed-out'}:${membershipId ?? 'default'}`, !!currentUser && canPerform('write:finances') && !loading && !loadFailed);
  const savedRows = useRef(autosave.savedRows);
  savedRows.current = autosave.savedRows;
  const reconcile = autosave.reconcile;
  const [sheets, setSheets] = useState<ImportSheet[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [mapping, setMapping] = useState<Record<Field, string>>(matchColumns([]));
  const pendingImport = useRef<{ signature: string; records: { id: string; data: RowData }[] } | null>(null);
  const [deleteFeedback, setDeleteFeedback] = useState<{ message: string; failed: boolean } | null>(null);
  const [deleteRow, setDeleteRow] = useState<LedgerRow | null>(null);

  const canReadSales = canPerform('read:estimates');
  useEffect(() => {
    setRows([]); setLoading(true); setLoadFailed(false); setError('');
    setRefreshIssue(null); setRefreshing(false);
    setSheets([]); setDeleteRow(null); setDeleteFeedback(null);
    if (!currentUser?.uid) { setLoading(false); return; }
    const storageKey = registerKey(currentUser.uid, membershipId);
    let loaded = false;
    let pending: AbortController | undefined;
    const loadRows = async (signal: AbortSignal) => {
      const register = canReadSales ? import('../pointOfSale/register').catch(() => null) : null;
      const rows = await request<LedgerRow[]>('/finance-records', { signal });
      if (!canReadSales) return { rows };
      try {
        const module = await register;
        if (!module) return { rows, receiptsUnavailable: true };
        const ids = new Map<string, string>();
        for (const sale of module.readRegister(storageKey).transactions ?? []) {
          if (sale.sourceId) ids.set(String(sale.sourceId), sale.requestId);
        }
        if (!ids.size) return { rows };
        const known = new Set(rows.map(row => String(row.estimateId)));
        if ([...ids.keys()].every(id => known.has(id))) return { rows: mergePosReceipts(rows, ids, []) };
        const sales = await estimatesApiRequest<ApiEstimateRow[]>('/estimates?estimateState=point-of-sale&summary=true', { signal, cache: 'no-store' });
        return { rows: mergePosReceipts(rows, ids, sales) };
      } catch {
        return { rows, receiptsUnavailable: true };
      }
    };
    const refresh = async () => {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      const savedAtStart = savedRows.current;
      setRefreshing(true);
      if (!loaded) setLoading(true);
      try {
        const { rows, receiptsUnavailable } = await loadRows(controller.signal);
        if (controller.signal.aborted) return;
        const ids = new Set(rows.map(row => row.id));
        const savedIds = new Set(savedRows.current.map(row => row.id));
        setRows(previous => [...rows, ...previous.filter(row => row.version === 0 && !row.receiptOnly &&
          !ids.has(row.id) && !savedIds.has(row.id))]);
        reconcile(savedAtStart, rows);
        loaded = true;
        setLoadFailed(false);
        setRefreshIssue(receiptsUnavailable ? 'receipts' : null);
      } catch {
        if (controller.signal.aborted) return;
        setLoadFailed(!loaded);
        setRefreshIssue(loaded ? 'stale' : null);
      } finally {
        if (pending === controller) pending = undefined;
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    };
    const onVisible = () => { if (!document.hidden && !pending) void refresh(); };
    const onRegister = (event: StorageEvent) => { if (event.key === storageKey) void refresh(); };
    const interval = window.setInterval(onVisible, 15_000);
    refreshRows.current = refresh;
    void refresh();
    window.addEventListener('storage', onRegister);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);
    window.addEventListener(DOCUMENTS_UPDATED_EVENT, refresh);
    window.addEventListener(CLIENTS_UPDATED_EVENT, refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      pending?.abort();
      refreshRows.current = () => {};
      window.clearInterval(interval);
      window.removeEventListener('storage', onRegister);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
      window.removeEventListener(DOCUMENTS_UPDATED_EVENT, refresh);
      window.removeEventListener(CLIENTS_UPDATED_EVENT, refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [currentUser?.uid, membershipId, canReadSales, reconcile]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save records.'); }
    finally { setBusy(false); }
  }
  function removeRow(row: LedgerRow) {
    setDeleteFeedback(null);
    void run(async () => {
      const label = financeRecordLabel(row);
      try {
        if (row.version !== 0) await request(`/finance-records/${row.id}`, { method: 'DELETE' });
        setRows(previous => previous.filter(item => item.id !== row.id));
        autosave.forget(row.id);
        setDeleteFeedback({ message: `${label} was deleted successfully.`, failed: false });
      } catch (err) {
        const reason = err instanceof Error ? ` ${err.message}` : '';
        setDeleteFeedback({ message: `${label} could not be deleted.${reason}`, failed: true });
      } finally {
        setDeleteRow(null);
      }
    });
  }

  const sheet = sheets[sheetIndex];
  const preview = sheet ? mapRows(sheet, mapping) : [];
  const mapped = Object.values(mapping).filter(Boolean);
  const duplicateMapping = new Set(mapped).size !== mapped.length;
  const oversized = new TextEncoder().encode(JSON.stringify({ records: preview.map(data => ({ id: '00000000-0000-4000-8000-000000000000', data })) })).length > 900000;
  const serverRows = new Map(rows.map(row => [row.id, row]));
  const saved = autosave.savedRows.filter(row => (serverRows.get(row.id)?.version ?? -1) < row.version);
  const mergedRows = [...new Map([...rows, ...saved, ...Object.values(autosave.drafts)]
    .map(row => [row.id, row])).values()].map(row => {
      const current = serverRows.get(row.id);
      return current?.version ? { ...row, paymentSummary: current.paymentSummary, posRequestId: current.posRequestId } : row;
    });
  const filtered = mergedRows.filter(row => (row.posRequestId && receiptNumber(row.posRequestId).toLowerCase().includes(search.toLowerCase())) || columns.some(([key]) => (row.paymentSummary && ['invoiceValue', 'payment', 'paymentMethod', 'paymentDate'].includes(key) ? paymentCellText(row.paymentSummary, key as Field) : row.data[key] ?? '').toLowerCase().includes(search.toLowerCase())));

  const dateSorted = sortFinanceRows(filtered, { column: 'date', direction: dateSort });
  const visible = columnSort ? sortFinanceRows(dateSorted, columnSort) : dateSorted;
  const activeSort = columnSort ?? { column: 'date', direction: dateSort };

  const sortHeader = (key: Field, label: string) => {
    const active = activeSort.column === key;
    const Icon = active ? activeSort.direction === 'asc' ? ArrowUp : ArrowDown : ArrowUpDown;
    const next = nextFinanceSort(columnSort, key);
    const nextLabel = next ? next.direction === 'asc' ? 'ascending' : 'descending' : 'default date order';
    return <th key={key} scope="col" aria-sort={active ? activeSort.direction === 'asc' ? 'ascending' : 'descending' : 'none'} className={`h-8 whitespace-nowrap border-b border-r border-gray-200 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider ${active ? 'text-orange-700' : ''}`}>
      <button type="button" onClick={() => setColumnSort(next)} aria-label={`${label}: ${active ? activeSort.direction === 'asc' ? 'Ascending' : 'Descending' : 'Unsorted'}. Click for ${nextLabel}`} title={`Click for ${nextLabel}`} className="flex w-full items-center gap-1 rounded text-left uppercase hover:text-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500">
        {label}<Icon aria-hidden="true" className={`h-3 w-3 shrink-0 ${active ? '' : 'opacity-40'}`} />
      </button>
    </th>;
  };


  return <div className="space-y-8">
    <VariableHeader title="Finances" subtitle="Manage your company’s finance records." Icon={DollarSign} />
    <div className="max-w-7xl mx-auto space-y-6">
    <div hidden={autosave.status === 'idle'} role="status" aria-live="polite" className={`${autosave.status === 'idle' ? 'hidden' : 'flex'} min-h-5 items-center gap-2 text-xs ${autosave.status === 'failed' ? 'text-red-700' : autosave.status === 'saved' ? 'text-green-700' : 'text-gray-600'}`}>
      {autosave.status === 'saving' && <><EzBossLoader size={14} className="animate-spin" />Saving...</>}
      {autosave.status === 'saved' && 'Autosaved.'}
      {autosave.status === 'failed' && <>Failed to save <span>{autosave.storageFailed ? '— changes remain on this page.' : '— changes kept locally.'}</span><button className="underline" onClick={autosave.retry}>Retry</button></>}
    </div>
    {autosave.storageFailed && <p role="alert" className="text-xs text-red-700">Browser storage is unavailable. Keep this page open until changes are saved.</p>}
    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
    {loadFailed && <p role="alert" className="text-sm text-red-700">Finance records could not be loaded.</p>}
    {refreshIssue && <p role="alert" className="text-sm text-red-700">{refreshIssue === 'stale'
      ? 'Could not refresh Finances. The displayed records may be out of date.'
      : 'Some POS receipts could not be loaded. Retry to refresh the full list.'}</p>}
    {notice && <div role="status" className="text-sm text-green-700">{notice}</div>}
    <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col md:flex-row gap-4">
      <div className="relative flex-1 min-w-0">
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <InputField className="pl-10 pr-10" aria-label="Search finance records" aria-describedby="finance-search-hint" placeholder="Search records..." value={search} onChange={event => setSearch(event.target.value)} />
          {search && <button type="button" aria-label="Clear record search" onClick={event => { setSearch(''); event.currentTarget.parentElement?.querySelector('input')?.focus(); }} className="absolute right-1 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 focus:outline-none focus:ring-2 focus:ring-orange-500"><X aria-hidden="true" className="h-4 w-4" /></button>}
        </div>
        <p id="finance-search-hint" className="mt-1.5 text-xs text-gray-500">Search by estimate or invoice number, P.O. number, receipt number, customer, service address, payment, method, date, or agent.</p>
      </div>
      <div className="relative w-full self-start md:w-48 md:shrink-0">
        <ArrowUpDown aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-orange-600" />
        <select aria-label="Sort finance records by date" value={columnSort ? '' : dateSort} onChange={event => { setDateSort(event.target.value as 'asc' | 'desc'); setColumnSort(null); }} className="block w-full appearance-none rounded-md border border-orange-200 bg-orange-50 py-2 pl-9 pr-8 text-sm font-medium leading-5 text-orange-700 hover:bg-orange-100 focus:outline-none focus:ring-2 focus:ring-orange-500 cursor-pointer">
          {columnSort && <option value="" disabled>Column sort</option>}
          <option value="asc">Date Ascending</option>
          <option value="desc">Date Descending</option>
        </select>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-orange-600" />
      </div>
      <div className="flex shrink-0 items-start gap-2">
        <label className={`${button} cursor-pointer bg-white ${busy || loading ? 'opacity-50' : ''}`}><Upload size={16} /> Import file
          <input type="file" className="sr-only" accept=".xlsx,.xls,.csv,.json" disabled={!canPerform('write:finances') || busy || loading || loadFailed || !currentUser} onChange={event => {
            const file = event.target.files?.[0]; event.target.value = '';
            if (file) void run(async () => { const result = await readImport(file); if (!result.some(item => item.rows.length)) throw new Error('The file has no data rows.'); pendingImport.current = null; setSheets(result); setSheetIndex(0); setMapping(matchColumns(result[0].headers)); });
          }} />
        </label>
        <button aria-label="Add row" title="Add row" className="inline-flex items-center justify-center rounded-lg border border-orange-600 bg-orange-600 p-2 text-white hover:bg-orange-700 disabled:opacity-50" disabled={!canPerform('write:finances') || busy || loading || loadFailed || !currentUser} onClick={() => { setSearch(''); setRows(previous => [...previous, { id: crypto.randomUUID(), version: 0, data: emptyData() }]); }}><Plus size={20} /></button>
      </div>
    </div>
    <div className="space-y-2">
    {!canPerform('write:finances') && <p className="text-xs text-gray-500">Finance records are read-only.</p>}
    <div className="flex items-center justify-between gap-2">
      <p className="text-sm text-gray-500" role="status">{visible.length} of {mergedRows.length} rows</p>
      <button type="button" className={button} disabled={refreshing || !currentUser} onClick={() => refreshRows.current()}>
        {refreshing ? 'Refreshing…' : loadFailed || refreshIssue ? 'Retry refresh' : 'Refresh'}
      </button>
    </div>
    </div>
    <div className="max-h-[70vh] overflow-auto rounded-lg border border-gray-200 bg-white shadow-sm">
      <table className="w-full table-fixed border-collapse text-left text-xs" style={{ minWidth: 1924 }}>
        <colgroup>{columns.map(([key]) => <Fragment key={key}><col style={{ width: ['date', 'paymentDate', 'jobCompletionDate'].includes(key) ? 112 : key === 'estimate' || key === 'invoice' ? 160 : key === 'serviceAddress' ? 220 : key === 'completedFor' ? 180 : key === 'paymentMethod' || key === 'poNumber' ? 120 : 100 }} />{key === 'poNumber' && <col style={{ width: 180 }} />}{key === 'payment' && <col style={{ width: 80 }} />}</Fragment>)}<col style={{ width: 48 }} /></colgroup>
        <thead className="sticky top-0 z-10 bg-gray-50 text-gray-500"><tr>{columns.map(([key, label]) => <Fragment key={key}>{sortHeader(key, key === 'jobCompletionDate' ? 'Completion Date' : label)}{key === 'poNumber' && <th scope="col" className="border-b border-r px-2 text-[10px] uppercase tracking-wider">Receipt #</th>}{key === 'payment' && <th scope="col" className="border-b border-r border-gray-200 px-2 text-center text-[10px] uppercase tracking-wider">Status</th>}</Fragment>)}<th scope="col" className="border-b border-gray-200 px-2 py-1 text-center text-[10px] font-semibold uppercase tracking-wider">Actions</th></tr></thead>
        <tbody>{visible.map(row => <tr key={row.id} className="group transition-colors hover:bg-gray-50 focus-within:bg-blue-50/40">
          {columns.map(([key, label]) => {
            const isMoney = key === 'payment' || key === 'invoiceValue';
            const isDocument = key === 'estimate' || key === 'invoice';
            const documentId = key === 'estimate' ? row.estimateId : key === 'invoice' ? row.invoiceId : null;
            const isDate = ['date', 'paymentDate', 'jobCompletionDate'].includes(key);
            const dateValue = row.data[key] ?? '';
            const normalizedDate = isDate ? dateInput(dateValue) : '';
            const validDate = !dateValue || !!normalizedDate;
            const cell = <input aria-label={label} placeholder={isDate ? undefined : '—'} title={isDate && !validDate ? `Existing date: ${dateValue}. Enter a date to replace it.` : undefined} type={isDate ? 'date' : 'text'} inputMode={isMoney ? 'decimal' : undefined} className={`${cellInput} ${isMoney ? '!text-gray-900 text-right font-semibold tabular-nums' : isDocument ? '!text-blue-600 font-semibold' : key === 'completedFor' ? '!text-gray-900 font-semibold' : ''}`} maxLength={2000} disabled={row.receiptOnly || busy || !canPerform('write:finances') || (key === 'jobCompletionDate' && !!(row.estimateId || row.invoiceId))} value={isDate ? validDate ? normalizedDate : '' : isMoney ? paymentFocus === `${row.id}:${key}` ? paymentInput(row.data[key] ?? '') : formatPayment(row.data[key] ?? '') : row.data[key] ?? ''} onFocus={() => { if (isMoney) setPaymentFocus(`${row.id}:${key}`); }} onBlur={() => { if (isMoney) { setPaymentFocus(null); const formatted = formatPayment(row.data[key] ?? ''); if (formatted !== row.data[key]) autosave.change(row, { ...row.data, [key]: formatted }); } }} onChange={event => autosave.change(row, { ...row.data, [key]: event.target.value })} />;
            return <Fragment key={key}><td className="h-7 border-b border-r border-gray-100 p-0 align-middle">
              <div className="flex h-7 min-w-0 items-center">
              {isDocument && <FileText size={13} aria-hidden="true" className="ml-2 shrink-0 text-blue-500" />}
              {row.paymentSummary && ['invoiceValue', 'payment', 'paymentMethod', 'paymentDate'].includes(key) ? <LinkedPaymentCell summary={row.paymentSummary} field={key} /> : documentId ? <CellDetails value={row.data[key]} overflowOnly><Link to={`/estimates/${encodeURIComponent(documentId)}`} aria-label={`Open ${label.toLowerCase()} ${row.data[key]}`} className="block truncate px-2 py-1 font-medium text-orange-600 hover:underline" >{row.data[key] || `Open ${label.toLowerCase()}`}</Link></CellDetails> : <CellDetails value={isMoney ? formatPayment(row.data[key] ?? '') : isDate && validDate ? normalizedDate : row.data[key] ?? ''} overflowOnly>{cell}</CellDetails>}
              </div>
              {isDate && !validDate && <span className="block truncate px-2 text-xs text-gray-500" title={dateValue}>{dateValue}</span>}
            </td>{key === 'poNumber' && <td className="border-b border-r border-gray-100 px-2 font-mono text-xs">{row.posRequestId ? receiptNumber(row.posRequestId) : '—'}</td>}{key === 'payment' && <td className="border-b border-r border-gray-100 p-0"><PaymentStatus refunded={Boolean(row.posRequestId && row.paymentSummary?.refunded)} paid={row.paymentSummary?.paid ?? paymentAmount(row.data.payment) ?? 0} total={row.paymentSummary?.total ?? paymentAmount(row.data.invoiceValue)} /></td>}</Fragment>;
          })}
          <td className="border-b border-gray-100 px-2 py-0"><div className="flex h-7 items-center justify-center gap-2"><button className="rounded p-1 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40" aria-label="Delete row" title={row.receiptOnly ? 'Manage payments on the POS receipt' : autosave.drafts[row.id] ? 'Save pending changes before deleting' : 'Delete row'} disabled={row.receiptOnly || busy || !!autosave.drafts[row.id] || !canPerform('delete:finances')} onClick={() => {
            if (row.version === 0) removeRow(row);
            else setDeleteRow(row);
          }}><Trash2 size={14} /></button></div></td>
        </tr>)}</tbody>
      </table>
      {!visible.length && <div className="p-8 text-center text-sm text-gray-500">{loading ? 'Loading records…' : rows.length ? 'No matching records.' : 'No finance records yet. Import your spreadsheet or add your first row.'}</div>}
    </div>
    </div>
    {deleteFeedback && <div className={`fixed inset-x-4 top-20 z-[100] ml-auto flex max-w-md items-start gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg sm:left-auto sm:w-full ${deleteFeedback.failed ? 'border-red-300 bg-red-100 text-red-900' : 'border-green-300 bg-green-100 text-green-900'}`}>
      <div className="max-h-[50vh] flex-1 overflow-auto break-words" role={deleteFeedback.failed ? 'alert' : 'status'}>{deleteFeedback.message}</div>
      <button type="button" aria-label="Dismiss deletion message" className="shrink-0 rounded focus-visible:outline focus-visible:outline-2" onClick={() => setDeleteFeedback(null)}><X size={18} /></button>
    </div>}
    {(sheet || deleteRow) && <ModalPortal><div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4"><section role="dialog" aria-modal="true" aria-labelledby="finance-dialog-title" className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
      <div className="mb-5 flex items-center justify-between"><h2 id="finance-dialog-title" className="text-lg font-semibold">{deleteRow ? 'Delete finance record?' : 'Match import columns'}</h2><button aria-label="Close dialog" disabled={busy} onClick={() => { setSheets([]); setDeleteRow(null); }}><X size={20} /></button></div>
      {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
      {deleteRow && <><p className="text-sm text-gray-600">{financeRecordLabel(deleteRow)} will be permanently removed from your finances table.</p><div className="mt-6 flex justify-end gap-3"><button className={button} disabled={busy} onClick={() => setDeleteRow(null)}>Cancel</button><button className={`${button} bg-red-600 text-white`} disabled={busy || !canPerform('delete:finances')} onClick={() => removeRow(deleteRow)}>Delete row</button></div></>}
      {sheet && <>
        <p className="mb-4 text-sm text-gray-600">Choose which source column fills each table column. Unmatched columns can be skipped. Imports append rows to your existing records.</p>
        <label className="mb-5 block text-sm font-medium">Worksheet<select className={`${input} mt-1`} value={sheetIndex} disabled={busy} onChange={event => { const index = Number(event.target.value); setSheetIndex(index); setMapping(matchColumns(sheets[index].headers)); }}>{sheets.map((item, index) => <option key={index} value={index}>{item.name} ({item.rows.length} rows)</option>)}</select></label>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{columns.map(([key, label]) => <label key={key} className="text-sm font-medium">{label}<select className={`${input} mt-1`} disabled={busy} value={mapping[key]} onChange={event => setMapping({ ...mapping, [key]: event.target.value })}><option value="">Skip / leave blank</option>{sheet.headers.map((header, index) => <option key={index} value={index}>{header} (column {index + 1})</option>)}</select></label>)}</div>
        <p className="mb-2 mt-5 text-sm font-medium">Preview · {preview.length} rows to import</p>
        <div className="overflow-x-auto rounded-lg border"><table className="w-full text-left text-xs"><thead className="bg-gray-50"><tr>{columns.map(([key, label]) => <th key={key} className="whitespace-nowrap p-2">{label}</th>)}</tr></thead><tbody>{preview.slice(0, 5).map((row, index) => <tr key={index}>{columns.map(([key]) => <td key={key} className="max-w-xs truncate p-2">{row[key] || '—'}</td>)}</tr>)}</tbody></table></div>
        {duplicateMapping && <p role="alert" className="mt-3 text-sm text-red-700">Match each source column only once.</p>}
        {preview.some(row => Object.values(row).some(value => value.length > 2000)) && <p role="alert" className="mt-3 text-sm text-red-700">Some cells exceed 2,000 characters. Shorten them before importing.</p>}
        {(preview.length > 1000 || oversized) && <p role="alert" className="mt-3 text-sm text-red-700">This import is too large. Split it into files with at most 1,000 rows and less than 900 KB of mapped data.</p>}
        <div className="mt-6 flex justify-end"><button className={`${button} bg-blue-600 text-white`} disabled={!canPerform('write:finances') || busy || !preview.length || duplicateMapping || preview.length > 1000 || oversized || preview.some(row => Object.values(row).some(value => value.length > 2000))} onClick={() => void run(async () => {
          const signature = JSON.stringify(preview);
          if (pendingImport.current?.signature !== signature) pendingImport.current = { signature, records: preview.map(data => ({ id: crypto.randomUUID(), data })) };
          await request<LedgerRow[]>('/finance-records', { method: 'POST', body: JSON.stringify({ records: pendingImport.current.records }) });
          pendingImport.current = null; setSheets([]); setNotice(`Imported ${preview.length} rows.`);
        })}>{busy ? 'Importing…' : `Import ${preview.length} rows`}</button></div>
      </>}
    </section></div></ModalPortal>}
  </div>;
}
