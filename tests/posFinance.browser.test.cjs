const assert = require('node:assert/strict');
const { test } = require('node:test');
const { build } = require('esbuild');
const { chromium } = require('playwright');

const fixture = () => build({
  stdin: {
    resolveDir: process.cwd(),
    loader: 'tsx',
    contents: `
      import { createRoot } from 'react-dom/client';
      import { MemoryRouter } from 'react-router-dom';
      import Finances from './src/pages/finances/Finances';
      import { emptyData } from './src/pages/finances/ledger';
      import ReceiptView from './src/pages/pointOfSale/ReceiptView';
      import PointOfSale from './src/pages/pointOfSale/PointOfSale';
      import { defaultReceiptSettings } from './src/pages/pointOfSale/register';

      const order = { estimateState: 'draft', customerName: 'Receipt customer',
        total: 100, subtotal: 100, tax: 0, taxRate: 0, lineItems: [] };
      const requestId = '10000000-0000-4000-8000-000000000101';
      const transaction = { requestId, sourceId: '101', document: order };
      const payment = { id: 1, status: 'approved', amount: 100, netReceivedCents: 2000,
        refundedCents: 8000, method: 'Stripe', date: '2026-12-14' };
      const receipt = { id: 'pos-101', estimateId: '101', posRequestId: requestId, version: 0, receiptOnly: true,
        data: { ...emptyData(), estimate: 'Sale 101' },
        paymentSummary: { total: 100, paid: 100, status: 'paid', payments: [] } };
      const invoice = { ...receipt, id: 'invoice-row', version: 1, receiptOnly: false, invoiceId: '104',
        data: { ...receipt.data, invoice: 'Invoice 104' },
        paymentSummary: { total: 100, paid: 20, refunded: 80, status: 'partial', payments: [] } };

      window.testState = { rows: [receipt], financeFailed: false, paymentFailed: true, qrFailed: true, prints: 0, invoice };
      window.print = () => { window.testState.prints++; };
      window.fetch = async url => {
        if (url.endsWith('/finance-records')) {
          return window.testState.financeFailed
            ? new Response('{}', { status: 503 }) : Response.json(window.testState.rows);
        }
        if (url.endsWith('/estimates/104')) {
          return window.testState.qrFailed ? new Response('{}', { status: 503 }) : Response.json({ ...order, id: 104 });
        }
        if (url.endsWith('/estimates/point-of-sale/refunds')) return Response.json([101]);
        if (url.endsWith('/estimates/101')) {
          return window.testState.paymentFailed
            ? new Response('{}', { status: 503 })
            : Response.json({ ...order, id: 101, payments: [payment] });
        }
        throw new Error('Unexpected request: ' + url);
      };
      if (location.pathname === '/point-of-sale') {
        localStorage.setItem('ezboss.pos.v1:owner:', JSON.stringify({
          slots: [], settings: { taxRate: 0, charges: [] }, transactions: [transaction],
        }));
      }
      createRoot(document.getElementById('root')).render(
        <MemoryRouter>{location.pathname === '/point-of-sale' ? <PointOfSale /> :
          location.pathname === '/receipt' || location.pathname === '/receipt-qr'
          ? <ReceiptView order={order}
              transaction={location.pathname === '/receipt-qr' ? { ...transaction, invoiceId: '104' } : transaction}
              transactionId={requestId} settings={{ ...defaultReceiptSettings, showPayment: true, showInvoiceQr: true }} />
          : <Finances />}</MemoryRouter>);
    `,
  },
  bundle: true, write: false, jsx: 'automatic', format: 'iife', loader: { '.css': 'empty' },
  define: { 'import.meta.env': JSON.stringify({ VITE_API_URL: 'https://api.test' }) },
  plugins: [{ name: 'session-fixture', setup(bundler) {
    bundler.onResolve({ filter: /contexts\/AuthContext$/ }, () => ({ path: 'auth', namespace: 'fixture' }));
    bundler.onResolve({ filter: /(?:^|\/)apiAuth$/ }, () => ({ path: 'token', namespace: 'fixture' }));
    bundler.onResolve({ filter: /\?url$/ }, () => ({ path: 'asset', namespace: 'fixture' }));
    bundler.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
      contents: path === 'auth'
        ? 'const auth={currentUser:{uid:"owner"},memberships:[],accountKind:"owner",canPerform:()=>true}; export const useAuthContext=()=>auth;'
        : path === 'token' ? 'export const getApiAccessToken=async()=>"test";' : 'export default "/unused-asset";',
    }));
  } }],
});

test('POS Finance refresh and receipt printing recover from failed requests', async () => {
  const { outputFiles: [script] } = await fixture();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 950 } });
      try {
        await page.route('https://app.test/**', route => route.fulfill({ body: '<div id="root"></div>', contentType: 'text/html' }));
        await page.goto('https://app.test/finances');
        await page.addScriptTag({ content: script.text });
        const sale = page.getByRole('link', { name: 'Open estimate Sale 101' });
        await sale.waitFor();
        assert.equal(await page.getByRole('button', { name: 'Delete row' }).isDisabled(), true);
        await page.evaluate(() => {
          window.testState.financeFailed = true;
          window.dispatchEvent(new Event('focus'));
        });
        await page.getByRole('alert').filter({ hasText: 'may be out of date' }).waitFor();
        assert.equal(await sale.count(), 1);
        await page.evaluate(() => {
          window.testState.financeFailed = false;
          window.testState.rows = [window.testState.invoice];
        });
        await page.getByRole('button', { name: 'Retry refresh' }).click();
        await page.getByRole('link', { name: 'Open invoice Invoice 104' }).waitFor();
        assert.equal(await page.getByText('Refunded', { exact: true }).count(), 1);
        assert.equal(await page.getByRole('alert').count(), 0);
        // The invoiced row replaces the synthetic receipt instead of duplicating it.
        assert.equal(await sale.count(), 1);
        assert.equal(await page.locator('tbody tr').count(), 1);

        await page.goto('https://app.test/receipt');
        await page.addScriptTag({ content: script.text });
        await page.getByRole('alert').filter({ hasText: 'Could not load the payment record' }).waitFor();
        const print = page.getByRole('button', { name: 'Print', exact: true });
        assert.equal(await print.isDisabled(), true);
        assert.equal(await page.locator('.pos-receipt').getAttribute('data-print-blocked'), 'true');
        await page.addStyleTag({ path: 'src/pages/pointOfSale/pointOfSale.css' });
        await page.emulateMedia({ media: 'print' });
        assert.equal(await page.locator('.pos-receipt').isHidden(), true);
        await page.emulateMedia({ media: 'screen' });
        await page.evaluate(() => { window.testState.paymentFailed = false; });
        await page.getByRole('button', { name: 'Retry', exact: true }).click();
        await page.getByText('Net received - Stripe', { exact: true }).waitFor();
        await print.click();
        assert.equal(await page.evaluate(() => window.testState.prints), 1);

        await page.goto('https://app.test/receipt-qr');
        await page.addScriptTag({ content: script.text });
        await page.getByRole('alert').filter({ hasText: 'Could not load the invoice QR code' }).waitFor();
        await page.evaluate(() => { window.testState.paymentFailed = false; });
        await page.getByRole('button', { name: 'Retry', exact: true }).click();
        await page.getByText('Net received - Stripe', { exact: true }).waitFor();
        assert.equal(await print.isDisabled(), true);
        await page.evaluate(() => { window.testState.qrFailed = false; });
        await page.getByRole('button', { name: 'Retry QR code' }).click();
        await print.click();
        assert.equal(await page.evaluate(() => window.testState.prints), 1);

        await page.goto('https://app.test/point-of-sale');
        await page.addScriptTag({ content: script.text });
        await page.getByRole('region', { name: 'Transaction History' }).getByText('Refunded', { exact: true }).waitFor();
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
});
