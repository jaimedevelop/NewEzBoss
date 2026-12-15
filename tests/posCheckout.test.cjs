const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { build } = require('esbuild');

async function loadRegister(estimates) {
  const result = await build({
    entryPoints: [path.resolve(__dirname, '../src/pages/pointOfSale/register.ts')],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    external: ['../../services/estimates'],
  });
  const mod = { exports: {} };
  const load = name => name === '../../services/estimates' ? estimates : require(name);
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(load, mod, mod.exports);
  return mod.exports;
}

const sale = {
  requestId: 'be396a92-1466-491d-9639-1b6be47ce559',
  document: { total: 25 },
  payment: { method: 'Cash', date: '2026-12-07', notes: 'Received' },
};

for (const method of ['Cash', 'Card']) {
  test(`POS checkout records ${method} without requesting an invoice`, async () => {
    const checkout = { ...sale, payment: { ...sale.payment, method } };
    const payments = [];
    const { completeSale } = await loadRegister({
      createEstimateRow: async (...args) => {
        assert.deepEqual(args, [checkout.document, checkout.requestId, { pointOfSale: true }]);
        return { id: 10, total: '25.00' };
      },
      getEstimate: async () => ({ payments }),
      addPayment: async (id, payment) => {
        assert.equal(id, '10');
        payments.push(payment);
      },
    });

    assert.deepEqual(await completeSale(checkout), { sourceId: '10', invoiceId: undefined });
    assert.deepEqual(await completeSale(checkout), { sourceId: '10', invoiceId: undefined });
    assert.equal(payments.length, 1);
    assert.equal(payments[0].method, method);
    assert.equal(payments[0].amount, 25);
  });
}

test('retry keeps an invoice that was already issued for an older sale', async () => {
  const { completeSale } = await loadRegister({
    createEstimateRow: async () => ({ id: 10, total: '25.00', issuedInvoiceId: 20 }),
    getEstimate: async () => ({
      payments: [{ status: 'approved', notes: `Received · POS sale ${sale.requestId}` }],
    }),
  });
  assert.deepEqual(await completeSale(sale), { sourceId: '10', invoiceId: '20' });
});

test('linking a saved receipt reuses its request ID and never creates a payment', async () => {
  const { completeSale } = await loadRegister({
    createEstimateRow: async (document, id, options) => {
      assert.equal(id, sale.requestId);
      assert.equal(options.pointOfSale, true);
      return { id: 42, total: document.total };
    },
    addPayment: () => assert.fail('Only an explicit payment should write to the ledger'),
  });
  const result = await completeSale({ requestId: sale.requestId, document: sale.document });
  assert.equal(result.sourceId, '42');
});

test('receipt number survives UUID case changes and fits a narrow receipt', async () => {
  const result = await build({
    entryPoints: [path.resolve(__dirname, '../src/pages/pointOfSale/receiptNumber.ts')],
    write: false, format: 'esm',
  });
  const { receiptNumber } = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
  assert.equal(receiptNumber(sale.requestId), 'POS-BE396A92E47CE559');
  assert.equal(receiptNumber(sale.requestId.toUpperCase()), receiptNumber(sale.requestId));
});

test('POS invoice uses the same payment ledger without charging again', async () => {
  const { invoiceBalance, issueSaleInvoice } = await loadRegister({
    issueInvoice: async id => {
      assert.equal(id, '42');
      return { id: 72, invoiceNumber: 'INV-2026-72' };
    },
    addPayment: () => assert.fail('Invoice creation must not post another payment'),
  });
  assert.deepEqual(invoiceBalance(100), {paid: 0, due: 10000, refunded: 0, adjusted: false});
  const payments = [{status: 'approved', amount: 40}, {status: 'pending', amount: 60}];
  assert.deepEqual(invoiceBalance(100, payments), {paid: 4000, due: 6000, refunded: 0, adjusted: false});
  payments[1].status = 'approved';
  assert.deepEqual(invoiceBalance(100, payments), {paid: 10000, due: 0, refunded: 0, adjusted: false});
  assert.deepEqual(await issueSaleInvoice({id: '42'}), {id: '72', number: 'INV-2026-72'});
});

test('invoice preview separates received funds from the existing balance after a refund', async () => {
  const { invoiceBalance } = await loadRegister({});
  assert.deepEqual(invoiceBalance(100, [
    { status: 'approved', amount: 100, netReceivedCents: 0, refundedCents: 10000 },
    { status: 'pending', amount: 100 },
  ]), { paid: 0, due: 0, refunded: 10000, adjusted: true });
  assert.deepEqual(invoiceBalance(100, [
    { status: 'approved', amount: 40, netReceivedCents: 2500, refundedCents: 1000 },
  ]), { paid: 2500, due: 6000, refunded: 1000, adjusted: true });
});
