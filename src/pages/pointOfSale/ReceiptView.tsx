import { receiptNumber } from './receiptNumber';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuthContext } from '../../contexts/AuthContext';
import { getEstimate } from '../../services/estimates';
import type { EstimateData, EstimateWithId } from '../../services/estimates/estimates.types';
import { primary } from './Editors';
import { completeSale, defaultReceiptSettings, invoiceBalance, money, receiptPapers, toCents, updateTransaction } from './register';
import type { ReceiptSettings, Transaction } from './register';

const PaymentsTab = lazy(() => import('../estimates/components/estimateDashboard/paymentsTab/PaymentsTab'));
const formatAmount = (amount: number) => money(toCents(amount));
type InvoiceQrResult = { id: string; status: 'ready' | 'failed' };

function InvoiceQr({ invoiceId, onResult }: { invoiceId: string; onResult: (result: InvoiceQrResult) => void }) {
  const [qr, setQr] = useState<string>();
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const invoice = await getEstimate(invoiceId, { cache: 'no-store' });
        if (!invoice) throw new Error('Invoice unavailable');
        if (invoice.emailToken && active) {
          const { toDataURL } = await import('qrcode');
          const url = new URL(`/client/estimate/${encodeURIComponent(invoice.emailToken)}`, window.location.origin);
          const image = await toDataURL(url.href, { width: 256, margin: 4 });
          if (active) {
            setQr(image);
            return;
          }
        }
        if (active) onResult({ id: invoiceId, status: 'ready' });
      } catch {
        if (active) onResult({ id: invoiceId, status: 'failed' });
      }
    }
    void load();
    return () => { active = false; };
  }, [invoiceId, onResult]);

  return qr && <figure className="pos-receipt-qr text-center">
    <img src={qr} alt="Customer invoice QR code" className="mx-auto" onLoad={() => onResult({ id: invoiceId, status: 'ready' })}
      onError={() => { setQr(undefined); onResult({ id: invoiceId, status: 'failed' }); }} />
    <figcaption>Scan to view invoice</figcaption>
  </figure>;
}

export default function ReceiptView({ order, transactionId, transaction, storageKey, onLinked, settings = defaultReceiptSettings }: {
  order?: EstimateData;
  transactionId: string | null;
  transaction?: Transaction;
  storageKey?: string;
  onLinked?: () => void;
  settings?: ReceiptSettings;
}) {
  const { userProfile, memberships, membershipId, accountKind, canPerform } = useAuthContext();
  const membership = memberships.find(row => row.id === membershipId);
  const logo = settings.showLogo && (order?.contractorCompanyLogo ||
    ((membership?.kind ?? accountKind) === 'owner' ? userProfile?.companyLogo : undefined));
  const company = membership?.companyName ?? ((membership?.kind ?? accountKind) === 'owner' ? userProfile?.company : undefined);
  const invoiceId = settings.showInvoiceQr ? transaction?.invoiceId : undefined;
  const [qrResult, setQrResult] = useState<InvoiceQrResult>();
  const [qrAttempt, setQrAttempt] = useState(0);
  const [source, setSource] = useState<EstimateWithId | null>(null);
  const [loading, setLoading] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [showRecords, setShowRecords] = useState(false);
  const request = useRef(0);
  const sourceId = transaction?.sourceId;
  async function loadPayments(id: string) {
    const token = ++request.current;
    setLoading(true);
    setPaymentError('');
    try {
      const document = await getEstimate(id, { cache: 'no-store' });
      if (!document) throw new Error();
      if (token === request.current) setSource(document);
    } catch {
      if (token === request.current) {
        setSource(null);
        setPaymentError('Could not load the payment record. Retry to print this receipt or manage payments.');
      }
    } finally {
      if (token === request.current) setLoading(false);
    }
  }
  useEffect(() => {
    if (!sourceId) return;
    const refresh = () => void loadPayments(sourceId);
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      request.current++;
      window.removeEventListener('focus', refresh);
    };
  }, [sourceId]);

  async function openPayments() {
    if (!transaction || loading) return;
    if (sourceId) {
      if (!showRecords) void loadPayments(sourceId);
      setShowRecords(!showRecords);
      return;
    }
    if (!storageKey) return;
    setPaymentError('');
    setLoading(true);
    try {
      // Link browser-only saves once. Only PaymentsTab may create a payment here.
      const linked = await completeSale({ requestId: transaction.requestId, document: transaction.document });
      updateTransaction(storageKey, transaction.requestId, linked);
      onLinked?.();
      setShowRecords(true);
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : 'Could not link this sale.');
    } finally {
      setLoading(false);
    }
  }
  const approved = source?.payments?.filter(row => row.status === 'approved') ?? [];
  const balance = source && invoiceBalance(source.total, approved);
  const qrFailed = qrResult?.status === 'failed' && qrResult.id === invoiceId;
  const preparing = loading || Boolean(sourceId && String(source?.id) !== sourceId && !paymentError) ||
    Boolean(invoiceId && qrResult?.id !== invoiceId);
  const printBlocked = preparing || Boolean(paymentError) || qrFailed;
  const receiptRef = useRef<HTMLElement>(null);
  const paper = settings.paper;
  useEffect(() => {
    if (!order || (paper !== '58mm' && paper !== '80mm')) return;
    let printReceipt: HTMLElement | undefined;
    let pageStyle: HTMLStyleElement | undefined;
    const cleanup = () => {
      printReceipt?.remove();
      pageStyle?.remove();
    };
    const prepareRoll = () => {
      cleanup();
      const receipt = receiptRef.current;
      if (!receipt || receipt.hasAttribute('data-print-blocked')) return;

      printReceipt = receipt.cloneNode(true) as HTMLElement;
      printReceipt.classList.remove('pos-receipt--transaction', 'space-y-4');
      printReceipt.classList.add('pos-receipt-measure');
      printReceipt.querySelectorAll('.no-print').forEach(control => control.remove());
      if (paper === '58mm') {
        // The Windows text driver drops grid spacing between separate text runs.
        printReceipt.querySelectorAll('.pos-receipt-totals .pos-receipt-row').forEach(row => {
          const label = row.querySelector('dt')?.textContent;
          const amount = row.querySelector('dd')?.textContent;
          if (label && amount) row.textContent = label + ': ' + amount;
        });
      }
      document.body.append(printReceipt);

      // Include every line, the totals, and any optional footer in the roll length.
      const heightMm = Math.ceil(printReceipt.getBoundingClientRect().height * 25.4 / 96) + 2;
      pageStyle = document.createElement('style');
      pageStyle.textContent = `@media print { @page pos-roll { size: ${paper} ${heightMm}mm; } }`;
      document.head.append(pageStyle);
    };
    window.addEventListener('beforeprint', prepareRoll);
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('beforeprint', prepareRoll);
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, [order, paper]);

  async function print() {
    const image = receiptRef.current?.querySelector<HTMLImageElement>('.pos-receipt-logo');
    if (image) await image.decode().catch(() => undefined);
    if (receiptRef.current?.getAttribute('data-print-blocked') === null) window.print();
  }

  const controls = (
    <div className="no-print flex flex-wrap items-center justify-between gap-3">
      <Link className="secondary" to={transactionId ? '/point-of-sale#pos-history-heading' : '/point-of-sale'} replace>
        {transactionId ? 'Back to history' : 'Back to register'}
      </Link>
      {transaction && canPerform?.('read:estimates') && (sourceId || canPerform('write:estimates')) &&
        <button type="button" className="secondary" disabled={loading} aria-expanded={showRecords} onClick={openPayments}>
          {showRecords ? 'Hide payments' : 'Payments'}
        </button>}
      {paymentError && <p role="alert" className="w-full text-sm text-red-700">{paymentError}
        {sourceId && <button className="ml-2 underline" onClick={() => loadPayments(sourceId)}>Retry</button>}
      </p>}
      {qrFailed && <p role="alert" className="w-full text-sm text-red-700">Could not load the invoice QR code.
        <button className="ml-2 underline" onClick={() => { setQrResult(undefined); setQrAttempt(attempt => attempt + 1); }}>Retry QR code</button>
      </p>}
      {order && <button type="button" className={primary} disabled={printBlocked} onClick={() => void print()}>
        {preparing ? 'Preparing receipt…' : 'Print'}
      </button>}
      {order && <p className="w-full text-sm text-slate-600">Paper size: {receiptPapers[settings.paper]}</p>}
    </div>
  );

  const receipt = (
    <main ref={receiptRef} data-print-blocked={printBlocked ? true : undefined} data-receipt-spacing={settings.sectionSpacing} className={`pos-receipt pos-receipt--${settings.paper}${transactionId ? ' pos-receipt--transaction' : ''} mx-auto max-w-lg space-y-4 rounded-xl border bg-white p-4 sm:p-6`}>
      {!transactionId && controls}
      <header className="pos-receipt-heading">
        {logo && <img src={logo} alt={company ?? 'Company logo'} className="pos-receipt-logo" />}
        {company && <p className="font-semibold">{company}</p>}
        <h1 className="text-xl font-bold">{transactionId ? 'Transaction Receipt' : 'Current Order Receipt'}</h1>
        {transactionId && <div className="font-mono text-sm">{receiptNumber(transactionId)}</div>}
        {Boolean(balance?.refunded) && <span className="inline-block rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Refunded</span>}
      </header>
      {order ? <>
        {transactionId && <address className="break-words text-sm not-italic">
          <p className="font-semibold">{order.customerName}</p>
          {order.customerPhone && <p>{order.customerPhone}</p>}
          {order.customerEmail && <p>{order.customerEmail}</p>}
        </address>}
        <ul className="pos-receipt-items divide-y border-y">
          {order.lineItems.map(line => <li key={line.id} className="pos-receipt-row py-2">
            <div className="min-w-0 break-words">
              <p className="font-semibold">{line.name}</p>
              {line.description && <p className="text-sm">{line.description}</p>}
              <p className="text-sm">{line.quantity} × {formatAmount(line.unitPrice)}</p>
            </div>
            <span>{formatAmount(line.total)}</span>
          </li>)}
        </ul>
        <dl className="pos-receipt-totals space-y-2 tabular-nums">
          <div className="pos-receipt-row"><dt>Subtotal</dt><dd>{formatAmount(order.subtotal)}</dd></div>
          <div className="pos-receipt-row"><dt>Tax ({order.taxRate}%)</dt><dd>{formatAmount(order.tax)}</dd></div>
          <div className="pos-receipt-row pos-receipt-total border-t pt-2 font-bold"><dt>Total</dt><dd>{formatAmount(order.total)}</dd></div>
          {settings.showPayment && approved.map(payment => <div key={payment.id} className="pos-receipt-row">
            <dt>{payment.netReceivedCents != null && payment.netReceivedCents !== toCents(payment.amount) ? 'Net received' : 'Paid'} - {payment.method}</dt><dd>{money(payment.netReceivedCents ?? toCents(payment.amount))}</dd>
          </div>)}
          {settings.showPayment && balance && balance.refunded > 0 && <div className="pos-receipt-row">
            <dt>Refunded</dt><dd>{money(balance.refunded)}</dd>
          </div>}
          {settings.showPayment && !sourceId && transaction?.payment && <div className="pos-receipt-row">
            <dt>Paid - {transaction.payment.method}</dt><dd>{formatAmount(order.total)}</dd>
          </div>}
        </dl>
        {invoiceId && <InvoiceQr key={invoiceId + ':' + qrAttempt} invoiceId={invoiceId} onResult={setQrResult} />}
      </> : <p role="status">This receipt is no longer available.</p>}
    </main>
  );

  return transactionId ? (
    <>
      <div className="pos-transaction-view">
        {controls}
        {receipt}
      </div>
      {showRecords && loading && <p className="no-print text-center" role="status">Loading payments…</p>}
      {showRecords && source && sourceId && <section className="no-print mt-5 rounded-xl bg-white p-4">
        <Suspense fallback={<p>Loading payments…</p>}>
          <PaymentsTab estimate={source} onUpdate={() => loadPayments(sourceId)} />
        </Suspense>
      </section>}
    </>
  ) : receipt;
}
