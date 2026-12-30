const {test} = require('node:test');
const assert = require('node:assert/strict');
const {build} = require('esbuild');
const {readFileSync} = require('node:fs');
let chromium;
try { ({chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright')); } catch {}

test('Leads paging, detail and handoff permissions on desktop and phone', {
  skip: !chromium && 'Provide Playwright via PLAYWRIGHT_MODULE',
}, async () => {
  const {outputFiles} = await build({
    stdin: {contents: `
      import {createRoot} from 'react-dom/client';
      import {MemoryRouter} from 'react-router-dom';
      import Leads from './src/pages/leads/Leads';
      window.grants = ['read:leads','write:leads'];
      const root = createRoot(document.getElementById('root'));
      window.render = () => root.render(<MemoryRouter><Leads /></MemoryRouter>);
      window.render();`,resolveDir:process.cwd(),loader:'tsx'},
    bundle:true, write:false, format:'iife', jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"','import.meta.env.VITE_API_URL':'"/api"'},
    plugins:[{name:'fixtures',setup(b) {
      b.onResolve({filter:/\/(AuthContext|apiAuth|ClientSelectModal)$/},args=>({path:args.path,namespace:'fixture'}));
      b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
        export const useAuthContext=()=>({membershipId:'test',canPerform:key=>window.grants.includes(key)});
        export const getApiAccessToken=async()=>'fixture';
        export default function Picker(){return null}`}));
    }}],
  });
  const css = await require('postcss')([require('tailwindcss')({
    content:['./tests/leads.browser.test.cjs','./src/mainComponents/Layout.tsx','./src/pages/leads/Leads.tsx','./src/mainComponents/ui/VariableHeader.tsx'],
  })]).process(readFileSync('src/index.css','utf8'),{from:undefined});
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    for (const width of [390,1280]) {
      const page = await browser.newPage({viewport:{width,height:880}});
      page.setDefaultTimeout(5000);
      const id = '11111111-1111-4111-8111-111111111111';
      const lead = {id,leadDate:'2026-12-22',version:1,status:'pending',customerName:'Demo',source:'Google'};
      await page.route('https://example.test/**', async route=>{
        const url = new URL(route.request().url());
        if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:'<aside class="fixed inset-y-0 left-0 z-50 w-64 hidden lg:block"></aside><main class="lg:ml-64 p-4 sm:p-6 lg:p-8 pt-16 lg:pt-8"><div id="root"></div></main>'});
        if (url.pathname === '/api/leads/'+id) return route.fulfill({json:{...lead,leadName:'Second',notes:'Private notes'}});
        assert.equal(url.pathname,'/api/leads');
        const name = url.searchParams.has('search') ? 'Match' : url.searchParams.get('page')==='2' ? 'Second':'First';
        await route.fulfill({json:{items:[{...lead,leadName:name}],total:26,catalog:{source:['Google'],relationship:[]}}});
      });
      await page.goto('https://example.test/');
      await page.addStyleTag({content:css.css});
      await page.addScriptTag({content:outputFiles[0].text});
      const button = name => page.getByRole('button',{name,exact:true});
      await button('First').waitFor();
      assert.equal(await button('Send to Estimates').count(),0);
      assert.equal(await button('Delete').count(),0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      await button('New Lead').click();
      const backdrop = page.getByRole('dialog').locator('..');
      assert.deepEqual(await backdrop.boundingBox(), {x:0,y:0,width,height:880});
      assert.ok(await backdrop.evaluate(el =>
        [[1,1],[1,innerHeight-2],[innerWidth-2,1],[innerWidth-2,innerHeight-2]]
          .every(([x,y]) => el.contains(document.elementFromPoint(x,y)))));
      page.once('dialog', dialog => dialog.accept());
      await button('Close').click();
      await button('Next').click();
      await button('Second').click();
      await page.getByRole('dialog').waitFor();
      assert.equal(await page.locator('textarea').last().inputValue(),'Private notes');
      await button('Close').click();
      await page.getByLabel('Search leads').fill('demo');
      await button('Match').waitFor();
      await page.evaluate(()=>{window.grants.push('write:estimates','read:estimates');window.render();});
      await button('Send to Estimates').waitFor();
      await page.close();
    }
  } finally { await browser.close(); }
});
