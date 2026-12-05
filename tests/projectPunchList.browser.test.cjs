const assert = require('node:assert/strict');
const { test } = require('node:test');
const { build } = require('esbuild');
const { chromium } = require('playwright');

test('project punch-list checks immediately and rolls back only the failed item', async () => {
  const { outputFiles: [bundle] } = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import { ProjectPunchList } from './src/pages/projects/components/projectDashboard/ProjectInspections';
      createRoot(document.getElementById('root')).render(<ProjectPunchList projectId="test" canWrite />);
    ` },
    jsx: 'automatic', bundle: true, write: false, format: 'iife',
    plugins: [{
      name: 'deferred-api',
      setup(builder) {
        builder.onResolve({ filter: /\/clientsApi$/ }, () => ({ path: 'clients-api', namespace: 'test' }));
        builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: `
          const rows = [
            { id: 'one', text: 'Label panel', completed: false },
            { id: 'two', text: 'Install trim', completed: false },
          ];
          window.saves = {};
          export async function clientsApiRequest(path, options) {
            if (options.method !== 'PATCH') return rows;
            const id = path.split('/').at(-1);
            const { completed } = JSON.parse(options.body);
            return new Promise((resolve, reject) => {
              window.saves[id] = {
                resolve: () => resolve({ ...rows.find(row => row.id === id), completed }),
                reject: () => reject(new Error('Save failed')),
              };
            });
          }
        ` }));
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
      await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>');
      await page.addScriptTag({ content: bundle.text });
      const first = page.getByRole('checkbox', { name: 'Label panel' });
      const second = page.getByRole('checkbox', { name: 'Install trim' });
      const interact = checkbox => options.hasTouch ? checkbox.tap() : checkbox.click();
      await interact(first);
      assert.equal(await first.isChecked(), true);
      assert.equal(await first.isDisabled(), true);
      assert.equal(await second.isEnabled(), true);
      await interact(second);
      assert.equal(await second.isChecked(), true);
      await page.evaluate(() => {
        window.saves.two.resolve();
        window.saves.one.reject();
      });
      await page.getByRole('alert').getByText('Save failed').waitFor();
      assert.equal(await first.isChecked(), false);
      assert.equal(await first.isEnabled(), true);
      assert.equal(await second.isChecked(), true);
      assert.equal(await second.isEnabled(), true);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
