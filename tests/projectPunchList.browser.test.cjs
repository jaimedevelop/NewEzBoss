const assert = require('node:assert/strict');
const { test } = require('node:test');
const { build } = require('esbuild');
const { chromium } = require('playwright');
const postcss = require('postcss');
const tailwindcss = require('tailwindcss');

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
            { id: 'two', name: 'Install trim', location: 'Lobby', text: 'Cover the exposed edge', completed: false },
            { id: 'note', text: 'Trim arrived', createdAt: '2026-12-12T18:00:00Z', punchItemNumbers: [2] },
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
  const { css } = await postcss([tailwindcss()]).process('@tailwind base; @tailwind utilities;', { from: undefined });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const options of [
      { viewport: { width: 1200, height: 800 } },
      { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    ]) {
      const page = await browser.newPage(options);
      await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div>');
      await page.addStyleTag({ content: css });
      await page.addScriptTag({ content: bundle.text });
      const table = page.getByRole('table', { name: 'Punch-list entries' });
      await table.waitFor();
      assert.deepEqual(await table.getByRole('columnheader').allTextContents(), ['Name', 'Location', 'Reason']);
      assert.deepEqual(await table.getByRole('row').filter({ hasText: 'Install trim' }).getByRole('cell').allTextContents(),
        ['Install trim', 'Lobby', 'Cover the exposed edge']);
      const note = table.getByRole('row').filter({ hasText: 'Trim arrived' });
      assert.equal(await note.evaluate(row => getComputedStyle(row).backgroundColor), 'rgb(255, 247, 237)');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), options.viewport.width);
      assert.equal(await note.getByRole('cell').getAttribute('colspan'), '3');
      assert.match(await note.innerText(), /Punch-list items: 002/);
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
