import { receiptNumber } from './receiptNumber';
import { useEffect, useRef, useState } from 'react';
import { CreditCard, Eye, FileText, Minus, Pencil, Plus, Printer, Receipt, Save, Settings, Wallet, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuthContext } from '../../contexts/AuthContext';
import VariableHeader from '../../mainComponents/ui/VariableHeader';
import ReceiptView from './ReceiptView';
import { CheckoutEditor, ItemEditor, SettingsEditor, iconButton, primary } from './Editors';
import { calculateOrder, completeSale, isProductSalesEligible, money, orderDocument, prepareSale, productSalesLabel, readRegister, registerKey, saleItemSource } from './register';
import type { CartLine, CheckoutMode, PendingSale, SavedRegister, SaleItem, Transaction } from './register';
import { DOCUMENTS_UPDATED_EVENT, estimatesApiRequest } from '../../services/estimates/estimatesApi';
import type { PaymentRecord } from '../../services/estimates/estimates.types';
import './pointOfSale.css';

const saleTile = 'flex min-h-24 min-w-0 flex-col rounded-2xl border-2 border-transparent bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-lg transition-shadow enabled:hover:border-orange-500 enabled:hover:from-orange-600 enabled:hover:to-orange-700 enabled:hover:shadow-2xl focus-visible:outline-orange-700 disabled:opacity-60 sm:min-h-32 md:bg-gradient-to-br';
const saleTileIconButton = 'inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-white enabled:hover:bg-white/20 focus-visible:outline-white disabled:opacity-60 max-sm:size-7';

export default function PointOfSale() {
  const { currentUser, membershipId } = useAuthContext();
  const key = registerKey(currentUser?.uid, membershipId);
  return <Register key={key} storageKey={key} />;
}

function Register({ storageKey }: { storageKey: string }) {
  const location = useLocation();
  const { canPerform } = useAuthContext();
  const canReadSales = canPerform('read:estimates');
  const canCheckout = canPerform('write:estimates') && canReadSales;
  const [saved, setSaved] = useState(() => readRegister(storageKey));
  const [cart, setCart] = useState<CartLine[]>([]);
  const [slot, setSlot] = useState<number>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutMode>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [completedSaleId, setCompletedSaleId] = useState<string>();
  const inFlight = useRef(false);
  const { slots, settings, pending, transactions = [] } = saved;
  const [refundedSales, setRefundedSales] = useState<Set<string>>();
  const [refundsFailed, setRefundsFailed] = useState(false);
  const receiptParams = new URLSearchParams(location.search);
  const viewingReceipt = receiptParams.has('receipt') || receiptParams.has('transaction');
  const hasLinkedSales = transactions.some(row => row.sourceId);
  useEffect(() => {
    if (!hasLinkedSales || !canReadSales || viewingReceipt) return;
    let request: AbortController;
    const refresh = async () => {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const ids = await estimatesApiRequest<number[]>('/estimates/point-of-sale/refunds', { signal: controller.signal, cache: 'no-store' });
        if (controller.signal.aborted) return;
        setRefundedSales(new Set(ids.map(String)));
        setRefundsFailed(false);
      } catch {
        if (controller.signal.aborted) return;
        setRefundedSales(undefined);
        setRefundsFailed(true);
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener(DOCUMENTS_UPDATED_EVENT, refresh);
    return () => {
      request?.abort();
      window.removeEventListener('focus', refresh);
      window.removeEventListener(DOCUMENTS_UPDATED_EVENT, refresh);
    };
  }, [hasLinkedSales, canReadSales, viewingReceipt]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey) setSaved(readRegister(storageKey));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [storageKey]);
  useEffect(() => {
    if (!location.search && location.hash === '#pos-history-heading') {
      document.getElementById('pos-history-heading')?.scrollIntoView({ block: 'start' });
    }
  }, [location.hash, location.search]);
  const totals = calculateOrder(cart, settings);
  const slotCount = Math.max(12, Math.ceil((slots.length + 1) / 4) * 4);
  const orderLocked = Boolean(pending) || busy;

  const persist = (changes: Partial<SavedRegister>, transaction?: Transaction) => {
    const latest = readRegister(storageKey);
    const next = { ...latest, ...changes };
    if (transaction) {
      next.transactions = [transaction, ...(latest.transactions ?? []).filter(row => row.requestId !== transaction.requestId)];
    }
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
      setError('');
      return true;
    } catch {
      setError('The register could not save changes in this browser.');
      return false;
    }
  };

  const saveSlot = (index: number, item: SaleItem | null) => {
    const next = Array.from({ length: Math.max(slots.length, index + 1) }, (_, position) => slots[position] ?? null);
    next[index] = item;
    while (next.length && next[next.length - 1] === null) next.pop();
    if (persist({ slots: next })) {
      if (item?.source) {
        setCart(current => current.map(row =>
          saleItemSource(row) === undefined && row.id === item.id && row.title === item.title &&
          row.description === item.description && row.cents === item.cents ? { ...row, source: item.source } : row));
      }
      setSlot(undefined);
    }
  };

  const addItem = (item: SaleItem) => {
    setCompletedSaleId(undefined);
    setCart(current => {
      const match = current.find(row => row.id === item.id && row.title === item.title &&
        row.description === item.description && row.cents === item.cents && saleItemSource(row) === saleItemSource(item));
      return match
        ? current.map(row => row === match ? { ...row, quantity: row.quantity + 1 } : row)
        : [...current, { ...item, quantity: 1 }];
    });
  };

  const changeQuantity = (index: number, delta: number) => setCart(current => current
    .map((row, position) => position === index ? { ...row, quantity: row.quantity + delta } : row)
    .filter(row => row.quantity > 0));

  const finish = async (sale: PendingSale) => {
    if (inFlight.current || !canCheckout) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await completeSale(sale);
      const transaction = {
        ...result,
        requestId: sale.requestId,
        document: sale.document,
        payment: sale.payment && { method: sale.payment.method },
      };
      if (persist({ pending: undefined }, transaction)) {
        setCart([]);
        setCompletedSaleId(sale.requestId);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to complete the sale.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const submit = (name: string, email: string, phone: string, method: string, notes: string) => {
    if (!checkout || pending || inFlight.current || !cart.length || (checkout !== 'save' && !canCheckout)) return;
    const terminal = checkout === 'terminal';
    const sale = prepareSale(cart, settings, {
      customerName: name, customerEmail: email, customerPhone: phone || undefined,
    }, checkout === 'save' ? undefined : {
      method: terminal ? 'Card' : method as PaymentRecord['method'],
      notes: terminal ? [`${method} terminal`, notes].filter(Boolean).join(' · ') : notes,
    });
    if (checkout === 'save') {
      if (persist({}, { requestId: sale.requestId, document: sale.document })) {
        setCart([]);
        setCheckout(undefined);
      }
      return;
    }
    if (!persist({ pending: sale })) return;
    setCheckout(undefined);
    void finish(sale);
  };

  const transactionId = receiptParams.get('transaction');
  if (transactionId || receiptParams.has('receipt')) {
    const transaction = transactions.find(row => row.requestId === transactionId);
    return <ReceiptView key={transactionId ?? 'current'} transactionId={transactionId} transaction={transaction} storageKey={storageKey} onLinked={() => setSaved(readRegister(storageKey))} settings={settings.receipt}
      order={transactionId ? transaction?.document : location.state?.order} />;
  }

  return (
    <div className="pb-5 text-slate-900">
      <VariableHeader title="Point of Sale" Icon={Receipt} />
      <div className="pos-register-layout mx-auto mt-6 max-w-screen-2xl sm:mt-8">
        <section aria-label="Sale items" tabIndex={0}
          className="grid min-w-0 grid-cols-2 gap-2 p-0.5 focus-visible:outline-orange-600 sm:gap-3 md:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: slotCount }, (_, index) => {
            const item = slots[index];
            return item ? (
              <div key={index} className="relative flex min-w-0">
                <div className="absolute right-0 top-0 z-10 flex sm:right-1.5 sm:top-1.5">
                  <button className={saleTileIconButton} type="button" disabled={orderLocked} aria-label={`Edit ${item.title}`}
                    onClick={() => setSlot(index)}><Pencil size={14} /></button>
                  <button className={saleTileIconButton} type="button" disabled={orderLocked} aria-label={`Remove ${item.title} from register`}
                    onClick={() => saveSlot(index, null)}><X size={16} /></button>
                </div>
                <button type="button" disabled={orderLocked} onClick={() => addItem(item)}
                  className={`${saleTile} w-full items-start justify-end px-1.5 pb-3 pt-8 text-left sm:px-4 sm:pb-4 sm:pt-12`}>
                  <span className="w-full break-words text-sm font-bold sm:text-lg">{item.title}</span>
                  <span className="mt-1 max-w-full break-words text-xs font-semibold tabular-nums sm:text-base">{money(item.cents)}</span>
                </button>
              </div>
            ) : (
              <button key={index} type="button" disabled={orderLocked} aria-label={`Add Item to slot ${index + 1}`}
                onClick={() => setSlot(index)}
                className={`${saleTile} items-center justify-center gap-1`}>
                <span className="text-xs font-semibold sm:text-sm">Add Item</span>
                <span aria-hidden="true" className="rounded-full bg-white/20 p-2"><Plus size={22} /></span>
              </button>
            );
          })}
        </section>
        <aside aria-labelledby="pos-order-heading" className="sticky top-0 min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="flex items-center justify-between border-b border-slate-100 px-2 py-2 sm:px-5 sm:py-3">
            <h2 id="pos-order-heading" className="min-w-0 text-sm font-bold sm:text-xl">Current order</h2>
            <button type="button" className={`${iconButton} max-sm:size-7`} disabled={orderLocked} aria-label="Register settings"
              onClick={() => setSettingsOpen(true)}><Settings size={20} /></button>
          </header>
          {pending ? <div className="space-y-3 px-2 py-4 sm:px-5">
            <p className="font-semibold">{pending.payment ? 'Payment recording pending' : 'Sale pending'}</p>
            {pending.payment && <p className="text-sm text-slate-600">The payment was already collected. Retry to finish recording it in EzBoss.</p>}
            <p className="text-xl font-bold tabular-nums">{money(Math.round(pending.document.total * 100))}</p>
            <button type="button" className={primary} disabled={busy || !canCheckout}
              onClick={() => void finish(pending)}>{busy ? 'Saving sale…' : 'Retry sale'}</button>
          </div> : <>
            {cart.length ? <ul className="max-h-[32dvh] divide-y divide-slate-100 overflow-auto px-2 sm:max-h-[45dvh] sm:px-5">
              {cart.map((row, index) => <li key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 py-2 sm:flex sm:gap-2 sm:py-2.5">
                <div className="col-span-2 min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold">{row.title}</p>
                  <p className="text-xs tabular-nums text-slate-600">{money(row.cents)} each</p>
                  {isProductSalesEligible(row) && <label className="mt-1 flex min-h-7 items-center gap-1.5 text-xs text-slate-700">
                    <input type="checkbox" className="size-4 shrink-0 accent-orange-600"
                      aria-label={`Apply Product Sales Percentage to ${row.title}`}
                      checked={row.applyProductSalesPercentage !== false}
                      onChange={event => {
                        const checked = event.target.checked;
                        setCart(current => current.map((line, position) =>
                          position === index ? { ...line, applyProductSalesPercentage: checked } : line));
                      }} />
                    Apply Product Sales Percentage
                  </label>}
                </div>
                <div className="flex items-center">
                  <button className={`${iconButton} max-sm:size-6`} type="button" aria-label={`Decrease ${row.title} quantity`}
                    onClick={() => changeQuantity(index, -1)}><Minus size={14} /></button>
                  <span className="min-w-4 text-center text-sm tabular-nums">{row.quantity}</span>
                  <button className={`${iconButton} max-sm:size-6`} type="button" aria-label={`Increase ${row.title} quantity`}
                    onClick={() => changeQuantity(index, 1)}><Plus size={14} /></button>
                </div>
                <span className="break-all text-right text-xs font-semibold tabular-nums sm:text-sm">{money(row.cents * row.quantity)}</span>
              </li>)}
            </ul> : <p className="px-2 py-4 text-center text-xs text-slate-500 sm:px-4 sm:py-8 sm:text-sm">Tap a sale item to start an order.</p>}
            <dl className="space-y-1.5 border-t border-slate-100 px-2 py-3 text-xs tabular-nums sm:space-y-2 sm:px-5 sm:py-4 sm:text-sm">
              <div className="flex justify-between gap-1"><dt>Subtotal</dt><dd>{money(totals.items)}</dd></div>
              {cart.length > 0 && <div className="flex justify-between gap-2">
                <dt>{settings.productSalesPercentage === undefined ? 'Product Sales Percentage' : productSalesLabel(settings.productSalesPercentage)}</dt>
                <dd>{settings.productSalesPercentage === undefined
                  ? <button type="button" className="text-orange-800 underline" onClick={() => setSettingsOpen(true)}>Set rate</button>
                  : money(totals.productSales)}</dd>
              </div>}
              {cart.length > 0 && settings.charges.map(charge => <div key={charge.id} className="flex justify-between gap-2">
                <dt className="break-words">{charge.name}</dt><dd>{money(charge.cents)}</dd>
              </div>)}
              <div className="flex justify-between gap-1"><dt>Tax ({settings.taxRate}%)</dt><dd>{money(totals.tax)}</dd></div>
              <div aria-live="polite" className="flex justify-between gap-2 border-t border-orange-200 pt-2 text-base font-bold text-orange-900 sm:pt-3 sm:text-2xl">
                <dt>Total</dt><dd>{money(totals.total)}</dd>
              </div>
            </dl>
            <div className="grid gap-1.5 px-2 pb-3 sm:gap-2 sm:px-5 sm:pb-5">
              <button type="button" className={`${primary} flex min-h-10 items-center justify-center gap-2 max-sm:px-1 max-sm:py-1.5 max-sm:text-xs`} onClick={() => setCheckout('terminal')}
                disabled={!canCheckout || !cart.length || totals.total <= 0}><CreditCard size={18} className="hidden shrink-0 sm:block" /> Square / Toast Sale</button>
              {cart.length ? <Link className="secondary flex min-h-10 items-center justify-center gap-2 max-sm:px-1 max-sm:py-1.5 max-sm:text-xs"
                to="?receipt" state={{ order: orderDocument(cart, settings) }}>
                <Printer size={18} className="hidden shrink-0 sm:block" /> Print
              </Link> : <button type="button" className="secondary min-h-10 max-sm:px-1 max-sm:text-xs" disabled>Print</button>}
              <button type="button" className="secondary flex min-h-10 items-center justify-center gap-2 max-sm:px-1 max-sm:py-1.5 max-sm:text-xs" onClick={() => setCheckout('manual')}
                disabled={!canCheckout || !cart.length || totals.total <= 0}><Wallet size={18} className="hidden shrink-0 sm:block" /> Manual Payment</button>
              <button type="button" className="secondary flex min-h-10 items-center justify-center gap-2 max-sm:px-1 max-sm:py-1.5 max-sm:text-xs" onClick={() => setCheckout('save')}
                disabled={!cart.length}><Save size={18} className="hidden shrink-0 sm:block" /> Save Transaction</button>
              {!canCheckout && <p className="text-sm text-slate-600">Estimate access and editing permissions are required to record payments.</p>}
            </div>
          </>}
          {error && <p role="alert" className="mx-4 mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
          {completedSaleId && <p role="status" className="mx-4 mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
            Sale saved. <Link className="font-semibold underline" to={`?transaction=${encodeURIComponent(completedSaleId)}`}>
              Print receipt
            </Link>
          </p>}
        </aside>
      </div>
      <section aria-labelledby="pos-history-heading" className="mx-auto mt-6 max-w-screen-2xl rounded-2xl border border-slate-200 bg-white shadow-sm">
        <h2 id="pos-history-heading" className="border-b border-slate-100 px-3 py-3 text-lg font-bold sm:px-5">Transaction History</h2>
        {refundsFailed && canReadSales && <p role="status" className="px-3 py-2 text-xs text-amber-900 sm:px-5">Refund status is unavailable. Open a transaction to check its payments.</p>}
        {transactions.length ? <ul className="divide-y divide-slate-100">
          {transactions.map(({ requestId, document, invoiceId, sourceId }) => <li key={requestId}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-5 sm:px-5">
            <div className="min-w-0 break-words">
              <p className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums text-orange-700">
                {receiptNumber(requestId)}
                {canReadSales && sourceId && refundedSales?.has(sourceId) &&
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">Refunded</span>}
              </p>
              <p className="font-semibold">{document.customerName}</p>
              {document.customerPhone && <p className="text-xs text-slate-600">{document.customerPhone}</p>}
            </div>
            <span className="tabular-nums">{money(Math.round(document.total * 100))}</span>
            <div className="col-span-2 flex flex-wrap justify-end gap-2 sm:col-span-1">
              <Link className="secondary inline-flex items-center justify-center gap-2 max-sm:px-2 max-sm:text-xs"
                to={`?transaction=${encodeURIComponent(requestId)}`}>
                <Eye size={16} className="hidden shrink-0 sm:block" /> View Transaction
              </Link>
              {invoiceId || canCheckout ? <Link className={`${invoiceId ? 'secondary' : `${primary} px-3 py-2 text-sm`} inline-flex items-center justify-center gap-2 max-sm:px-2 max-sm:text-xs`}
                to={invoiceId ? `/estimates/${invoiceId}` : `/estimates/new?posTransaction=${encodeURIComponent(requestId)}`}
                target="_blank" rel="noopener noreferrer">
                <FileText size={16} className="hidden shrink-0 sm:block" /> {invoiceId ? 'Open Invoice' : 'Create Invoice'}
              </Link> : <button type="button" className={`${primary} px-3 py-2 text-sm max-sm:px-2 max-sm:text-xs`} disabled>Create Invoice</button>}
            </div>
          </li>)}
        </ul> : <p className="px-3 py-4 text-sm text-slate-500 sm:px-5">No transactions yet.</p>}
      </section>
      {slot !== undefined && <ItemEditor item={slots[slot] ?? undefined} canImport={canPerform('read:inventory')}
        error={error} onSave={item => saveSlot(slot, item)} onClose={() => setSlot(undefined)} />}
      {settingsOpen && <SettingsEditor settings={settings} error={error} onClose={() => setSettingsOpen(false)}
        onSave={next => { if (persist({ settings: next })) setSettingsOpen(false); }} />}
      {checkout && <CheckoutEditor mode={checkout} total={totals.total} error={error} onClose={() => setCheckout(undefined)} onSubmit={submit} />}
    </div>
  );
}
