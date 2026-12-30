const { test } = require('node:test');
const assert = require('node:assert/strict');
const { build } = require('esbuild');
let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')); } catch {}

test('People keeps the last section visible across refreshes and resets on search', {
  skip: !chromium && 'Provide Playwright via PLAYWRIGHT_MODULE',
}, async () => {
  const { outputFiles } = await build({
    stdin: { contents: `
      import { createRoot } from 'react-dom/client';
      import { useLetterNavigation } from './src/pages/people/hooks/useLetterNavigation';
      function People({ query, revision }) {
        const nav = useLetterNavigation({ A: ['Ana'], Z: ['Zara'] }, query);
        return <>
          <button onClick={() => nav.jumpToLetter('Z')}>Z</button>
          <div ref={nav.listRef} onScroll={nav.onScroll} data-list={revision}
               style={{height: 200, overflow: 'auto', padding: 24}}>
            {nav.letters.map(letter => <section key={letter} style={{height: 400}}
              ref={el => { nav.sectionRefs.current[letter] = el; }}>
              <div data-person-card>{letter}</div>
            </section>)}
          </div>
        </>;
      }
      const root = createRoot(document.getElementById('root'));
      window.renderPeople = (revision, query = '') => root.render(<People revision={revision} query={query} />);
      window.renderPeople(0);
    `, resolveDir: process.cwd(), loader: 'tsx' },
    define: { 'process.env.NODE_ENV': '"production"' }, bundle: true, write: false, jsx: 'automatic',
  });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await page.setContent('<div id="root"></div>');
      await page.addScriptTag({ content: outputFiles[0].text });
      const list = page.locator('[data-list]');
      await page.getByRole('button').click();
      await page.waitForFunction(() => document.querySelector('[data-list]').scrollTop === 400);
      const bottom = await list.evaluate(el => el.scrollTop = el.scrollHeight - el.clientHeight);
      await page.evaluate(() => window.renderPeople(1));
      await page.locator('[data-list="1"]').waitFor();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await list.evaluate(el => el.scrollTop), bottom);
      await page.evaluate(() => window.renderPeople(2, 'a'));
      await page.waitForFunction(() => document.querySelector('[data-list]').scrollTop === 0);
      await page.close();
    }
  } finally { await browser.close(); }
});
