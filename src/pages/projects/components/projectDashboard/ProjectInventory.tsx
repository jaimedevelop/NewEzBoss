import { primaryActionClass } from '../../../../mainComponents/ui/primaryActionClass';
import { Truck } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { InventoryPickerModal } from '../../../estimates/components/estimateDashboard/estimateTab/InventoryPickerModal';
import { CollectionImportModal } from '../../../estimates/components/estimateDashboard/estimateTab/CollectionImportModal';
import type { LineItem } from '../../../../services/estimates/estimates.types';
import { Link } from 'react-router-dom';
import { purchasingRequest, retryKey } from '../../../../services/purchasing/purchasing.api';

interface InventoryItem {
    id: number;
    name: string;
    sku?: string;
    unit?: string;
    itemType: 'product' | 'labor' | 'tool' | 'equipment' | 'estimate-only';
    price: number | null;
    available: number | null;
    assignedQuantity: number | null;
    estimatedQuantity?: number | null;
    orders?: { id: string; poNumber: string; status: string }[];
}
interface InventoryPage {
    items: InventoryItem[];
    hasMore: boolean;
    canAssign: boolean;
    canImport: boolean;
    canOrder: boolean;
}

const inventoryGroups = [
    ['product', 'Products', 'bg-orange-50'],
    ['labor', 'Labor', 'bg-sky-50'],
    ['tool', 'Tools', 'bg-emerald-50'],
    ['equipment', 'Equipment', 'bg-violet-50'],
    ['estimate-only', 'Other estimate items', 'bg-gray-50'],
] as const;
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export default function ProjectInventory({ projectId, archived, revision, orderId, onOrderAdded, onSaved, catalog, onToggleCatalog }: {
    projectId: string;
    archived: boolean;
    revision: number;
    orderId?: string;
    onOrderAdded: (id: string) => void;
    onSaved: () => void;
    catalog: boolean;
    onToggleCatalog?: () => void;
}) {
    const path = `/projects/${encodeURIComponent(projectId)}/inventory`;
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<InventoryPage>();
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    const [adding, setAdding] = useState(false);
    const addingRef = useRef(false);
    const [orderError, setOrderError] = useState('');
    const [toast, setToast] = useState('');
    const toastTimer = useRef<number>();
    useEffect(() => () => window.clearTimeout(toastTimer.current), []);

    const [picker, setPicker] = useState<'inventory' | 'collection'>();

    useEffect(() => {
        const controller = new AbortController();
        setResult(undefined);
        setError('');
        void purchasingRequest<InventoryPage>(`${path}?${new URLSearchParams({ search, page: String(page), assignedOnly: String(!catalog), grouped: 'true' })}`, { signal: controller.signal })
            .then(data => { if (!controller.signal.aborted) setResult(data); })
            .catch(error => { if (!controller.signal.aborted) setError(error.message || 'Inventory could not be loaded.'); });
        return () => controller.abort();
    }, [path, search, page, revision, retry, catalog]);

    async function addToOrder(item: InventoryItem) {
        if (addingRef.current) return;
        addingRef.current = true;
        setAdding(true);
        setOrderError('');
        const order = { productId: item.id, itemType: item.itemType, orderId, quantity: 1, vendor: '', expectedDeliveryDate: null };
        try {
            const key = retryKey(`project-order:${path}`, order);
            const created = await purchasingRequest<{ id: string }>(`${path}/orders`, {
                method: 'POST', body: JSON.stringify({ ...order, requestId: key.value }),
            });
            key.clear();
            onOrderAdded(created.id);
            window.clearTimeout(toastTimer.current);
            setToast(`${item.name} added to purchase order`);
            toastTimer.current = window.setTimeout(() => setToast(''), 1500);
        } catch (error) {
            setOrderError(error instanceof Error ? error.message : 'The item could not be added.');
        } finally {
            addingRef.current = false;
            setAdding(false);
        }
    }

    async function addItems(lines: LineItem[]) {
        const quantities = new Map<number, number>();
        for (const line of lines) {
            const productId = Number(line.productId ?? line.itemId);
            const cents = Math.round(line.quantity * 100);
            if (!Number.isSafeInteger(cents) || cents <= 0 || Math.abs(line.quantity * 100 - cents) >= 0.002) {
                throw new Error('Enter a positive quantity with up to two decimal places for each product.');
            }
            quantities.set(productId, (quantities.get(productId) ?? 0) + cents);
        }
        const items = [...quantities].map(([productId, cents]) => ({ productId, quantity: cents / 100 }))
            .sort((a, b) => a.productId - b.productId);
        const key = retryKey(`project-assignment:${path}`, items);
        await purchasingRequest(`${path}/assignments`, {
            method: 'POST', body: JSON.stringify({ requestId: key.value, items }),
        });
        key.clear();
        setSearch('');
        setPage(1);
        onSaved();
    }

    return (
        <section aria-labelledby="project-inventory-heading" className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="project-inventory-heading" className="text-xl font-bold">{catalog ? 'Inventory catalog' : 'Inventory'}</h2>
                <div className="ml-auto flex flex-wrap justify-end gap-2">
                    {!catalog && !archived && result?.canAssign && <>
                        <button className={primaryActionClass} onClick={() => setPicker('inventory')}>Add Items</button>
                        {result.canImport && <button className="rounded-lg border px-3 py-2 text-sm font-medium" onClick={() => setPicker('collection')}>Import Collection</button>}
                    </>}
                </div>
            </div>
            {onToggleCatalog && (catalog || (!archived && result?.canOrder)) && <button className="text-sm font-medium text-orange-700 underline"
                onClick={() => { setPage(1); setSearch(''); onToggleCatalog(); }}>
                {catalog ? 'Show project inventory' : 'Browse inventory for purchasing'}
            </button>}
            {picker === 'inventory' && <InventoryPickerModal isOpen allowedTypes={['product']} onClose={() => setPicker(undefined)} onAddItems={addItems} />}
            {picker === 'collection' && <CollectionImportModal isOpen productsOnly onClose={() => setPicker(undefined)} onImport={addItems} />}
            <label className="block text-sm font-medium">
                Search inventory
                <input className="mt-1 block w-full rounded-lg border px-3 py-2" type="search" value={search}
                    onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Name or SKU" />
            </label>
            {error && <p role="alert">{error} <button onClick={() => setRetry(value => value + 1)} className="text-orange-700 underline">Retry</button></p>}
            {!error && !result && <p role="status">Loading inventory…</p>}
            {result && <>
                {orderError && <p role="alert" className="text-red-700">{orderError}</p>}
                {!result.items.length && <p>{catalog || search ? 'No matching inventory items.'
                    : 'There are no items in this project\'s inventory, select "Add Items" or "Import Collection" to add some.'}</p>}
                <div className="overflow-x-auto rounded-lg border" tabIndex={0} role="region" aria-label="Project inventory table">
                    <table className="w-full text-sm">
                        <thead className="bg-gray-50 text-left">
                            <tr>
                                <th scope="col" className="px-1.5 py-2 sm:px-3">Title</th>
                                <th scope="col" className="w-px px-1 py-2 text-right">Price</th>
                                <th scope="col" className="w-px px-1 py-2 text-center">Available</th>
                                <th scope="col" className="w-px px-1 py-2 text-center">Assigned</th>
                                <th scope="col" className="hidden w-px sm:table-cell"><span className="sr-only">Purchase order</span></th>
                            </tr>
                        </thead>
                        {inventoryGroups.filter(([type]) => type !== 'estimate-only' || result.items.some(item => item.itemType === type)).map(([type, label, color]) => <tbody key={type}>
                            <tr className={color}><th scope="rowgroup" colSpan={5} className="px-3 py-2 text-left">{label}</th></tr>
                            {result.items.filter(item => item.itemType === type).map(item => (
                                <InventoryRow key={item.id} item={item} path={path} canAssign={!catalog && !archived && result.canAssign}
                                    canOrder={!archived && result.canOrder && (type === 'product' || type === 'tool' || type === 'equipment')} adding={adding}
                                    onAdd={() => void addToOrder(item)} onSaved={() => { setPage(1); onSaved(); }} />
                            ))}
                        </tbody>)}
                    </table>
                </div>
                {(page > 1 || result.hasMore) && <nav aria-label="Inventory pages" className="flex gap-4">
                    <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                    <span>Page {page}</span>
                    <button disabled={!result.hasMore} onClick={() => setPage(page + 1)}>Next</button>
                </nav>}
            </>}
            <div role="status" className="pointer-events-none fixed inset-x-4 bottom-6 z-50 flex justify-center">
                {toast && <span className="rounded-lg bg-gray-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</span>}
            </div>
        </section>
    );
}

function InventoryRow({ item, path, canAssign, canOrder, adding, onAdd, onSaved }: {
    item: InventoryItem; path: string; canAssign: boolean; canOrder: boolean; adding: boolean;
    onAdd: () => void; onSaved: () => void;
}) {
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const available = item.available ?? 0;
    const assigned = item.assignedQuantity ?? 0;

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const quantity = Number(new FormData(event.currentTarget).get('quantity'));
        setBusy(true);
        setError('');
        try {
            await purchasingRequest(`${path}/${item.id}`, { method: 'PUT', body: JSON.stringify({
                quantity, previousQuantity: assigned,
            }) });
            setEditing(false);
            onSaved();
        } catch (error) {
            setError(error instanceof Error ? error.message : 'The assignment could not be saved.');
        } finally {
            setBusy(false);
        }
    }

    const purchaseOrderButton = canOrder && (
        <button type="button" disabled={adding} onClick={onAdd}
            className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md border border-orange-300 px-3 py-1.5 text-sm font-medium text-orange-700 hover:bg-orange-50 focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-50"
            aria-label={`Add to Purchase Order for ${item.name}`}>
            <Truck size={18} className="shrink-0" aria-hidden="true" />
            Add to Purchase Order
        </button>
    );

    return <>
        <tr className="border-t align-top">
            <th scope="row" className="px-1.5 py-2 text-left font-medium [overflow-wrap:anywhere] sm:px-3">
                {item.name}
                {item.estimatedQuantity != null && <div className="text-xs font-normal text-gray-700">Estimated: {item.estimatedQuantity}</div>}
                {(item.sku || item.unit) && <div className="text-xs font-normal text-gray-600">{[item.sku, item.unit].filter(Boolean).join(' · ')}</div>}
                {item.orders?.map(order => <div key={order.id} className="font-normal">
                    <Link className="text-orange-700 underline" to={`?tab=inventory&orderId=${encodeURIComponent(order.id)}#project-purchasing`}>{order.poNumber}</Link>
                    {' · '}{order.status.replace(/_/g, ' ')}
                </div>)}
            </th>
            <td className="whitespace-nowrap px-1 py-2 text-right">{item.price == null ? '—' : currency.format(item.price)}</td>
            <td className="px-1 py-2 text-center [overflow-wrap:anywhere]">{item.available ?? '—'}</td>
            <td className="px-1 py-2 text-center [overflow-wrap:anywhere]">
                {item.itemType === 'product' && canAssign && (available > 0 || assigned > 0)
                    ? <button className="text-orange-700 underline" aria-label={`Edit assignment for ${item.name} (${assigned} assigned)`}
                        onClick={() => { setError(''); setEditing(value => !value); }}>{assigned}</button>
                    : item.assignedQuantity ?? '—'}
            </td>
            <td className="hidden px-1 py-1 text-center sm:table-cell sm:whitespace-nowrap">
                {purchaseOrderButton}
            </td>
        </tr>
        {canOrder && <tr className="sm:hidden">
            <td colSpan={4} className="px-1.5 pb-2 text-right">{purchaseOrderButton}</td>
        </tr>}
        {editing && <tr><td colSpan={5} className="px-3 pb-3">
            <form onSubmit={save} className="rounded-lg bg-gray-50 p-3">
                <fieldset disabled={busy} className="space-y-2">
                    <legend className="font-semibold">Project assignment</legend>
                    <label className="block">Quantity
                        <input autoFocus name="quantity" type="number" required min={0} step="0.01"
                            max={Math.round((available + assigned) * 100) / 100} defaultValue={assigned} className="block w-full rounded border p-2" />
                    </label>
                    {error && <p role="alert" className="text-red-700">{error}</p>}
                    <div className="flex gap-3">
                        <button className={primaryActionClass} type="submit">{busy ? 'Saving…' : 'Save assignment'}</button>
                        <button type="button" onClick={() => setEditing(false)}>Cancel</button>
                    </div>
                </fieldset>
            </form>
        </td></tr>}
    </>;
}
