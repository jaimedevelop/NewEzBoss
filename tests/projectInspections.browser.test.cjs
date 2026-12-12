const assert = require('node:assert/strict');
const { test } = require('node:test');
const { build } = require('esbuild');
const { chromium } = require('playwright');

test('Add Inspection opens the form and lets users select either inspection type', async () => {
  const { outputFiles: [bundle] } = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import ProjectInspections from './src/pages/projects/components/projectDashboard/ProjectInspections';
      createRoot(document.getElementById('root')).render(<ProjectInspections projectId="test" canWrite />);
    ` },
    jsx: 'automatic', bundle: true, write: false, format: 'iife',
    plugins: [{
      name: 'empty-inspections-api',
      setup(builder) {
        builder.onResolve({ filter: /\/clientsApi$/ }, () => ({ path: 'clients-api', namespace: 'test' }));
        builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({
          contents: 'export async function clientsApiRequest() { return []; }',
        }));
      },
    }],
  });

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const options of [
      { viewport: { width: 1200, height: 800 } },
      { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    ]) {
      const page = await browser.newPage(options);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('http://localhost/', route => route.fulfill({
        contentType: 'text/html',
        body: '<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>',
      }));
      await page.goto('http://localhost/');
      await page.addScriptTag({ content: bundle.text });

      const interact = button => options.hasTouch ? button.tap() : button.click();
      await interact(page.getByRole('button', { name: 'Add Inspection' }));
      assert.equal(await page.getByLabel('Inspector Name').isVisible(), true);
      const upcoming = page.getByRole('button', { name: 'Upcoming Inspection' });
      const previous = page.getByRole('button', { name: 'Previous Inspection' });
      assert.equal(await upcoming.getAttribute('aria-pressed'), 'true');
      await interact(previous);
      assert.equal(await previous.getAttribute('aria-pressed'), 'true');
      assert.equal(await upcoming.getAttribute('aria-pressed'), 'false');
      await interact(upcoming);
      assert.equal(await upcoming.getAttribute('aria-pressed'), 'true');
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
