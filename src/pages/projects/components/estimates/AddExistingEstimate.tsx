import { primaryActionClass } from '../../../../mainComponents/ui/primaryActionClass';
import { useRef, useState } from 'react';
import { estimatesApiRequest, errorMessage } from '../../../../services/estimates/estimatesApi';
import { apiRowToEstimate, type ApiEstimateRow } from '../../../../services/estimates/estimates.mapper';
import type { EstimateWithId } from '../../../../services/estimates';

export default function AddExistingEstimate({ projectId, onAdded }: { projectId: string; onAdded: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [rows, setRows] = useState<EstimateWithId[]>([]);
    const [selected, setSelected] = useState('');
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const load = async () => {
        setLoading(true);
        setError('');
        setRows([]);
        setSelected('');
        try {
            const query = new URLSearchParams({ availableForProject: projectId, summary: 'true' });
            const result = await estimatesApiRequest<ApiEstimateRow[]>(`/estimates?${query}`);
            setRows(result.map(apiRowToEstimate));
        } catch (error) {
            setError(errorMessage(error, 'Could not load estimates.'));
        } finally {
            setLoading(false);
        }
    };

    const add = async () => {
        if (!selected || saving) return;
        setSaving(true);
        setError('');
        try {
            await estimatesApiRequest(`/estimates/${encodeURIComponent(selected)}`, {
                method: 'PATCH',
                body: JSON.stringify({ projectId, attachToProject: true }),
            });
            dialog.current?.close();
            onAdded();
        } catch (error) {
            setError(errorMessage(error, 'Could not add the estimate.'));
        } finally {
            setSaving(false);
        }
    };

    return <>
        <button type="button" className="rounded-lg border border-gray-300 bg-white px-4 py-2 font-semibold"
            onClick={() => { dialog.current?.showModal(); void load(); }}>
            Add Existing Estimate
        </button>
        <dialog ref={dialog} aria-labelledby="add-existing-estimate-title"
            className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl p-5 backdrop:bg-black/50"
            onCancel={event => { if (loading || saving) event.preventDefault(); }}>
            <h3 id="add-existing-estimate-title" className="mb-4 text-lg font-semibold">Add Existing Estimate</h3>
            {loading && <p role="status">Loading estimates…</p>}
            {error && <p role="alert" className="mb-3 text-red-700">{error}</p>}
            {!loading && !error && !rows.length && <p>No available estimates for this project’s client.</p>}
            {!!rows.length && <label className="block text-sm font-medium">
                Estimate
                <select className="mt-1 block w-full rounded-lg border border-gray-300 p-2"
                    value={selected} disabled={saving} onChange={event => setSelected(event.target.value)}>
                    <option value="">Select an estimate</option>
                    {rows.map(row => <option key={row.id} value={row.id}>
                        {row.estimateNumber || 'Number pending'} · {row.customerName || 'Customer'} · {row.estimateState === 'draft' ? 'Draft' : 'Estimate'}
                    </option>)}
                </select>
            </label>}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button type="button" className="rounded-lg px-3 py-2" disabled={loading || saving}
                    onClick={() => dialog.current?.close()}>Cancel</button>
                {error && <button type="button" className="rounded-lg border px-3 py-2" onClick={() => void load()}>Refresh estimates</button>}
                <button type="button" className={primaryActionClass}
                    disabled={!selected || loading || saving} onClick={() => void add()}>
                    {saving ? 'Adding…' : 'Add Estimate'}
                </button>
            </div>
        </dialog>
    </>;
}
