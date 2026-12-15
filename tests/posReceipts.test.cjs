const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const path = require('node:path');
const code = buildSync({ entryPoints: [path.resolve(__dirname, '../src/pages/finances/posReceipts.ts')], format: 'esm', write: false });
const helpers = import('data:text/javascript;base64,' + Buffer.from(code.outputFiles[0].contents).toString('base64'));
const ids = new Map([['42', 'receipt-id']]);
const sale = { id: 42, pointOfSale: true, total: '100', createdDate: '2026-12-12', payments: [
  { status: 'approved', method: 'Cash', amount: '40.00', date: '2026-12-12' },
  { status: 'pending', method: 'Card', amount: '60.00', date: '2026-12-12' },
] };

test('approved POS payments show once and pending funds do not count', async () => {
  const { mergePosReceipts } = await helpers;
  const rows = mergePosReceipts([], ids, [sale, sale]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].paymentSummary.paid, 40);
  assert.equal(rows[0].paymentSummary.status, 'partial');
  assert.equal(rows[0].receiptOnly, true);
  assert.equal(rows[0].posRequestId, 'receipt-id');
});

test('linked invoice and server receipts win over the fallback', async () => {
  const { mergePosReceipts } = await helpers;
  for (const row of [{ estimateId: '42', invoiceId: '123' }, { estimateId: '42', posRequestId: 'server' }]) {
    const rows = mergePosReceipts([row], ids, [sale]);
    assert.deepEqual(rows, [{ ...row, posRequestId: row.posRequestId ?? 'receipt-id' }]);
  }
  for (const patch of [{payments: []}, {archivedAt:'2026-12-12'}, {issuedInvoiceId:123}, {pointOfSale:false}, {id:43}]) {
    assert.deepEqual(mergePosReceipts([], ids, [{...sale, ...patch}]), []);
  }
});

test('receipt fallback keeps fully refunded sales and reports only net funds', async () => {
  const { mergePosReceipts } = await helpers;
  const [row] = mergePosReceipts([], ids, [{ ...sale, payments: [
    { ...sale.payments[0], netReceivedCents: 0, refundedCents: 4000 },
    sale.payments[1],
  ] }]);
  assert.equal(row.paymentSummary.paid, 0);
  assert.equal(row.paymentSummary.refunded, 40);
  assert.equal(row.paymentSummary.payments[0].amount, 0);
});
