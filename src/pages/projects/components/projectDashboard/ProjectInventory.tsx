import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { purchasingRequest, retryKey } from '../../../../services/purchasing/purchasing.api';

interface InventoryItem {
    id: number;
    name: string;
    sku?: string;
    unit?: string;
    available: number;
    assignedQuantity: number;
    orders?: { id: string; poNumber: string; status: string }[];
}
interface InventoryPage {
    items: InventoryItem[];
    hasMore: boolean;
    canAssign: boolean;
    canOrder: boolean;
}

export default function ProjectInventory({ projectId, archived, revision, onSaved }: {
    projectId: string;
    archived: boolean;
    revision: number;
    onSaved: () => void;
}) {
    const path = `/projects/${encodeURIComponent(projectId)}/inventory`;
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<InventoryPage>();
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        setResult(undefined);
        setError('');
        void purchasingRequest<InventoryPage>(`${path}?${new URLSearchParams({ search, page: String(page) })}`, { signal: controller.signal })
            .then(data => { if (!controller.signal.aborted) setResult(data); })
            .catch(error => { if (!controller.signal.aborted) setError(error.message || 'Inventory could not be loaded.'); });
        return () => controller.abort();
    }, [path, search, page, revision, retry]);

    return (
        <section aria-labelledby="project-inventory-heading" className="min-w-0 space-y-4">
            <h2 id="project-inventory-heading" className="text-xl font-bold">Inventory</h2>
            <label className="block text-sm font-medium">
                Search products
                <input className="mt-1 block w-full rounded-lg border px-3 py-2" type="search" value={search}
                    onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Name or SKU" />
            </label>
            {error && <p role="alert">{error} <button onClick={() => setRetry(value => value + 1)} className="text-orange-700 underline">Retry</button></p>}
            {!error && !result && <p role="status">Loading inventory…</p>}
            {result && <>
                {!result.items.length && <p>No products found.</p>}
                <ul className="divide-y">
                    {result.items.map(item => (
                        <InventoryRow key={item.id} item={item} path={path} canAssign={!archived && result.canAssign}
                            canOrder={!archived && result.canOrder} onSaved={() => { setPage(1); onSaved(); }} />
                    ))}
                </ul>
                {(page > 1 || result.hasMore) && <nav aria-label="Inventory pages" className="flex gap-4">
                    <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                    <span>Page {page}</span>
                    <button disabled={!result.hasMore} onClick={() => setPage(page + 1)}>Next</button>
                </nav>}
            </>}
        </section>
    );
}

function InventoryRow({ item, path, canAssign, canOrder, onSaved }: {
    item: InventoryItem; path: string; canAssign: boolean; canOrder: boolean; onSaved: () => void;
}) {
    const [mode, setMode] = useState<'assign' | 'order'>();
    const [quantity, setQuantity] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const open = (action: 'assign' | 'order') => {
        setQuantity(action === 'assign' ? String(item.assignedQuantity) : '1');
        setError('');
        setMode(action);
    };

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setBusy(true);
        setError('');
        try {
            if (mode === 'assign') {
                await purchasingRequest(`${path}/${item.id}`, { method: 'PUT', body: JSON.stringify({
                    quantity: Number(quantity), previousQuantity: item.assignedQuantity,
                }) });
            } else {
                const order = { productId: item.id, quantity: Number(quantity), vendor: String(form.get('vendor')).trim(),
                    expectedDeliveryDate: String(form.get('date')) || null };
                const key = retryKey(`project-order:${path}`, order);
                await purchasingRequest(`${path}/orders`, { method: 'POST', body: JSON.stringify({ ...order, requestId: key.value }) });
                key.clear();
            }
            setMode(undefined);
            onSaved();
        } catch (error) {
            setError(error instanceof Error ? error.message : 'The change could not be saved.');
        } finally {
            setBusy(false);
        }
    }

    return <li className="space-y-2 py-3">
        <h3 className="break-words font-semibold">{item.name}</h3>
        <p className="text-sm text-gray-600">{[item.sku, item.unit].filter(Boolean).join(' · ')}</p>
        <p className="text-sm"><strong>{item.available}</strong> available · <strong>{item.assignedQuantity}</strong> assigned to this project</p>
        {item.orders?.map(order => <p key={order.id} className="text-sm">
            <Link className="text-orange-700 underline" to={`?tab=inventory&orderId=${encodeURIComponent(order.id)}#project-purchasing`}>{order.poNumber}</Link>
            {' · '}{order.status.replace(/_/g, ' ')}
        </p>)}
        {!mode && <div className="flex flex-wrap gap-4 text-sm">
            {canAssign && (item.available > 0 || item.assignedQuantity > 0) && <button className="text-orange-700 underline"
                onClick={() => open('assign')}>{item.assignedQuantity ? 'Edit assignment' : 'Assign to project'}</button>}
            {canOrder && <button className="text-orange-700 underline" onClick={() => open('order')}>
                {item.orders?.length ? 'Create additional order' : 'Create purchase order'}
            </button>}
        </div>}
        {mode && <form onSubmit={save} className="rounded-lg bg-gray-50 p-3 text-sm">
            <fieldset disabled={busy} className="space-y-2">
                <legend className="font-semibold">{mode === 'assign' ? 'Project assignment' : 'New purchase order draft'}</legend>
                <label className="block">Quantity
                    <input autoFocus type="number" required min={mode === 'assign' ? 0 : 0.01} step="0.01"
                        max={mode === 'assign' ? Math.round((item.available + item.assignedQuantity) * 100) / 100 : undefined}
                        value={quantity} onChange={event => setQuantity(event.target.value)} className="block w-full rounded border p-2" />
                </label>
                {mode === 'order' && <>
                    <label className="block">Supplier<input name="vendor" maxLength={4000} className="block w-full rounded border p-2" /></label>
                    <label className="block">Expected delivery<input name="date" type="date" className="block w-full rounded border p-2" /></label>
                </>}
                {error && <p role="alert" className="text-red-700">{error}</p>}
                <div className="flex gap-3">
                    <button className="rounded bg-orange-700 px-3 py-2 text-white" type="submit">{busy ? 'Saving…' : mode === 'assign' ? 'Save assignment' : 'Create draft'}</button>
                    <button type="button" onClick={() => setMode(undefined)}>Cancel</button>
                </div>
            </fieldset>
        </form>}
    </li>;
}
