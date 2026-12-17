const test = require('node:test');
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

test('profile actions support hover, keyboard and touch', async () => {
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import {createRoot} from 'react-dom/client';
      import ProfileSquare from './src/mainComponents/ui/ProfileSquare';

      createRoot(document.querySelector('main')).render(
        <ProfileSquare onSignOut={() => window.result='logout'} />);
    ` },
    bundle: true, write: false, jsx: 'automatic',
    plugins: [{ name: 'fixtures', setup(b) {
      b.onResolve({filter:/authClient$|authMode$|browserStorage$|AuthContext$|BugReport$|^react-router-dom$/}, args => ({path:args.path, namespace:'mock'}));
      b.onLoad({filter:/.*/,namespace:'mock'}, () => ({contents:`
        export const betterAuthEnabled=true;
        export const clearAccountBrowserData=()=>{};
        export const setCookieSignOutBarrier=()=>{};
        export const authRequest=async (_,body)=>{
          if(body.action==='list')return ['One','Two'].map(id=>({id,email:id+'@example.com'}));
          window.result=body.id || body.action;
          return new Promise(()=>{});
        };
        export const BugReportButton = () => null;
        export const useNavigate = () => path => window.result=path;
        export const useAuthContext = () => ({canAccessPage:()=>true,
          currentUser:{displayName:'Alex'}});
      `}));
    }}],
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  try {
    for (const mode of ['mouse','keyboard','touch']) {
      const page = await browser.newPage({hasTouch:mode==='touch'});
      page.setDefaultTimeout(2500);
      await page.setContent('<style>.invisible{visibility:hidden}.absolute{position:absolute}.relative{position:relative}.inset-0{inset:0}.top-full{top:100%}.opacity-0{opacity:0}button{height:60px}</style><main></main>');
      await page.addScriptTag({content:outputFiles[0].text});
      const profile = page.getByText('Alex');
      await profile.waitFor();
      if (mode==='mouse') await profile.hover();
      if (mode==='touch') await profile.tap();
      if (mode==='keyboard') { await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); }
      const toggle = page.getByText('Switch Account');
      await toggle.waitFor();
      if (mode==='touch') await toggle.tap();
      else await toggle.click();
      await page.getByText('Two').waitFor();
      if (mode==='keyboard') {
        await page.keyboard.press('Escape');
        await page.getByText('Two').waitFor({state:'hidden'});
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Enter');
      } else if (mode==='touch') await page.getByText('Sign out of all accounts').tap();
      else await page.getByText('Two').click();
      assert.equal(await page.evaluate(()=>window.result), {mouse:'Two',keyboard:'/settings',touch:'logout'}[mode]);
      await page.close();
    }
  } finally { await browser.close(); }
});
