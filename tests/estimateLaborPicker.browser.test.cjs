const assert = require('node:assert/strict');
const { test } = require('node:test');
const { build } = require('esbuild');
let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')); } catch {}

test('labor picker changes profile and scope on desktop and mobile', { skip: !chromium }, async () => {
  const { outputFiles } = await build({
    bundle: true, write: false, jsx: 'automatic', define: { 'import.meta.env': '{}' },
    stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
      import { useState } from 'react';
      import { LaborScopeInput } from './src/pages/estimates/components/estimateDashboard/estimateTab/LaborScopeInput';
      import { createRoot } from 'react-dom/client';
      import { InventoryPickerModal } from './src/pages/estimates/components/estimateDashboard/estimateTab/InventoryPickerModal';
      function Editor() {
        const [line, setLine] = useState();
        return line ? <>
          <LaborScopeInput quote={line.laborQuote} onChange={(laborQuote, total) => setLine({laborQuote, total})} />
          <output>{line.total}</output>
        </> : <InventoryPickerModal isOpen allowedTypes={['labor']}
          onClose={() => {}} onAddItems={items => setLine(items[0])} />;
      }
      createRoot(document.body).render(<Editor />);
    ` },
    plugins: [{ name: 'inventory-fixture', setup(builder) {
      builder.onResolve({ filter: /\/(AuthContext|inventory\/labor|categories\/trades)$/ }, args =>
        args.importer.endsWith('InventoryPickerModal.tsx') ? { path: args.path, namespace: 'fixture' } : undefined);
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `
        export const useAuthContext = () => ({ currentUser: { uid: '1' } });
        export const getProductTrades = async () => ({success:true,data:[]});
        export const getLaborItems = async () => ({success:true,data:[{
          id:'9', name:'DEM-INT-FLR-TIL', estimatedHours:3, pricingProfiles:[
            {id:'1',name:'Fixed',strategy:'flat',baseRate:50},
            {id:'2',name:'Area',strategy:'tiered',unit:'sqft',isDefault:true,baseRate:360,includedUnits:100,overageRate:3.6}
          ]}]});
      ` }));
    } }],
  });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const width of [1280, 375]) {
      const page = await browser.newPage({viewport:{width,height:800},hasTouch:width < 500});
      page.setDefaultTimeout(4000);
      await page.setContent('<body></body>');
      await page.addScriptTag({content:outputFiles[0].text});
      await page.getByText('Labor',{exact:true}).first().click();
      const select = page.getByLabel(/Client pricing for/);
      const qty = page.getByRole('spinbutton');
      assert.equal(await select.inputValue(), '2');
      assert.equal(await qty.inputValue(), '100');
      await qty.fill('150');
      await page.getByText('Total $540.00',{exact:true}).waitFor();
      await select.selectOption('1');
      assert.equal(await qty.inputValue(), '1');
      await page.getByText('Total $50.00',{exact:true}).waitFor();
      await select.selectOption('2');
      assert.equal(await qty.inputValue(), '150');
      await page.getByRole('button',{name:'Add',exact:true}).click();
      await page.getByRole('button',{name:'Done (1)'}).click();
      const scope = page.getByLabel('Quantity in sq ft');
      assert.equal(await scope.inputValue(), '150');
      assert.equal(await page.locator('output').textContent(), '540');
      await scope.fill('80');
      assert.equal(await page.locator('output').textContent(), '360');
      await scope.fill('200.5');
      assert.equal(await page.locator('output').textContent(), '721.8');
      await page.close();
    }
  } finally { await browser.close(); }
});
