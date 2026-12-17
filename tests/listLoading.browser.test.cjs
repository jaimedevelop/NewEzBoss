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
      import Purchasing from './src/pages/purchasing/Purchasing';
      import Projects from './src/pages/projects/ProjectsList';
      window.calls = [];
      window.fetch = async url => {
        window.calls.push(new URL(url).pathname);
        return Response.json(url.includes('/projects/list')
          ? { items: [], summary: {}, hasMore: false }
          : { purchaseOrders: [{ id: '1', poNumber: 'PO-101', vendor: 'Example', status: 'draft',
              createdAt: '2026-01-01', total: 10 }], pagination: { total: 1 } });
      };
      createRoot(document.getElementById('root')).render(<MemoryRouter>
        <Projects /><Purchasing />
      </MemoryRouter>);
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

test('one initial read per list and local purchasing search', async () => {
  const { outputFiles: [script] } = await fixture();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 950 } });
      page.setDefaultTimeout(4000);
      page.on('pageerror', error => console.error(error.message));
      await page.route('https://app.test/**', route => route.fulfill({ body: '<div id="root"></div>', contentType: 'text/html' }));
      await page.goto('https://app.test/');
      await page.addScriptTag({ content: script.text });
      await page.getByText('No projects found').first().waitFor();
      const row = page.getByText('PO-101').first();
      await row.waitFor();
      const search = page.getByPlaceholder('P.O. number, estimate, supplier...');
      await search.fill('missing');
      await row.waitFor({ state: 'hidden' });
      await search.fill('example');
      await row.waitFor();
      assert.deepEqual(await page.evaluate(() => window.calls.sort()), ['/projects/list', '/purchase-orders']);
      await page.close();
    }
  } finally { await browser.close(); }
});
