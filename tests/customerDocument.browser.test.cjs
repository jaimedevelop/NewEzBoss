const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { build } = require('esbuild');
const { chromium } = require('playwright');

test('client document at desktop and phone widths preserves visibility and exports a fresh PDF', async () => {
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import CustomerDocument from './src/pages/client/components/CustomerDocument';
      import { apiDetailRowToEstimate } from './src/services/estimates/estimates.mapper';
      import { isClientViewTabVisible } from './src/services/estimates/estimates.types';
      const root = createRoot(document.getElementById('root'));
      const value = apiDetailRowToEstimate({
        id: 7, estimateState: 'invoice', invoiceNumber: 'INV-77', estimateNumber: 'EST-23',
        customerName: 'Client', serviceAddress: '34 Lake', serviceAddress2: 'Suite 12',
        serviceCity: 'Tampa', serviceState: 'FL', serviceZipCode: '33601',
        contractorCompany: 'Widgets', contractorCompanyPhone: '8135551234',
        contractorCompanyEmail: 'team@widgets.test', contractorCompanyWebsite: 'widgets.test',
        contractorCompanyLicenses: [{ type: 'License', number: 'ABC123' }],
        groups: [{ id: 8, name: 'Kitchen', description: 'West wing', showPrice: true }],
        lineItems: [{ id: 1, description: 'Counters', quantity: 3, groupId: 8 },
          { id: 2, description: 'Tile', quantity: 2, groupId: 8 }],
        groupTotals: { 8: 300 }, total: 270, subtotal: 300, discount: 10, discountType: 'percentage',
        payments: [{ id: 9, amount: 70, status: 'approved', method: 'Cash', date: '2026-03-02' }],
        clientViewSettings: { displayMode: 'byGroup', showGroupPrices: true, showItemPrices: false,
          showTotal: true, showPaymentsTab: true, showHistoryTab: true,
          presentationOrder: { 'items:byGroup:Kitchen': ['2','1'] } },
      });
      if (isClientViewTabVisible(value.clientViewSettings, 'history')) throw Error('Internal history exposed');
      window.showDoc = (settings = {}, totals = value.groupTotals) => {
        const estimate = {...value, groupTotals: totals, clientViewSettings: {...value.clientViewSettings, ...settings}};
        root.render(<CustomerDocument estimate={estimate} reload={async () => ({...estimate, currentRevision: window.nextRevision ?? estimate.currentRevision})}
          onRefresh={() => window.refreshed = true} />);
      };
      window.duplicateGroup = () => {
        value.groups = [...value.groups, { id: '9', name: 'Kitchen', description: 'East wing', showPrice: true }];
        value.lineItems = [...value.lineItems, { id: '3', groupId: '9', description: 'Lighting', quantity: 1, pricesRedacted: true }];
        window.showDoc({ showPaymentsTab: false }, { 8: 100, 9: 200 });
      };
      window.showDoc();
    ` },
    jsx: 'automatic', bundle: true, write: false, format: 'iife', logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
  });
  const assets = process.env.EZBOSS_WEB_ASSETS || 'dist/assets';
  const css = fs.readdirSync(assets).filter(file => /^index-.*\.css$/.test(file))
    .sort((a, b) => fs.statSync(assets + '/' + b).mtimeMs - fs.statSync(assets + '/' + a).mtimeMs)[0];
  assert.ok(css, 'Build the web app before this test');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 820 } });
      page.setDefaultTimeout(10000);
      page.on('pageerror', error => console.error(error.message));
      page.on('dialog', async dialog => { console.log(dialog.message()); await dialog.dismiss(); });
      await page.setContent('<div id="root"></div>');
      await page.addStyleTag({ path: assets + '/' + css });
      await page.addScriptTag({ content: outputFiles[0].text });
      await page.getByText('West wing').waitFor();
      const body = await page.locator('body').innerText();
      for (const label of ['Suite 12', 'Tampa', '33601', 'ABC123', 'team@widgets.test', 'Qty 3', '$300.00', '-$30.00', '$70.00', '$200.00']) {
        assert.ok(body.includes(label), label + ' missing in ' + body);
      }
      assert.ok(body.indexOf('Tile') < body.indexOf('Counters'));
      assert.doesNotMatch(body, /\$0\.00|Billing Address/i);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const button = page.getByRole('button', { name: 'Download PDF' });
      const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
      assert.equal(download.suggestedFilename(), 'INV-77.pdf');
      assert.equal(fs.readFileSync(await download.path()).subarray(0, 5).toString(), '%PDF-');
      await page.evaluate(() => { window.nextRevision = 2; });
      await button.click();
      await page.waitForFunction(() => window.refreshed);
      await page.evaluate(() => window.showDoc({ showPaymentsTab: false }, {}));
      await page.getByText('Total Paid').waitFor({ state: 'hidden' });
      assert.doesNotMatch(await page.locator('body').innerText(), /\$0\.00|\$300\.00|Payment History/i);
      await page.evaluate(() => window.showDoc({ showPaymentsTab: false }, { 8: 0 }));
      await page.getByText('$0.00', { exact: true }).waitFor();
      await page.evaluate(() => window.duplicateGroup());
      await page.getByText('East wing').waitFor();
      await page.getByText('$100.00', { exact: true }).waitFor();
      await page.getByText('$200.00', { exact: true }).waitFor();
      await page.close();
    }
  } finally { await browser.close(); }
});
