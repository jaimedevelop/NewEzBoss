import { primaryActionClass } from '../../../../mainComponents/ui/primaryActionClass';
import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { clientsApiRequest } from '../../../../services/clients/clientsApi';

type InspectionType = 'previous' | 'upcoming';
const statuses = {
    '': { label: 'Pending', color: 'bg-gray-100 text-gray-800' },
    passed: { label: 'Passed', color: 'bg-green-100 text-green-900' },
    needs_work: { label: 'Need Work', color: 'bg-yellow-100 text-yellow-900' },
    failed: { label: 'Failed', color: 'bg-red-100 text-red-900' },
};
type Inspection = {
    inspectionName: string;
    inspectionNumber: number;
    inspectionReason: string;
    status: keyof typeof statuses;
    failureReason: string;
    id: string;
    inspectorName: string;
    location: string;
    scheduledDate: string;
    inspectionType: InspectionType | null;
    notes: string;
    requiredItems: string;
    hasPunchList: boolean;
};
type Draft = Omit<Inspection, 'hasPunchList' | 'inspectionType' | 'inspectionName'> & { inspectionType: InspectionType; editing: boolean };
type Entry = { id: string; text: string; name?: string; location?: string; completed?: boolean; createdAt: string; itemNumber?: number; punchItemNumbers?: number[] };

const labels = { previous: 'Previous Inspection', upcoming: 'Upcoming Inspection' };
const input = 'block w-full rounded-lg border border-gray-300 p-2 mt-1';
const secondary = 'rounded-lg border border-gray-300 px-4 py-2 font-medium disabled:opacity-50';
const today = () => {
    const date = new Date();
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, '0')).join('-');
};
const typeOf = (row: Inspection) => row.inspectionType ?? (row.scheduledDate < today() ? 'previous' : 'upcoming');
const message = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

async function write<T>(path: string, method: 'POST' | 'PATCH', body: object) {
    return clientsApiRequest<T>(path, { method, body: JSON.stringify(body) });
}

export default function ProjectInspections({ projectId, canWrite }: { projectId: string; canWrite: boolean }) {
    const path = `/projects/${encodeURIComponent(projectId)}/inspections`;
    const [rows, setRows] = useState<Inspection[]>();
    const [revision, setRevision] = useState(0);
    const [loadError, setLoadError] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [draft, setDraft] = useState<Draft>();
    const [entries, setEntries] = useState<{ id: string; punch: boolean }>();
    const editor = useRef<HTMLFormElement>(null);

    useEffect(() => {
        if (draft?.id) editor.current?.focus();
    }, [draft?.id]);

    useEffect(() => {
        const controller = new AbortController();
        setLoadError('');
        void clientsApiRequest<Inspection[]>(path, { signal: controller.signal }).then(data => {
            if (!controller.signal.aborted) setRows(data);
        }).catch(error => {
            if (!controller.signal.aborted) setLoadError(message(error, 'Could not load inspections.'));
        });
        return () => controller.abort();
    }, [path, revision]);

    const openDraft = (row?: Inspection) => {
        setError('');
        if (row) {
            const { hasPunchList, inspectionName, ...editable } = row;
            setDraft({ ...editable, status: row.status ?? '', inspectionType: typeOf(row), editing: true });
            return;
        }
        setDraft({
            id: crypto.randomUUID(), inspectorName: '', location: '', scheduledDate: today(),
            inspectionType: 'upcoming', inspectionNumber: (rows?.length ?? 0) + 1, inspectionReason: '', status: '', failureReason: '', notes: '', requiredItems: '', editing: false,
        });
    };

    const saveDraft = async () => {
        if (!draft || saving) return;
        const { editing, id, scheduledDate, inspectionType, inspectionNumber, ...details } = draft;
        setSaving(true);
        setError('');
        try {
            const saved = editing
                ? await write<Inspection>(`${path}/${id}`, 'PATCH', details)
                : await write<Inspection>(path, 'POST', { ...details, id, scheduledDate, inspectionType });
            setRows(current => [...(current ?? []).filter(row => row.id !== saved.id), saved]);
            setDraft(undefined);
        } catch (error) {
            setError(message(error, 'Could not save the inspection.'));
        } finally {
            setSaving(false);
        }
    };

    const openPunchList = async (row: Inspection) => {
        if (saving) return;
        if (!row.hasPunchList) {
            setSaving(true);
            setError('');
            try {
                await write(`${path}/${row.id}/punch-list`, 'POST', {});
                setRows(current => current?.map(item => item.id === row.id ? { ...item, hasPunchList: true } : item));
            } catch (error) {
                setError(message(error, 'Could not create the punch list.'));
                return;
            } finally {
                setSaving(false);
            }
        }
        setEntries({ id: row.id, punch: true });
    };

    if (entries) {
        return <InspectionEntries path={`${path}/${entries.id}${entries.punch ? '/punch-list' : ''}/notes`}
            punch={entries.punch} canWrite={canWrite} onBack={() => setEntries(undefined)} />;
    }

    const sortedRows = [...(rows ?? [])].sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate) || a.id.localeCompare(b.id));
    return (
        <section aria-label="Inspections" className="space-y-4">
            <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-bold">Inspections</h2>
                {canWrite && rows && !draft && (
                    <button type="button" className={primaryActionClass} onClick={() => openDraft()} disabled={saving}>
                        <Plus size={20} aria-hidden="true" /> Add Inspection
                    </button>
                )}
            </div>
            {loadError ? <p role="alert">{loadError} <button className="underline" onClick={() => setRevision(value => value + 1)}>Retry</button></p>
                : !rows && <p role="status">Loading inspections…</p>}
            {error && <p role="alert" className="text-red-700">{error}</p>}
            {draft && canWrite && (
                <form ref={editor} tabIndex={-1} className="rounded-lg border bg-white p-4" onSubmit={event => { event.preventDefault(); void saveDraft(); }}>
                    <fieldset disabled={saving} className="space-y-4">
                        {!draft.editing && <>
                            <div role="group" aria-label="Inspection type" className="grid gap-2 sm:grid-cols-2">
                                {(['previous', 'upcoming'] as const).map(type => (
                                    <button type="button" key={type} aria-pressed={draft.inspectionType === type}
                                        className={`${draft.inspectionType === type ? primaryActionClass : secondary} min-h-12`}
                                        onClick={() => setDraft({ ...draft, inspectionType: type })}>{labels[type]}</button>
                                ))}
                            </div>
                            <label className="block">Date<input className={input} type="date" required min="0001-01-01" max="9999-12-31"
                                value={draft.scheduledDate} onChange={event => setDraft({ ...draft, scheduledDate: event.target.value })} /></label>
                        </>}
                        <div className="grid grid-cols-2 gap-3">
                            <label>Inspection Number<input className={input} readOnly value={`Inspection ${draft.inspectionNumber}`} /></label>
                            <label>Inspector Name<input className={input} required maxLength={250} value={draft.inspectorName}
                                onChange={event => setDraft({ ...draft, inspectorName: event.target.value })} /></label>
                        </div>
                        <label className="block">Reason for inspection<textarea className={input} maxLength={4000} value={draft.inspectionReason}
                            onChange={event => setDraft({ ...draft, inspectionReason: event.target.value })} /></label>
                        <label className="block">Location<input className={input} required maxLength={250} value={draft.location}
                            onChange={event => setDraft({ ...draft, location: event.target.value })} /></label>
                        <label className="block">Required Items<textarea className={input} rows={3} maxLength={4000} value={draft.requiredItems}
                            onChange={event => setDraft({ ...draft, requiredItems: event.target.value })} /></label>
                        <label className="block">Note<textarea className={input} rows={3} maxLength={4000} value={draft.notes}
                            onChange={event => setDraft({ ...draft, notes: event.target.value })} /></label>
                        <label className="block">Status<select className={`${input} ${statuses[draft.status].color}`} value={draft.status}
                            onChange={event => setDraft({ ...draft, status: event.target.value as Inspection['status'] })}>
                            {Object.entries(statuses).map(([value, status]) => <option key={value} value={value}>{status.label}</option>)}
                        </select></label>
                        {draft.status === 'failed' && <label className="block">Failure Reason<textarea className={input} required maxLength={4000} value={draft.failureReason}
                            onChange={event => setDraft({ ...draft, failureReason: event.target.value })} /></label>}
                        <div className="flex flex-wrap gap-2">
                            <button className={primaryActionClass} disabled={!draft.inspectorName.trim() || !draft.location.trim() || (draft.status === 'failed' && !draft.failureReason.trim())}>{saving ? 'Saving…' : 'Save Inspection'}</button>
                            <button type="button" className={secondary} onClick={() => { setDraft(undefined); setError(''); }}>Cancel</button>
                        </div>
                    </fieldset>
                </form>
            )}
            {rows?.length === 0 && !draft && <p>No inspections yet.</p>}
            {sortedRows.map(row => (
                <article key={row.id} className="space-y-2 rounded-lg border bg-white p-4 break-words">
                    <h3 className="font-semibold">{row.inspectionName || `Inspection ${row.inspectionNumber}`}</h3>
                    <span className={`inline-block rounded-full px-2 py-1 text-sm ${(statuses[row.status] ?? statuses['']).color}`}>
                        {(statuses[row.status] ?? statuses['']).label}
                    </span>
                    {row.inspectionReason && <p className="whitespace-pre-wrap">{row.inspectionReason}</p>}
                    {row.status === 'failed' && <p className="whitespace-pre-wrap">Failure Reason: {row.failureReason}</p>}
                    {row.inspectorName && <p>{row.inspectorName}</p>}
                    <time dateTime={row.scheduledDate}>{row.scheduledDate}</time>
                    {row.location && <p>{row.location}</p>}
                    {row.notes && <div><h4 className="font-medium">Note</h4><p className="whitespace-pre-wrap">{row.notes}</p></div>}
                    {row.requiredItems && <div><h4 className="font-medium">Required Items</h4><p className="whitespace-pre-wrap">{row.requiredItems}</p></div>}
                    <div className="flex flex-wrap gap-2 pt-2">
                        {canWrite && !draft && <button className={secondary} disabled={saving} onClick={() => openDraft(row)}>Edit Inspection</button>}
                        <button className={secondary} disabled={saving || !!draft} onClick={() => setEntries({ id: row.id, punch: false })}>Update Notes</button>
                        {(row.hasPunchList || canWrite) && <button className={secondary} disabled={saving || !!draft} onClick={() => void openPunchList(row)}>
                            {row.hasPunchList ? 'Open Punch List' : 'Create punchlist'}
                        </button>}
                    </div>
                </article>
            ))}
        </section>
    );
}

export function ProjectPunchList({ projectId, canWrite }: { projectId: string; canWrite: boolean }) {
    return <InspectionEntries path={`/projects/${encodeURIComponent(projectId)}/punch-list/notes`} punch canWrite={canWrite} />;
}

const entryCell = 'border-b border-r border-gray-100 px-3 py-2 align-top';
const itemHeading = 'flex items-center gap-2 font-semibold';
const itemField = 'w-full min-w-0 rounded-lg border border-gray-300 p-2 font-normal';

const formatItemNumber = (number: number) => String(number).padStart(3, '0');
const itemTitle = (entry: Entry) =>
    (entry.itemNumber === undefined ? '' : `${formatItemNumber(entry.itemNumber)} - `) + (entry.name || entry.text);

function InspectionEntries({ path, punch, canWrite, onBack }: { path: string; punch: boolean; canWrite: boolean; onBack?: () => void }) {
    const [rows, setRows] = useState<Entry[]>();
    const [draft, setDraft] = useState<{ id: string; text: string; name: string; location: string; item: boolean; punchItemNumbers?: number[] }>();
    const [error, setError] = useState('');
    const [statusError, setStatusError] = useState('');
    const [pendingStatus, setPendingStatus] = useState<Record<string, boolean>>({});
    const [loadError, setLoadError] = useState('');
    const [saving, setSaving] = useState(false);
    const [revision, setRevision] = useState(0);
    const numberedItems = (rows ?? []).filter(entry => entry.itemNumber !== undefined)
        .sort((a, b) => a.itemNumber! - b.itemNumber!);

    useEffect(() => {
        const controller = new AbortController();
        setLoadError('');
        void clientsApiRequest<Entry[]>(path, { signal: controller.signal }).then(data => {
            if (!controller.signal.aborted) setRows(data);
        }).catch(error => {
            if (!controller.signal.aborted) setLoadError(message(error, 'Could not load entries.'));
        });
        return () => controller.abort();
    }, [path, revision]);

    const setCompleted = async (entry: Entry, completed: boolean) => {
        if (!canWrite || entry.id in pendingStatus) return;
        setStatusError('');
        setPendingStatus(current => ({ ...current, [entry.id]: completed }));
        try {
            const saved = await write<Entry>(`${path}/${entry.id}`, 'PATCH', { completed });
            setRows(current => current?.map(row => row.id === saved.id ? saved : row));
        } catch (error) {
            setStatusError(message(error, 'Could not update the item.'));
        } finally {
            setPendingStatus(current => {
                const next = { ...current };
                delete next[entry.id];
                return next;
            });
        }
    };

    const save = async () => {
        if (saving || !draft?.text.trim() || (draft.item && (!draft.name.trim() || !draft.location.trim()))) return;
        setSaving(true);
        setError('');
        try {
            const { id, text, item, name, location } = draft;
            const saved = await write<Entry>(path, 'POST', { id, text, ...(item ? { kind: 'item', name, location } : { punchItemNumbers: draft.punchItemNumbers }) });
            setRows(current => [saved, ...(current ?? []).filter(row => row.id !== saved.id)]);
            setDraft(undefined);
        } catch (error) {
            setError(message(error, 'Could not save the entry.'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <section className="space-y-4">
            {onBack && <button className={secondary} onClick={onBack} disabled={saving}>Back to Inspections</button>}
            <h2 className="text-xl font-bold">{punch ? (onBack ? 'Inspection Punch List' : 'Punch-list') : 'Update Notes'}</h2>
            {loadError ? <p role="alert">{loadError} <button className="underline" onClick={() => setRevision(value => value + 1)}>Retry</button></p>
                : !rows && <p role="status">Loading…</p>}
            {error && <p role="alert" className="text-red-700">{error}</p>}
            {statusError && <p role="alert" className="text-red-700">{statusError}</p>}
            {rows && (punch ? !rows.some(entry => entry.completed !== undefined) : rows.length === 0) &&
                <p>{punch ? 'No punch-list items yet.' : 'No update notes yet.'}</p>}
            {rows && canWrite && !draft && <div className="flex flex-wrap gap-2">
                {punch && <button className={primaryActionClass} onClick={() => setDraft({ id: crypto.randomUUID(), text: '', name: '', location: '', item: true })}>Add Punch-list Item</button>}
                {(!punch || !onBack) && <button className={punch ? secondary : primaryActionClass}
                    onClick={() => setDraft({ id: crypto.randomUUID(), text: '', name: '', location: '', item: false })}>Add Update Note</button>}
            </div>}
            {draft && canWrite && <form className="space-y-2" onSubmit={event => { event.preventDefault(); void save(); }}>
                {draft.item ? <>
                    <div className={itemHeading}>
                        <input type="checkbox" disabled aria-hidden="true" className="shrink-0" />
                        <input className={itemField} aria-label="Name" placeholder="Name" required maxLength={250} value={draft.name} disabled={saving}
                            onChange={event => setDraft({ ...draft, name: event.target.value })} />
                    </div>
                    <label className="flex items-baseline gap-2">
                        <strong>Location:</strong>
                        <input className={itemField} required maxLength={250} value={draft.location} disabled={saving}
                            onChange={event => setDraft({ ...draft, location: event.target.value })} />
                    </label>
                    <label className="flex items-baseline gap-2">
                        <strong>Reason:</strong>
                        <textarea className={itemField} rows={3} required maxLength={4000} value={draft.text} disabled={saving}
                            onChange={event => setDraft({ ...draft, text: event.target.value })} />
                    </label>
                </> : <label className="block">Update Note
                    <textarea className={input} rows={3} required maxLength={4000} value={draft.text} disabled={saving}
                        onChange={event => setDraft({ ...draft, text: event.target.value })} />
                </label>}
                {punch && !onBack && !draft.item && numberedItems.length > 0 && <details className="rounded-lg border p-2">
                    <summary className="cursor-pointer">Punch-list items{draft.punchItemNumbers?.length ? ` (${draft.punchItemNumbers.length} selected)` : ''}</summary>
                    <div className="mt-2 max-h-52 space-y-2 overflow-y-auto">
                        {numberedItems.map(entry => {
                            const number = entry.itemNumber!;
                            const selected = draft.punchItemNumbers ?? [];
                            return <label key={entry.id} className="flex items-start gap-2">
                                <input type="checkbox" checked={selected.includes(number)} disabled={saving}
                                    onChange={event => setDraft({ ...draft, punchItemNumbers: event.target.checked
                                        ? [...selected, number] : selected.filter(value => value !== number) })} />
                                <span>{itemTitle(entry)}</span>
                            </label>;
                        })}
                    </div>
                </details>}
                <div className="flex flex-wrap gap-2">
                    <button className={primaryActionClass} disabled={saving || !draft.text.trim() || (draft.item && (!draft.name.trim() || !draft.location.trim()))}>{draft.item ? 'Save Item' : 'Save Note'}</button>
                    <button type="button" className={secondary} disabled={saving} onClick={() => { setDraft(undefined); setError(''); }}>Cancel</button>
                </div>
            </form>}
            {!!rows?.length && <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
                <table className="w-full min-w-[20rem] table-fixed border-collapse text-left text-sm" aria-label={punch ? 'Punch-list entries' : 'Update notes'}>
                    {punch && <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wider text-gray-600">
                        <tr>
                            <th scope="col" className={`${entryCell} w-2/5`}>Name</th>
                            <th scope="col" className={`${entryCell} w-1/4`}>Location</th>
                            <th scope="col" className={entryCell}>Reason</th>
                        </tr>
                    </thead>}
                    <tbody>{rows.map(entry => entry.completed !== undefined ? (
                        <tr key={entry.id} className="break-words">
                            <td className={entryCell}>
                                <label className={itemHeading}>
                                    <input type="checkbox" className="shrink-0" checked={pendingStatus[entry.id] ?? entry.completed}
                                        disabled={!canWrite || entry.id in pendingStatus} onChange={event => void setCompleted(entry, event.target.checked)} />
                                    <span className={`min-w-0 ${(pendingStatus[entry.id] ?? entry.completed) ? 'line-through' : ''}`}>{itemTitle(entry)}</span>
                                </label>
                            </td>
                            <td className={entryCell}>{entry.location || '—'}</td>
                            <td className={`${entryCell} whitespace-pre-wrap`}>{entry.name ? entry.text : '—'}</td>
                        </tr>
                    ) : (
                        <tr key={entry.id} className="break-words bg-orange-50 text-orange-950">
                            <td colSpan={punch ? 3 : 1} className={entryCell}>
                                {punch && <div className="text-xs font-semibold text-orange-800">
                                    Update note · <time dateTime={entry.createdAt}>
                                        {new Date(entry.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                                    </time>
                                </div>}
                                <p className="whitespace-pre-wrap">{entry.text}</p>
                                {!!entry.punchItemNumbers?.length && <p className="text-xs"><strong>Punch-list items:</strong> {entry.punchItemNumbers.map(formatItemNumber).join(', ')}</p>}
                            </td>
                        </tr>
                    ))}</tbody>
                </table>
            </div>}
        </section>
    );
}
