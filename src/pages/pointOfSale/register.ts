import { addPayment, createEstimateRow, getEstimate, issueInvoice } from '../../services/estimates';
import { localPaymentDate } from '../../services/estimates/paymentDates';
import type { EstimateData, PaymentRecord } from '../../services/estimates/estimates.types';
import type { PricingProfile } from '../../services/inventory/labor/labor.types';
import type { HierarchyItemType } from '../../services/categories/hierarchyApi';

export type SaleItemSource = HierarchyItemType | 'custom';
export type SaleItem = {
  id: string; title: string; description: string; cents: number;
  source?: SaleItemSource;
  inventoryProduct?: true;
};
export type Charge = { id: string; name: string; cents: number };
export const receiptPapers = {
  '58mm': '58 mm',
  '80mm': '80 mm',
  letter: 'Letter',
  a4: 'A4',
} as const;
export const receiptSectionSpacings = {
  compact: 'Compact',
  standard: 'Standard',
  roomy: 'Roomy',
} as const;
export type ReceiptSettings = {
  sectionSpacing?: keyof typeof receiptSectionSpacings;
  paper: keyof typeof receiptPapers;
  showLogo: boolean;
  showPayment: boolean;
  showInvoiceQr: boolean;
};
export const defaultReceiptSettings: ReceiptSettings = {
  paper: '58mm', showLogo: false, showPayment: false, showInvoiceQr: false,
};
export type RegisterSettings = {
  taxRate: number; productSalesPercentage?: number; charges: Charge[]; receipt?: ReceiptSettings;
};
export type CartLine = SaleItem & { quantity: number; applyProductSalesPercentage?: boolean };
export type CheckoutMode = 'save' | 'manual' | 'terminal';
export type PendingSale = {
  requestId: string;
  document: EstimateData;
  payment?: { method: PaymentRecord['method']; notes: string; date: string };
};

export type Transaction = Pick<PendingSale, 'requestId' | 'document'> & {
  payment?: Pick<NonNullable<PendingSale['payment']>, 'method'>;
  sourceId?: string;
  invoiceId?: string;
};

export type SavedRegister = {
  slots: (SaleItem | null)[];
  settings: RegisterSettings;
  pending?: PendingSale;
  transactions?: Transaction[];
};

const emptyRegister: SavedRegister = { slots: [], settings: { taxRate: 0, charges: [] } };

export { registerKey } from './registerKey';

export function readRegister(key: string): SavedRegister {
  try {
    const saved = window.localStorage.getItem(key);
    return saved ? JSON.parse(saved) : emptyRegister;
  } catch {
    return emptyRegister;
  }
}

export function updateTransaction(key: string, requestId: string, fields: Pick<Transaction, 'sourceId' | 'invoiceId'>) {
  const register = readRegister(key);
  window.localStorage.setItem(key, JSON.stringify({
    ...register,
    transactions: register.transactions?.map(transaction =>
      transaction.requestId === requestId ? { ...transaction, ...fields } : transaction),
  }));
}

export const toCents = (amount: number) => Math.round((amount + Number.EPSILON) * 100);
export const money = (cents: number) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD',
}).format(cents / 100);

export function saleItemSource(item: SaleItem) {
  return item.source ?? (item.inventoryProduct ? 'product' : undefined);
}

export function isProductSalesEligible(item: SaleItem) {
  const source = saleItemSource(item);
  return source === 'product' || source === 'custom';
}

export function clientPrice(profile: PricingProfile, units: number, quantities: Record<string, string>) {
  const billable = profile.strategy === 'hourly_passthrough' || profile.strategy === 'measured'
    ? profile.baseRate * units
    : profile.baseRate;
  const overage = profile.strategy === 'tiered'
    ? Math.max(0, units - (profile.includedUnits ?? 0)) * (profile.overageRate ?? 0)
    : 0;
  const extras = (profile.additionalCharges ?? []).reduce(
    (sum, charge) => sum + charge.rate * Number(quantities[charge.id] || 0), 0,
  );
  return Math.max(billable + overage, profile.minimumCharge ?? 0) + extras;
}

export function calculateOrder(cart: CartLine[], settings: RegisterSettings) {
  const items = cart.reduce((sum, row) => sum + row.cents * row.quantity, 0);
  const eligibleItems = cart.reduce((sum, row) =>
    isProductSalesEligible(row) && row.applyProductSalesPercentage !== false ? sum + row.cents * row.quantity : sum, 0);
  const productSales = toCents(eligibleItems / 100 * (settings.productSalesPercentage ?? 0) / 100);
  const fees = cart.length ? settings.charges.reduce((sum, charge) => sum + charge.cents, 0) : 0;
  const subtotal = items + productSales + fees;
  const tax = toCents(subtotal / 100 * settings.taxRate / 100);
  return { items, productSales, subtotal, tax, total: subtotal + tax };
}

export const productSalesLabel = (percentage?: number) => `Product Sales Percentage (${percentage ?? 0}%)`;

export function prepareSale(cart: CartLine[], settings: RegisterSettings,
  customer: Pick<EstimateData, 'customerName' | 'customerEmail' | 'customerPhone'>,
  payment?: Omit<NonNullable<PendingSale['payment']>, 'date'>): PendingSale {
  return {
    requestId: crypto.randomUUID(),
    payment: payment && { ...payment, date: localPaymentDate() },
    document: { ...orderDocument(cart, settings), ...customer },
  };
}

export function orderDocument(cart: CartLine[], settings: RegisterSettings): EstimateData {
  const { productSales, subtotal, tax, total } = calculateOrder(cart, settings);
  const charges = cart.length ? [...settings.charges] : [];
  if (productSales > 0) {
    charges.unshift({ id: 'product-sales', name: productSalesLabel(settings.productSalesPercentage), cents: productSales });
  }
  const lines: CartLine[] = [...cart, ...charges.map(charge => ({
    ...charge, title: charge.name, description: '', quantity: 1,
  }))];
  return {
    customerName: '', customerEmail: '', type: 'quick', estimateState: 'draft', projectDescription: 'Point of Sale',
    lineItems: lines.map((row, index) => ({
      id: `${row.id}-${index}`, name: row.title, description: row.description, quantity: row.quantity,
      unitPrice: row.cents / 100, total: (row.cents * row.quantity) / 100, type: saleItemSource(row) ?? 'custom',
    })),
    subtotal: subtotal / 100, discount: 0, tax: tax / 100, taxRate: settings.taxRate, total: total / 100,
  };
}

export async function completeSale(sale: PendingSale) {
  const source = await createEstimateRow(sale.document, sale.requestId, { pointOfSale: true });
  const sourceId = String(source.id);
  if (toCents(Number(source.total)) !== toCents(sale.document.total)) {
    throw new Error('The saved total differs from this sale. Review the source document before recording payment.');
  }
  if (sale.payment) {
    const notes = [sale.payment.notes, `POS sale ${sale.requestId}`].filter(Boolean).join(' · ');
    const sourceDocument = await getEstimate(sourceId);
    if (!sourceDocument) throw new Error('Unable to verify payments. Retry this sale.');
    if (!sourceDocument.payments?.some(payment => payment.status === 'approved' && payment.notes === notes)) {
      await addPayment(sourceId, {
        ...sale.payment, notes, amount: sale.document.total, status: 'approved', createdBy: '',
      });
    }
  }
  return { sourceId, invoiceId: source.issuedInvoiceId ? String(source.issuedInvoiceId) : undefined };
}

export async function issueSaleInvoice(source: { id: string | number; issuedInvoiceId?: string | number | null; issuedInvoiceNumber?: string | null }) {
  if (source.issuedInvoiceId) return { id: String(source.issuedInvoiceId), number: source.issuedInvoiceNumber };
  const sourceId = String(source.id);
  try {
    const invoice = await issueInvoice(sourceId);
    return { id: String(invoice.id), number: invoice.invoiceNumber };
  } catch (error) {
    const existing = await getEstimate(sourceId);
    if (!existing?.issuedInvoiceId) throw error;
    return { id: String(existing.issuedInvoiceId), number: existing.issuedInvoiceNumber };
  }
}

export function invoiceBalance(total: number, payments: Pick<PaymentRecord, 'amount' | 'status' | 'netReceivedCents' | 'refundedCents'>[] = []) {
  const approved = payments.filter(payment => payment.status === 'approved');
  const gross = approved.reduce((sum, payment) => sum + toCents(payment.amount), 0);
  const paid = approved.reduce((sum, payment) => sum + (payment.netReceivedCents ?? toCents(payment.amount)), 0);
  const refunded = approved.reduce((sum, payment) => sum + (payment.refundedCents ?? 0), 0);
  return { paid, due: toCents(total) - gross, refunded, adjusted: paid !== gross };
}
