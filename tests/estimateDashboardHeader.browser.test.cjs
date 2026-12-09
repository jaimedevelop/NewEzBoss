const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { build } = require('esbuild');
const postcss = require('postcss');
const tailwind = require('tailwindcss');

let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')); } catch { /* Optional browser runtime. */ }

test('estimate dashboard keeps action targets stable and preserves callbacks on desktop and touch', {
  skip: !chromium && 'Provide Playwright via PLAYWRIGHT_MODULE',
}, async () => {
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import { MemoryRouter } from 'react-router-dom';
      import DashboardHeader from './src/pages/estimates/components/estimateDashboard/DashboardHeader';
      window.actions = [];
      window.confirm = () => true;
      const record = name => () => window.actions.push(name);
      createRoot(document.getElementById('root')).render(
        <MemoryRouter>
          <DashboardHeader estimate={{ estimateNumber: 'EST-2026-499', customerName: 'LINK Industrial Management, LLC', total: 3235, viewCount: 2 }}
            onBack={record('Back')} onOpenPdf={record('Print')} onDownloadPdf={record('Download PDF')}
            onTaxRateUpdate={record('Edit Tax Rate')} onDuplicate={record('Duplicate')}
            onCreateInvoice={record('Create Invoice')} onDelete={record('Delete')} />
        </MemoryRouter>
      );
    ` },
    jsx: 'automatic', bundle: true, write: false, format: 'iife', outfile: 'header.js', external: ['/ezboss-loading.png'],
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    plugins: [{
      name: 'auth-context',
      setup(builder) {
        builder.onResolve({ filter: /\/contexts\/AuthContext$/ }, () => ({ path: 'auth', namespace: 'test' }));
        builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({
          contents: 'export const useAuthContext = () => ({ canPerform: () => true, accountKind: "owner" });',
        }));
      },
    }],
  });
  const css = await postcss([tailwind()]).process(readFileSync('src/index.css', 'utf8'), { from: 'src/index.css' });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const run = async options => {
    const page = await browser.newPage(options);
    await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>');
    await page.addStyleTag({ content: css.css });
    await page.addStyleTag({ content: outputFiles.find(file => file.path.endsWith('.css')).text });
    await page.addScriptTag({ content: outputFiles.find(file => file.path.endsWith('.js')).text });
    await page.locator('.estimate-action-strip[data-ready]').waitFor();
    return page;
  };
  const estimateActions = page => page.getByRole('group', { name: 'Estimate actions' });
  const openLabels = page => estimateActions(page).getByRole('button').evaluateAll(buttons =>
    buttons.filter(button => getComputedStyle(button).getPropertyValue('--show-label').trim() === '1')
      .map(button => button.getAttribute('aria-label')));
  const buttonIcon = button => button.locator('svg');
  const moveTo = async (page, button) => {
    const bounds = await buttonIcon(button).boundingBox();
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    return bounds;
  };
  try {
    const desktop = await run({ viewport: { width: 736, height: 500 } });
    const group = estimateActions(desktop);
    assert.deepEqual(await group.getByRole('button').evaluateAll(buttons => buttons.map(button => button.ariaLabel)),
      ['Print', 'Download PDF', 'Edit Tax Rate', 'Duplicate', 'Create Invoice', 'Delete']);
    assert.deepEqual(await openLabels(desktop), ['Create Invoice', 'Delete']);
    const title = await desktop.getByRole('heading', { name: 'EST-2026-499' }).boundingBox();
    const positions = await group.getByRole('button').evaluateAll(buttons => buttons.map(button => {
      const { left, right, top, height } = button.getBoundingClientRect();
      return { left, right, center: top + height / 2 };
    }));
    for (const [index, position] of positions.entries()) {
      assert.equal(position.center, title.y + title.height / 2);
      assert.ok(position.left > title.x + title.width);
      if (index) assert.equal(position.left - positions[index - 1].right, 6);
    }

    const print = group.getByRole('button', { name: 'Print' });
    const fill = await print.evaluate(button => getComputedStyle(button).backgroundColor);
    await moveTo(desktop, print);
    assert.notEqual(await print.evaluate(button => getComputedStyle(button).backgroundColor), fill);
    assert.deepEqual(await openLabels(desktop), ['Create Invoice', 'Delete']);
    await desktop.mouse.move(2, 2);
    await desktop.waitForTimeout(160);
    assert.deepEqual(await openLabels(desktop), ['Create Invoice', 'Delete']);

    const deleteAction = group.getByRole('button', { name: 'Delete' });
    await moveTo(desktop, deleteAction);
    await desktop.waitForFunction(() => document.querySelector('.estimate-action-strip').hasAttribute('data-ripple-layout'));
    await desktop.waitForTimeout(330);
    const invoice = group.getByRole('button', { name: 'Create Invoice' });
    await desktop.mouse.move(2, 2);
    const firstVisible = await invoice.evaluate(button => new Promise(resolve => {
      const label = button.querySelector('.estimate-action-label');
      function sample() {
        if (Number(getComputedStyle(label).opacity) > 0) {
          const { left, right } = button.getBoundingClientRect();
          resolve({ left, right, labelRight: label.getBoundingClientRect().right });
        } else {
          requestAnimationFrame(sample);
        }
      }
      sample();
    }));
    assert.ok(Math.abs(firstVisible.left - positions[4].left) < 0.5);
    assert.ok(firstVisible.labelRight <= firstVisible.right + 0.5);
    await moveTo(desktop, deleteAction);
    await desktop.waitForFunction(() => document.querySelector('.estimate-action-strip').hasAttribute('data-ripple-layout'));
    await desktop.waitForTimeout(330);
    const edit = group.getByRole('button', { name: 'Edit Tax Rate' });
    const editPosition = await moveTo(desktop, edit);
    assert.deepEqual(await openLabels(desktop), ['Delete']);
    await desktop.locator('button[aria-label="Edit Tax Rate"][data-active]').waitFor();
    await desktop.waitForTimeout(330);
    assert.deepEqual(await openLabels(desktop), ['Edit Tax Rate']);
    const moved = await buttonIcon(edit).boundingBox();
    assert.ok(Math.abs(moved.x - editPosition.x) < 0.2);
    assert.deepEqual(await desktop.getByRole('heading', { name: 'EST-2026-499' }).boundingBox(), title);
    await desktop.close();

    const mobile = await run({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 600 } });
    const mobileTitle = await mobile.getByRole('heading', { name: 'EST-2026-499' }).boundingBox();
    const download = estimateActions(mobile).getByRole('button', { name: 'Download PDF' });
    assert.ok((await download.boundingBox()).y > mobileTitle.y + mobileTitle.height);
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 320);
    await download.tap();
    assert.deepEqual(await openLabels(mobile), ['Download PDF']);
    assert.deepEqual(await mobile.evaluate(() => window.actions), []);
    await download.tap();
    assert.deepEqual(await mobile.evaluate(() => window.actions), ['Download PDF']);
    await mobile.close();
  } finally {
    await browser.close();
  }
});
