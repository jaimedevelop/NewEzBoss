import { primaryActionClass } from '../../../../mainComponents/ui/primaryActionClass';
import { useEffect, useId, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { clientsApiRequest, errorMessage } from '../../../../services/clients/clientsApi';

const sections = [
    { kind: 'documents', title: 'Documents', uploadLabel: 'Upload document' },
    { kind: 'files', title: 'Files', uploadLabel: 'Upload file' },
] as const;
type Kind = typeof sections[number]['kind'];
type Attachment = { id: string; kind: Kind; name: string; byteSize: number };

export default function ProjectDocumentation({ projectId, canUpload }: { projectId: string; canUpload: boolean }) {
    const inputId = useId();
    const path = `/projects/${encodeURIComponent(projectId)}/attachments`;
    const [items, setItems] = useState<Attachment[] | null>(null);
    const [loadError, setLoadError] = useState('');
    const [actionError, setActionError] = useState('');
    const [status, setStatus] = useState('');
    const [busy, setBusy] = useState(false);
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        setLoadError('');
        void clientsApiRequest<Attachment[]>(path, { signal: controller.signal }).then(
            rows => { if (!controller.signal.aborted) setItems(rows); },
            error => { if (!controller.signal.aborted) setLoadError(errorMessage(error, 'Could not load attachments.')); },
        );
        return () => controller.abort();
    }, [path, revision]);

    async function upload(kind: Kind, file: File) {
        setActionError('');
        setStatus('');
        if (!file.size || file.size > 10 * 1024 * 1024) {
            setActionError('Choose a nonempty file no larger than 10 MB.');
            return;
        }
        setBusy(true);
        try {
            const body = new FormData();
            body.set('name', file.name);
            body.set('file', file);
            const saved = await clientsApiRequest<Attachment>(`${path}/${kind}`, { method: 'POST', body });
            setItems(current => [saved, ...(current ?? []).filter(item => item.id !== saved.id)]);
            setStatus(`Uploaded ${saved.name}.`);
        } catch (error) {
            setActionError(errorMessage(error, 'Could not upload the attachment.'));
        } finally {
            setBusy(false);
        }
    }

    async function download(item: Attachment) {
        setActionError('');
        try {
            const { url } = await clientsApiRequest<{ url: string }>(`${path}/${item.id}/download`);
            const link = document.createElement('a');
            link.href = url;
            link.referrerPolicy = 'no-referrer';
            link.click();
        } catch (error) {
            setActionError(errorMessage(error, 'Could not download the attachment.'));
        }
    }

    return (
        <div className="space-y-6">
            <h2 className="text-xl font-bold text-gray-900">Documentation</h2>
            {loadError && <div role="alert" className="text-red-700">
                {loadError} <button className="underline" onClick={() => setRevision(value => value + 1)}>Retry</button>
            </div>}
            {actionError && <p role="alert" className="text-red-700">{actionError}</p>}
            {(status || busy) && <p role="status" className="break-words text-sm text-gray-600">{busy ? 'Uploading…' : status}</p>}
            {!items && !loadError && <p role="status" className="text-sm text-gray-600">Loading attachments…</p>}
            <div className="grid gap-4 lg:grid-cols-2">
                {sections.map(({ kind, title, uploadLabel }) => {
                    const rows = items?.filter(item => item.kind === kind);
                    return <section key={kind} aria-labelledby={`${inputId}-${kind}-heading`}
                        className="min-w-0 space-y-4 rounded-lg border border-gray-200 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <h3 id={`${inputId}-${kind}-heading`} className="font-semibold text-gray-900">{title}</h3>
                            {canUpload && <label className={`${primaryActionClass} relative focus-within:ring-2 focus-within:ring-orange-600 focus-within:ring-offset-2 has-[:disabled]:opacity-50`}>
                                <Upload className="h-4 w-4" aria-hidden="true" /> {uploadLabel}
                                <input type="file" className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                                    disabled={busy || !items || !!loadError} onChange={event => {
                                        const file = event.currentTarget.files?.[0];
                                        event.currentTarget.value = '';
                                        if (file) void upload(kind, file);
                                    }} />
                            </label>}
                        </div>
                        {rows?.length === 0 && <p className="text-sm text-gray-600">No {kind} uploaded yet.</p>}
                        {!!rows?.length && <ul className="divide-y divide-gray-100">
                            {rows.map(item => <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                                <span className="min-w-0 break-words text-sm text-gray-900">{item.name}
                                    <span className="block text-xs text-gray-500">{(item.byteSize / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} KB</span>
                                </span>
                                <button type="button" className="shrink-0 rounded p-2 text-orange-700 hover:bg-orange-50"
                                    aria-label={`Download ${item.name}`} onClick={() => void download(item)}>
                                    <Download className="h-4 w-4" aria-hidden="true" />
                                </button>
                            </li>)}
                        </ul>}
                    </section>;
                })}
            </div>
        </div>
    );
}
