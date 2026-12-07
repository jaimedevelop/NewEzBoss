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
