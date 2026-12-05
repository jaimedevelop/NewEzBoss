const assert = require('node:assert/strict');
const { test } = require('node:test');
const { build } = require('esbuild');
const { chromium } = require('playwright');

test('pricing templates stay visible through auth rerenders and reopen, and reset on company change', async () => {
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import { authContext } from './src/contexts/authContextValue';
      import ClientPricingTemplates from './src/pages/inventory/labor/components/ClientPricingTemplates';

      const root = createRoot(document.getElementById('root'));
      window.templateRequests = [];
      window.renderModal = (revision, isOpen, membershipId = 'company-1') => {
        root.render(
          <authContext.Provider value={{ currentUser: { uid: 'user-1' }, membershipId, canPerform: () => true }}>
            <span data-revision={revision} />
            <ClientPricingTemplates isOpen={isOpen} onClose={() => {}} />
          </authContext.Provider>
        );
      };
    ` },
    jsx: 'automatic', bundle: true, write: false, format: 'iife',
    loader: { '.css': 'empty' },
    external: ['/ezboss-loading.png'],
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    plugins: [{
      name: 'template-service',
      setup(builder) {
        builder.onResolve({ filter: /\/labor\/laborPricingTemplates$/ }, () => ({
          path: 'templates', namespace: 'test',
        }));
        builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({
          contents: `
            export const getPricingTemplates = () => new Promise(resolve => window.templateRequests.push(resolve));
            export const createPricingTemplate = () => {};
            export const updatePricingTemplate = () => {};
            export const deletePricingTemplate = () => {};
          `,
        }));
      },
    }],
  });

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await page.setContent('<div id="root"></div>');
      await page.addScriptTag({ content: outputFiles[0].text });
      const render = async (revision, open, company) => {
        await page.evaluate(([rev, isOpen, membership]) => window.renderModal(rev, isOpen, membership),
          [revision, open, company]);
        await page.locator(`[data-revision="${revision}"]`).waitFor({ state: 'attached' });
      };
      const resolveRequest = (index, name) => page.evaluate(([requestIndex, templateName]) =>
        window.templateRequests[requestIndex]({
          success: true, data: [{ id: '1', name: templateName, profiles: [] }],
        }), [index, name]);
      const loading = page.getByText('Loading templates…');

      await render(1, true);
      await loading.waitFor();
      await page.waitForFunction(() => window.templateRequests.length === 1);
      await resolveRequest(0, 'Standard rates');
      await page.getByText('Standard rates').waitFor();

      await render(2, true);
      assert.equal(await page.evaluate(() => window.templateRequests.length), 1);
      assert.equal(await loading.count(), 0);
      assert.equal(await page.getByText('Standard rates').count(), 1);

      await render(3, false);
      await render(4, true);
      await page.waitForFunction(() => window.templateRequests.length === 2);
      assert.equal(await loading.count(), 0);
      assert.equal(await page.getByText('Standard rates').count(), 1);

      await render(5, true, 'company-2');
      await page.waitForFunction(() => window.templateRequests.length === 3);
      await loading.waitFor();
      await resolveRequest(2, 'New company rates');
      await page.getByText('New company rates').waitFor();
      await resolveRequest(1, 'Previous company rates');
      assert.equal(await page.getByText('Previous company rates').count(), 0);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
