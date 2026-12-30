const assert = require('node:assert/strict');
const { test } = require('node:test');
const { build } = require('esbuild');
const { chromium } = require('playwright');
const postcss = require('postcss');
const tailwindcss = require('tailwindcss');

test('claims jobs, visits, and estimate picker use tables at desktop and phone widths', async () => {
  const { outputFiles: [bundle] } = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client';
      import { MemoryRouter } from 'react-router-dom';
      import { bugLocations, detectBugLocation } from './src/services/reports/locations';
      window.claimReport = { locations: bugLocations, context: detectBugLocation() };
      import Claims from './src/pages/claims/Claims';
      createRoot(document.getElementById('root')).render(<MemoryRouter><Claims /></MemoryRouter>);
    ` },
    jsx: 'automatic', bundle: true, write: false, format: 'iife',
    plugins: [{
      name: 'claims-fixture',
      setup(builder) {
        builder.onResolve({ filter: /\/(AuthContext|estimatesApi)$/ }, args => ({
          path: args.path.split('/').pop(), namespace: 'test',
        }));
        builder.onLoad({ filter: /^AuthContext$/, namespace: 'test' }, () => ({ contents: `
          export const useAuthContext = () => ({ canPerform: () => true, membershipId: 'test' });
        ` }));
        builder.onLoad({ filter: /^estimatesApi$/, namespace: 'test' }, () => ({ contents: `
          const job = { jobId: 12, documentId: 24, projectName: 'Main Street', customerName: 'Pat',
            siteAddress: '12 Main Street', estimateNumber: 'EST-24' };
          const createdAt = '2026-12-12T18:00:00Z';
          export const errorMessage = (_, fallback) => fallback;
          export async function estimatesApiRequest(path, options) {
            if (options?.body) {
              const edit = JSON.parse(options.body);
              if (edit.id !== 'visit' || edit.revision !== 1 || !edit.photos[0].startsWith('/9j/')) throw Error();
              return {...edit, createdAt, revision: 2};
            }
            if (path.startsWith('/claims/jobs?')) return { jobs: [{ ...job, claimCount: 1, lastClaimAt: createdAt }] };
            if (path.startsWith('/claims/estimates?')) return { jobs: [job] };
            if (path === '/claims/jobs/12') return { job, jobId: 12, archived: false, claims: [{
              id: 'visit', revision: 1, photos: [], name: 'Water leak', location: 'Kitchen', issueDescription: 'Loose fitting',
              notes: 'Replaced gasket', createdAt,
            }] };
            if (path === '/estimates/24/claims') return { jobId: 12, archived: false, claims: [] };
            throw new Error('Unexpected path: ' + path);
          }
        ` }));
      },
    }],
  });
  const { css } = await postcss([tailwindcss()]).process('@tailwind base; @tailwind utilities;', { from: undefined });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const viewport of [{ width: 1200, height: 800 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
      try {
        await page.route('http://localhost/claims', route => route.fulfill({
          contentType: 'text/html',
          body: '<meta name="viewport" content="width=device-width, initial-scale=1"><main id="root" class="px-4 pt-16 sm:px-6 lg:px-8 lg:pt-8"></main>',
        }));
        await page.goto('http://localhost/claims');
        await page.addStyleTag({ content: css });
        await page.addScriptTag({ content: bundle.text });
        const report = await page.evaluate(() => window.claimReport);
        assert.equal(report.context.page, '/claims');
        assert.equal(report.context.label, 'Claims');
        assert.ok(report.locations.includes('Claims'));
        assert.ok(report.locations.includes('Estimates → Details → Claims'));
        const jobs = page.getByRole('table', { name: 'Claim histories' });
        await jobs.waitFor();
        assert.deepEqual(await jobs.getByRole('columnheader').allTextContents(), ['Job', 'Details', 'Callbacks', 'Last logged']);
        await jobs.getByRole('button', { name: 'Main Street' }).click();

        const visits = page.getByRole('table', { name: 'Claim visits' });
        await visits.waitFor();
        assert.deepEqual(await visits.getByRole('columnheader').allTextContents(), ['Name', 'Location', 'Issue description', 'Notes', 'Logged']);
        assert.deepEqual((await visits.getByRole('cell').allTextContents()).slice(0, 3), ['Kitchen', 'Loose fitting', 'Replaced gasket']);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
        if (viewport.width < 500) {
          assert.equal(await visits.evaluate(table => table.parentElement.scrollWidth > table.parentElement.clientWidth), true);
        }

        await visits.getByText('Edit claim').click();
        await page.getByLabel('Notes (optional)').fill('Fixed');
        await page.locator('input[type=file]').setInputFiles({
          name: 'test.png', mimeType: 'image/png', buffer: await page.screenshot(),
        });
        await page.getByText('Remove', { exact: true }).waitFor();
        await page.getByText('Save claim').click();
        await visits.getByText('Fixed').waitFor();
        await visits.getByRole('button', { name: 'View photo 1' }).click();
        await page.getByText('Close', { exact: true }).click();
        await page.getByRole('button', { name: 'Back to claims' }).click();
        await page.getByRole('button', { name: 'New Claim' }).click();
        const picker = page.getByRole('table', { name: 'Estimates for a new claim' });
        await picker.waitFor();
        assert.deepEqual(await picker.getByRole('columnheader').allTextContents(), ['Job', 'Details']);
        await picker.getByRole('button', { name: 'Main Street' }).click();
        await page.getByRole('button', { name: 'Save claim' }).waitFor();
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
});
