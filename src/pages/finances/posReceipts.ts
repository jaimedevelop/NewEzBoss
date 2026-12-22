import type { ApiEstimateRow } from '../../services/estimates/estimates.mapper';
import type { LedgerRow } from './ledger';

// Older finance endpoints only include invoiced sales. Use server-approved
// payments, never amounts or payment status from browser storage.
export function mergePosReceipts(rows: LedgerRow[], ids: Map<string, string>, sales: ApiEstimateRow[]) {
  const linked = new Set(rows.map(row => String(row.estimateId)));
  const result = rows.map(row => {
    const id = ids.get(String(row.estimateId));
    return id && !row.posRequestId ? { ...row, posRequestId: id } : row;
  });
  for (const sale of sales) {
    const estimateId = String(sale.id);
    const posRequestId = ids.get(estimateId);
    if (!posRequestId || linked.has(estimateId) || !sale.pointOfSale || sale.archivedAt ||
        sale.sourceEstimateId || sale.issuedInvoiceId || sale.invoiceNumber) continue;
    const payments = (sale.payments ?? []).filter(p => p.status === 'approved')
      .sort((a,b) => a.date.localeCompare(b.date) || a.id - b.id)
      .map(p => ({ amount: p.netReceivedCents == null ? Number(p.amount) : Number(p.netReceivedCents) / 100,
        refunded: Number(p.refundedCents ?? 0), method: p.method, date: p.date }));
    if (!payments.length) continue;
    const cents = payments.reduce((sum, p) => sum + Math.round(p.amount * 100), 0);
    const total = Number(sale.total);
    result.push({
      id: 'pos-' + estimateId, estimateId, posRequestId, version: 0, receiptOnly: true,
      data: {
        date: sale.createdDate?.slice(0,10) || sale.createdAt?.slice(0,10) || payments[0].date.slice(0,10),
        completedFor: sale.customerName ?? '', estimate: sale.estimateNumber ?? '', invoice: '',
        poNumber: sale.poNumber ?? '', serviceAddress: sale.serviceAddress ?? '',
        invoiceValue: '', payment: '', paymentMethod: '', paymentDate: '', jobCompletionDate: '', agent: '',
      },
      paymentSummary: { payments, total, paid: cents / 100,
        refunded: payments.reduce((sum, payment) => sum + payment.refunded, 0) / 100,
        status: cents <= 0 ? 'unpaid' : cents < Math.round(total * 100) ? 'partial' : 'paid' },
    });
    linked.add(estimateId);
  }
  return result;
}
