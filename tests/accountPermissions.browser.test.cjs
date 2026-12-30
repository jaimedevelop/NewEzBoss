const { test } = require('node:test');
const assert = require('node:assert/strict');
const { build } = require('esbuild');
let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')); } catch {}

test('Edit user inherits, resets and saves individual permissions', {
  skip: !chromium && 'Provide Playwright via PLAYWRIGHT_MODULE',
}, async () => {
  const { outputFiles } = await build({
    stdin: { contents: `
      import { createRoot } from 'react-dom/client';
      import EditUserModal from './src/pages/accessControl/views/EditUserModal';
      createRoot(document.getElementById('root')).render(<EditUserModal
        user={{ roleId: 1, email: 'test@example.com', permissionOverrides: {pages:{reports:true}} }}
        roles={[{id:1,name:'Staff',pageKeys:['sales'],featureKeys:['bank']},
          {id:2,name:'Viewer',pageKeys:['reports'],featureKeys:[]},
          {id:3,name:'Admin',isSuperuser:true,pageKeys:'*',featureKeys:'*'}]}
        pages={[{key:'sales',label:'Sales'},{key:'reports',label:'Reports'}]}
        features={[{pageKey:'sales',key:'bank',label:'Bank'}]}
        onClose={()=>{}} onSave={async (...args)=>window.saved=args} />);
    `, resolveDir: process.cwd(), loader: 'tsx' },
    define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.css': 'empty' }, bundle: true, write: false, jsx: 'automatic',
  });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      page.setDefaultTimeout(3000);
      await page.setContent('<div id="root"></div>');
      await page.addScriptTag({ content: outputFiles[0].text });
      const reports = page.getByLabel('Reports');
      const bank = page.getByLabel('Bank');
      assert.ok(await reports.isChecked());
      await page.getByText('Reset to role').click();
      assert.ok(!await reports.isChecked());
      assert.ok(await bank.isChecked());
      await page.selectOption('select', '2');
      assert.ok(await bank.isDisabled());
      assert.ok(await reports.isChecked());
      await page.selectOption('select', '3');
      assert.ok(await bank.isChecked() && await bank.isDisabled());
      await page.selectOption('select', '1');
      await reports.check();
      await bank.uncheck();
      await page.getByText('Save changes').click();
      assert.deepEqual(await page.evaluate(() => window.saved), [1, {pages:{reports:true},features:{bank:false}}]);
      await page.close();
    }
  } finally { await browser.close(); }
});
