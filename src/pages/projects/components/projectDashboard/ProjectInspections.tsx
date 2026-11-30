import { useEffect, useId, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { clientsApiRequest } from '../../../../services/clients/clientsApi';

type InspectionType = 'previous' | 'upcoming';
type Inspection = {
    id: string;
    inspectorName: string;
    location: string;
    scheduledDate: string;
    inspectionType: InspectionType | null;
    notes: string;
    requiredItems: string;
    hasPunchList: boolean;
};
type Draft = Omit<Inspection, 'hasPunchList' | 'inspectionType'> & { inspectionType: InspectionType; editing: boolean };
type Entry = { id: string; text: string; completed?: boolean };

const labels = { previous: 'Previous Inspection', upcoming: 'Upcoming Inspection' };
const input = 'block w-full rounded-lg border border-gray-300 p-2 mt-1';
const primary = 'rounded-lg bg-orange-700 px-4 py-2 font-medium text-white disabled:opacity-50';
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
    const fields = useId();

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
        setDraft(row ? { ...row, inspectionType: typeOf(row), editing: true } : {
            id: crypto.randomUUID(), inspectorName: '', location: '', scheduledDate: today(),
            inspectionType: 'upcoming', notes: '', requiredItems: '', editing: false,
        });
    };

    const saveDraft = async () => {
        if (!draft || saving) return;
        const { editing, id, inspectorName, location, scheduledDate, inspectionType, notes, requiredItems } = draft;
        setSaving(true);
        setError('');
        try {
            const saved = editing
                ? await write<Inspection>(`${path}/${id}`, 'PATCH', { notes, requiredItems })
                : await write<Inspection>(path, 'POST', { id, inspectorName, location, scheduledDate, inspectionType, notes, requiredItems });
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
                    <button type="button" className={`${primary} inline-flex items-center gap-2`} onClick={() => openDraft()} disabled={saving}>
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
                                        className={`${draft.inspectionType === type ? primary : secondary} min-h-12`}
                                        onClick={() => setDraft({ ...draft, inspectionType: type })}>{labels[type]}</button>
                                ))}
                            </div>
                            <label className="block">Inspector name<input className={input} required maxLength={250} value={draft.inspectorName}
                                onChange={event => setDraft({ ...draft, inspectorName: event.target.value })} /></label>
                            <label className="block">Date<input className={input} type="date" required min="0001-01-01" max="9999-12-31"
                                value={draft.scheduledDate} onChange={event => setDraft({ ...draft, scheduledDate: event.target.value })} /></label>
                            <label className="block">Location (optional)<input className={input} maxLength={250} value={draft.location}
                                onChange={event => setDraft({ ...draft, location: event.target.value })} /></label>
                        </>}
                        <div>
                            <label htmlFor={`${fields}-notes`}>Notes</label>
                            <textarea id={`${fields}-notes`} className={input} rows={3} maxLength={4000} value={draft.notes}
                                onChange={event => setDraft({ ...draft, notes: event.target.value })} />
                        </div>
                        <div>
                            <label htmlFor={`${fields}-required`}>Required Items</label>
                            <textarea id={`${fields}-required`} className={input} rows={3} maxLength={4000} value={draft.requiredItems}
                                onChange={event => setDraft({ ...draft, requiredItems: event.target.value })} />
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <button className={primary} disabled={!draft.editing && !draft.inspectorName.trim()}>{saving ? 'Saving…' : 'Save Inspection'}</button>
                            <button type="button" className={secondary} onClick={() => { setDraft(undefined); setError(''); }}>Cancel</button>
                        </div>
                    </fieldset>
                </form>
            )}
            {rows?.length === 0 && !draft && <p>No inspections yet.</p>}
            {sortedRows.map(row => (
                <article key={row.id} className="space-y-2 rounded-lg border bg-white p-4 break-words">
                    <h3 className="font-semibold">{labels[typeOf(row)]}</h3>
                    {row.inspectorName && <p>{row.inspectorName}</p>}
                    <time dateTime={row.scheduledDate}>{row.scheduledDate}</time>
                    {row.location && <p>{row.location}</p>}
                    {row.notes && <div><h4 className="font-medium">Notes</h4><p className="whitespace-pre-wrap">{row.notes}</p></div>}
                    {row.requiredItems && <div><h4 className="font-medium">Required Items</h4><p className="whitespace-pre-wrap">{row.requiredItems}</p></div>}
                    <div className="flex flex-wrap gap-2 pt-2">
                        {canWrite && !draft && <button className={secondary} disabled={saving} onClick={() => openDraft(row)}>Edit Notes &amp; Required Items</button>}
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

function InspectionEntries({ path, punch, canWrite, onBack }: { path: string; punch: boolean; canWrite: boolean; onBack: () => void }) {
    const [rows, setRows] = useState<Entry[]>();
    const [draft, setDraft] = useState<{ id: string; text: string }>();
    const [error, setError] = useState('');
    const [loadError, setLoadError] = useState('');
    const [saving, setSaving] = useState(false);
    const [revision, setRevision] = useState(0);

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

    const save = async (entry?: Entry) => {
        if (saving || (!entry && !draft?.text.trim())) return;
        setSaving(true);
        setError('');
        try {
            if (entry) {
                const saved = await write<Entry>(`${path}/${entry.id}`, 'PATCH', { completed: !entry.completed });
                setRows(current => current?.map(row => row.id === saved.id ? saved : row));
            } else {
                const saved = await write<Entry>(path, 'POST', { ...draft, ...(punch ? { kind: 'item' } : {}) });
                setRows(current => [saved, ...(current ?? []).filter(row => row.id !== saved.id)]);
                setDraft(undefined);
            }
        } catch (error) {
            setError(message(error, 'Could not save the entry.'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <section className="space-y-4">
            <button className={secondary} onClick={onBack} disabled={saving}>Back to Inspections</button>
            <h2 className="text-xl font-bold">{punch ? 'Inspection Punch List' : 'Update Notes'}</h2>
            {loadError ? <p role="alert">{loadError} <button className="underline" onClick={() => setRevision(value => value + 1)}>Retry</button></p>
                : !rows && <p role="status">Loading…</p>}
            {error && <p role="alert" className="text-red-700">{error}</p>}
            {rows?.length === 0 && <p>{punch ? 'No punch-list items yet.' : 'No update notes yet.'}</p>}
            {rows && canWrite && !draft && <button className={primary} onClick={() => setDraft({ id: crypto.randomUUID(), text: '' })}>
                {punch ? 'Add Punch-list Item' : 'Add Update Note'}
            </button>}
            {draft && canWrite && <form className="space-y-2" onSubmit={event => { event.preventDefault(); void save(); }}>
                <label className="block">{punch ? 'What needs to be done?' : 'Update Note'}
                    <textarea className={input} rows={3} required maxLength={4000} value={draft.text} disabled={saving}
                        onChange={event => setDraft({ ...draft, text: event.target.value })} />
                </label>
                <div className="flex flex-wrap gap-2">
                    <button className={primary} disabled={saving || !draft.text.trim()}>{punch ? 'Save Item' : 'Save Note'}</button>
                    <button type="button" className={secondary} disabled={saving} onClick={() => { setDraft(undefined); setError(''); }}>Cancel</button>
                </div>
            </form>}
            {rows?.map(entry => <article key={entry.id} className="space-y-2 rounded-lg border bg-white p-4 break-words">
                <p className="whitespace-pre-wrap">{entry.text}</p>
                {punch && <p>{entry.completed ? 'Ready' : 'Open'}</p>}
                {punch && canWrite && <button className={secondary} disabled={saving} onClick={() => void save(entry)}>
                    {entry.completed ? 'Reopen' : 'Mark Ready'}
                </button>}
            </article>)}
        </section>
    );
}
