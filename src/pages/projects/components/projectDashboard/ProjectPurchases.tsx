import { primaryActionClass } from '../../../../mainComponents/ui/primaryActionClass';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { ApiError } from '../../../../services/estimates/estimatesApi';
import { addMissingPurchaseItems, fromApi, purchasingRequest } from '../../../../services/purchasing/purchasing.api';
import type { PurchaseOrderWithId } from '../../../../services/purchasing/purchasing.types';

import BusinessActionButton from '../../../../mainComponents/ui/BusinessActionButton';
import PurchaseOrderModal from '../../../purchasing/components/PurchaseOrderModal';
import CreatePurchaseOrder from '../../../purchasing/components/CreatePurchaseOrder';
import { deletePurchaseOrder } from '../../../../services/purchasing';

const pageSize = 25;

export default function ProjectPurchases({ projectId, orderId, revision = 0, shipping = false, canEdit = false, onChanged, onOrderAdded, onBrowse }: {
    projectId: string; orderId?: string | null; revision?: number; shipping?: boolean; canEdit?: boolean;
    onChanged: () => void; onOrderAdded: (id: string) => void; onBrowse?: (draftId?: string) => void;
}) {
    const [result, setResult] = useState<{ rows: PurchaseOrderWithId[]; total: number; canAddMissing: boolean } | null>(null);
    const [error, setError] = useState('');
    const [page, setPage] = useState(1);
    const [collapsedOrders, setCollapsedOrders] = useState<Set<string>>(() => new Set());
    const detailsId = useId();
    const [reload, setReload] = useState(0);
    const [selected, setSelected] = useState<PurchaseOrderWithId>();
    const [editing, setEditing] = useState<PurchaseOrderWithId>();
    const [adding, setAdding] = useState(false);
    const [feedback, setFeedback] = useState<{ error: boolean; message: string }>();
    const { hash } = useLocation();

    useEffect(() => {
        if (orderId && hash === '#project-purchasing') document.getElementById('project-purchasing')?.scrollIntoView();
    }, [orderId, hash]);

    useEffect(() => {
        const controller = new AbortController();
        const query = new URLSearchParams({ projectId, limit: String(pageSize), offset: String((page - 1) * pageSize) });
        if (orderId) query.set('orderId', orderId);
        setResult(null);
        setError('');
        void purchasingRequest<{ purchaseOrders: unknown[]; pagination: { total: number }; canAddMissing: boolean }>(
            `/purchase-orders?${query}`, { signal: controller.signal },
        ).then(data => {
            if (!controller.signal.aborted) setResult({ rows: data.purchaseOrders.map(fromApi), total: data.pagination.total, canAddMissing: data.canAddMissing });
        }).catch(error => {
            if (!controller.signal.aborted) setError(error instanceof ApiError && error.status === 403
                ? 'You do not have access to purchasing in this company.' : 'Purchase orders could not be loaded.');
        });
        return () => controller.abort();
    }, [projectId, orderId, page, revision, reload]);

    if (editing) {
        return <CreatePurchaseOrder editPO={editing} projectId={projectId} onBack={() => setEditing(undefined)}
            onSuccess={() => { setEditing(undefined); onChanged(); }} />;
    }

    const addMissing = async () => {
        setAdding(true);
        setFeedback(undefined);
        try {
            const draft = result?.rows.find(order => order.id === orderId && order.status === 'pending');
            const added = await addMissingPurchaseItems(projectId, draft?.id);
            if (added.addedItemCount && added.id) {
                onOrderAdded(added.id);
                setFeedback({ error: false, message: 'Missing items added to purchase order.' });
            } else setFeedback({ error: false, message: 'No missing products to add.' });
        } catch (error) {
            setFeedback({ error: true, message: error instanceof Error ? error.message : 'Missing items could not be added.' });
        } finally {
            setAdding(false);
        }
    };

    return (
        <section id={shipping ? 'project-shipments' : 'project-purchasing'} className="min-w-0 space-y-3">
            <h2 className="text-xl font-bold">{shipping ? 'Shipping & Receiving' : 'Purchasing'}</h2>
            <div className="flex flex-wrap gap-2">
                {canEdit && onBrowse && <BusinessActionButton type="button" className="rounded-lg border px-3 py-2 text-sm"
                    capability="write:purchasing" requires={["read:inventory"]} onClick={() => onBrowse(result?.rows.find(order => order.id === orderId && order.status === 'pending')?.id)}>
                    Browse inventory for purchasing
                </BusinessActionButton>}
                {canEdit && result?.canAddMissing && <button type="button" className={primaryActionClass}
                    disabled={adding} onClick={addMissing}>Add all missing items to purchase order</button>}
            </div>
            {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
            {orderId && <Link className="text-sm text-orange-700 underline"
                to={`?tab=${shipping ? 'shipments' : 'inventory'}`}>Show all purchase orders</Link>}
            {error ? (
                <>
                    <p role="alert">{error}</p>
                    <button className="text-orange-700 underline" onClick={() => setReload(value => value + 1)}>Retry</button>
                </>
            ) : result === null ? <p role="status">Loading purchase orders…</p> : (
                <>
                    {!result.rows.length && <p>No linked purchase orders on this page.</p>}
                    <ul className={shipping ? "divide-y divide-gray-200" : "space-y-3"}>
                        {result.rows.map((order, index) => {
                            const expanded = !collapsedOrders.has(order.id);
                            const panelId = `${detailsId}-${order.id}`;
                            const cardColor = index % 2 === 0 ? 'border-orange-200 bg-orange-50' : 'border-sky-200 bg-sky-50';
                            return (
                                <li key={order.id} className={`space-y-2 py-3 ${shipping ? '' : `rounded-xl border px-3 ${cardColor}`}`}>
                                    <div className="flex items-center justify-between gap-2">
                                        <OrderHeading order={order} />
                                        {shipping && <ShippingStatusPreview order={order} />}
                                        <button type="button" className="ml-auto shrink-0 rounded p-2 hover:bg-gray-100"
                                            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${order.poNumber}`}
                                            aria-expanded={expanded} aria-controls={panelId}
                                            onClick={() => setCollapsedOrders(previous => {
                                                const next = new Set(previous);
                                                if (next.has(order.id)) next.delete(order.id);
                                                else next.add(order.id);
                                                return next;
                                            })}>
                                            <ChevronDown aria-hidden="true" className={`size-4 ${expanded ? 'rotate-180' : ''}`} />
                                        </button>
                                    </div>
                                    <div id={panelId} hidden={!expanded} className="space-y-2">
                                        {!shipping && <p className="text-sm capitalize text-gray-600">{order.status === 'pending' ? 'Draft' : order.status.replace(/-/g, ' ')}</p>}
                                        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                                            <OrderDetail label="Supplier" value={order.supplier} />
                                            <OrderDetail label="Cost" value={new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(order.total)} />
                                            <OrderDetail label="Order date" value={order.orderDate} />
                                            <OrderDetail label="Ordered by" value={order.orderedByName} />
                                            <OrderDetail label="Expected delivery" value={order.expectedDeliveryDate} />
                                        </dl>
                                        {shipping ? <>
                                            <ShipmentDetails order={order} projectId={projectId} canEdit={canEdit} onSaved={onChanged} />
                                            <Link className="block text-sm text-orange-700 underline"
                                                to={`?tab=inventory&orderId=${encodeURIComponent(order.id)}#project-purchasing`}>View in Purchasing</Link>
                                        </> : <div className="flex flex-wrap gap-4 text-sm">
                                            <Link className="text-orange-700 underline"
                                                to={`?tab=shipments&orderId=${encodeURIComponent(order.id)}`}>Shipping & Receiving</Link>
                                        </div>}
                                        <button type="button" className="block text-sm text-orange-700 underline"
                                            onClick={() => setSelected(order)}>Manage purchase order</button>
                                        <details className="text-sm" open={!!orderId || undefined}>
                                            <summary className="cursor-pointer">{order.status === 'pending' ? 'Draft items' : 'Ordered and received quantities'}</summary>
                                            <ul className="space-y-1 py-2">
                                                {order.items.map(item => <li key={item.id}>{item.productName} · {order.status === 'pending' ? `Quantity ${item.quantityOrdered}` : `${item.quantityReceived} of ${item.quantityOrdered} received`}</li>)}
                                            </ul>
                                        </details>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                    {(page > 1 || result.total > pageSize) && (
                        <nav aria-label="Purchase order pages" className="flex items-center gap-4">
                            <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                            <span>Page {page}</span>
                            <button disabled={page * pageSize >= result.total} onClick={() => setPage(page + 1)}>Next</button>
                        </nav>
                    )}
                </>
            )}
            {selected && <PurchaseOrderModal isOpen purchaseOrder={selected} projectId={projectId} readOnly={!canEdit}
                onClose={() => setSelected(undefined)} onChanged={onChanged}
                onDelete={async id => {
                    const result = await deletePurchaseOrder(id);
                    if (!result.success) throw result.error;
                    onChanged();
                }}
                onEdit={order => { setSelected(undefined); setEditing(order); }} />}
        </section>
    );
}

function OrderHeading({ order }: { order: PurchaseOrderWithId }) {
    const date = (order.orderDate || order.createdAt)?.slice(0, 10);
    const [year, month, day] = date?.split('-') ?? [];
    return <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <Link className="font-semibold text-orange-700 hover:underline"
            to={`/purchasing?${new URLSearchParams({ poId: order.id })}`}>{order.poNumber}</Link>
        {year && month && day && <span className="whitespace-nowrap text-sm text-gray-600">
            | <time dateTime={date}>{Number(month)}/{Number(day)}/{year}</time>
        </span>}
    </div>;
}

function ShippingStatusPreview({ order }: { order: PurchaseOrderWithId }) {
    const id = useId();
    const [hovered, setHovered] = useState(false);
    const [tapped, setTapped] = useState(false);
    const open = hovered || tapped;
    const status: string = order.status;
    const label = status === 'pending' ? 'Not ordered'
        : status === 'received' ? 'Delivered'
        : status === 'shipped' ? 'Shipped'
        : status === 'cancelled' ? 'Cancelled'
        : 'Ordered';

    return <div className="relative flex flex-wrap items-center justify-between gap-2"
        onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }}
        onPointerLeave={() => setHovered(false)}
        onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setTapped(false);
        }}
        onKeyDown={event => {
            if (event.key === 'Escape' && open) {
                event.stopPropagation();
                setHovered(false);
                setTapped(false);
            }
        }}>
        <button type="button" className="rounded-full bg-gray-100 px-3 py-1.5 text-sm font-medium text-gray-800"
            aria-label={`${label}, shipping status`} aria-expanded={open} aria-controls={id}
            onClick={() => { setTapped(!tapped); setHovered(false); }}>
            {label}
        </button>
        <div id={id} hidden={!open} className="absolute right-0 top-full z-10 w-max max-w-[calc(100vw-3rem)] pt-1">
            <dl className="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm shadow-lg">
                <dt className="text-gray-600">Status</dt>
                <dd className="font-medium text-gray-900">{label}</dd>
            </dl>
        </div>
    </div>;
}

function OrderDetail({ label, value }: { label: string; value?: string }) {
    return <div className="min-w-0">
        <dt className="text-gray-600">{label}</dt>
        <dd className="break-words font-medium">{value || '—'}</dd>
    </div>;
}

const shipmentFields = [
    ['shippingContact', 'Shipping contact'], ['shipFrom', 'Ship from'],
    ['receivingContact', 'Receiving contact'], ['shipTo', 'Ship to'],
] as const;

function ShipmentDetails({ order, projectId, canEdit, onSaved }: {
    order: PurchaseOrderWithId; projectId: string; canEdit: boolean; onSaved: () => void;
}) {
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setBusy(true);
        setError('');
        try {
            await purchasingRequest(`/projects/${encodeURIComponent(projectId)}/shipments/${encodeURIComponent(order.id)}`, {
                method: 'PATCH', body: JSON.stringify({
                    version: order.version,
                    expectedDeliveryDate: form.get('expectedDeliveryDate') || null,
                    ...Object.fromEntries(shipmentFields.map(([field]) => [field, form.get(field)])),
                }),
            });
            setEditing(false);
            onSaved();
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Shipment details could not be saved.');
        } finally {
            setBusy(false);
        }
    }

    return editing ? <form onSubmit={save} className="rounded-lg bg-gray-50 p-3 text-sm">
        <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
            <legend className="font-semibold">Shipment details</legend>
            {shipmentFields.map(([field, label]) => <label key={field}>{label}
                <input name={field} defaultValue={order[field] ?? ''} maxLength={4000} className="block w-full rounded border p-2" />
            </label>)}
            <label>Expected delivery<input name="expectedDeliveryDate" type="date" defaultValue={order.expectedDeliveryDate ?? ''}
                className="block w-full rounded border p-2" /></label>
            {error && <p role="alert" className="text-red-700 sm:col-span-2">{error}</p>}
            <div className="flex gap-3 sm:col-span-2">
                <button className={primaryActionClass} type="submit">{busy ? 'Saving…' : 'Save shipment'}</button>
                <button type="button" onClick={() => { setEditing(false); setError(''); }}>Cancel</button>
            </div>
        </fieldset>
    </form> : <>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
            {shipmentFields.map(([field, label]) => <OrderDetail key={field} label={label} value={order[field]} />)}
            <OrderDetail label="Received by" value={order.receivedByNames?.join(", ")} />
            <OrderDetail label="Received on" value={order.receivedDate} />
        </dl>
        {canEdit && <button onClick={() => setEditing(true)} className="text-sm text-orange-700 underline">Edit shipping details</button>}
    </>;
}
