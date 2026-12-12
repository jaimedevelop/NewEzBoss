import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuthContext } from '../../contexts/AuthContext';
import { getEstimate } from '../../services/estimates';
import type { EstimateData } from '../../services/estimates/estimates.types';
import { primary } from './Editors';
import { defaultReceiptSettings, money, receiptPapers, toCents } from './register';
import type { ReceiptSettings, Transaction } from './register';

const formatAmount = (amount: number) => money(toCents(amount));

function InvoiceQr({ invoiceId, onReady }: { invoiceId: string; onReady: (id: string) => void }) {
  const [qr, setQr] = useState<string>();
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const invoice = await getEstimate(invoiceId);
        if (invoice?.emailToken && active) {
          const { toDataURL } = await import('qrcode');
          const url = new URL(`/client/estimate/${encodeURIComponent(invoice.emailToken)}`, window.location.origin);
          const image = await toDataURL(url.href, { width: 256, margin: 4 });
          if (active) {
            setQr(image);
            return;
          }
        }
      } catch {
        // The receipt can still print if its optional invoice link is unavailable.
      }
      if (active) onReady(invoiceId);
    }
    void load();
    return () => { active = false; };
  }, [invoiceId, onReady]);

  return qr && <figure className="pos-receipt-qr text-center">
    <img src={qr} alt="Customer invoice QR code" className="mx-auto" onLoad={() => onReady(invoiceId)}
      onError={() => { setQr(undefined); onReady(invoiceId); }} />
    <figcaption>Scan to view invoice</figcaption>
  </figure>;
}

export default function ReceiptView({ order, transactionId, transaction, settings = defaultReceiptSettings }: {
  order?: EstimateData;
  transactionId: string | null;
  transaction?: Transaction;
  settings?: ReceiptSettings;
}) {
  const { userProfile, memberships, membershipId, accountKind } = useAuthContext();
  const membership = memberships.find(row => row.id === membershipId);
  const logo = settings.showLogo && (order?.contractorCompanyLogo ||
    ((membership?.kind ?? accountKind) === 'owner' ? userProfile?.companyLogo : undefined));
  const company = membership?.companyName ?? ((membership?.kind ?? accountKind) === 'owner' ? userProfile?.company : undefined);
  const invoiceId = settings.showInvoiceQr ? transaction?.invoiceId : undefined;
  const [readyInvoiceId, setReadyInvoiceId] = useState<string>();
  const [legacyPayment, setLegacyPayment] = useState<{ sourceId: string; method?: string; amount?: number }>();
  const legacySourceId = settings.showPayment && !transaction?.payment ? transaction?.sourceId : undefined;
  useEffect(() => {
    if (!legacySourceId || !transactionId) return;
    let active = true;
    void getEstimate(legacySourceId).then(source => {
      const saleMarker = `POS sale ${transactionId}`;
      const payment = source?.payments?.find(row => row.status === 'approved' &&
        (row.notes === saleMarker || row.notes?.endsWith(` · ${saleMarker}`)));
      if (active) setLegacyPayment({ sourceId: legacySourceId, method: payment?.method, amount: payment?.amount });
    }).catch(() => {
      if (active) setLegacyPayment({ sourceId: legacySourceId });
    });
    return () => { active = false; };
  }, [legacySourceId, transactionId]);

  const historicalPayment = legacyPayment?.sourceId === legacySourceId ? legacyPayment : undefined;
  const paymentMethod = transaction?.payment?.method ?? historicalPayment?.method;
  const preparing = (invoiceId && invoiceId !== readyInvoiceId) || (legacySourceId && !historicalPayment);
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
      if (!receipt) return;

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
    const image = document.querySelector<HTMLImageElement>('.pos-receipt-logo');
    if (image) await image.decode().catch(() => undefined);
    window.print();
  }

  const controls = (
    <div className="no-print flex flex-wrap items-center justify-between gap-3">
      <Link className="secondary" to={transactionId ? '/point-of-sale#pos-history-heading' : '/point-of-sale'} replace>
        {transactionId ? 'Back to history' : 'Back to register'}
      </Link>
      {order && <button type="button" className={primary} disabled={Boolean(preparing)} onClick={() => void print()}>
        {preparing ? 'Preparing receipt…' : 'Print'}
      </button>}
      {order && <p className="w-full text-sm text-slate-600">Paper size: {receiptPapers[settings.paper]}</p>}
    </div>
  );

  const receipt = (
    <main ref={receiptRef} data-receipt-spacing={settings.sectionSpacing} className={`pos-receipt pos-receipt--${settings.paper}${transactionId ? ' pos-receipt--transaction' : ''} mx-auto max-w-lg space-y-4 rounded-xl border bg-white p-4 sm:p-6`}>
      {!transactionId && controls}
      <header className="pos-receipt-heading">
        {logo && <img src={logo} alt={company ?? 'Company logo'} className="pos-receipt-logo" />}
        {company && <p className="font-semibold">{company}</p>}
        <h1 className="text-xl font-bold">{transactionId ? 'Transaction Receipt' : 'Current Order Receipt'}</h1>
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
          {settings.showPayment && paymentMethod && <div className="pos-receipt-row">
            <dt>Paid · {paymentMethod}</dt><dd>{formatAmount(historicalPayment?.amount ?? order.total)}</dd>
          </div>}
        </dl>
        {invoiceId && <InvoiceQr key={invoiceId} invoiceId={invoiceId} onReady={setReadyInvoiceId} />}
      </> : <p role="status">This receipt is no longer available.</p>}
    </main>
  );

  return transactionId ? (
    <div className="pos-transaction-view">
      {controls}
      {receipt}
    </div>
  ) : receipt;
}
