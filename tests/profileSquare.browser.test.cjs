const test = require('node:test');
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

test('profile actions support hover, keyboard and touch', async () => {
  const {css} = await require('postcss')([require('tailwindcss')({
    content: ['./src/mainComponents/ui/ProfileSquare.tsx'],
    corePlugins: ['display', 'gridTemplateRows', 'minHeight', 'transitionProperty', 'transitionDuration', 'transitionDelay'],
  })]).process('@tailwind utilities;', {from: undefined});
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
      import {createRoot} from 'react-dom/client';
      import ProfileSquare from './src/mainComponents/ui/ProfileSquare';

      createRoot(document.querySelector('main')).render(
        <ProfileSquare onSignOut={() => window.result='logout'}><button>Company</button></ProfileSquare>);
    ` },
    bundle: true, write: false, jsx: 'automatic',
    plugins: [{ name: 'fixtures', setup(b) {
      b.onResolve({filter:/authClient$|authMode$|browserStorage$|AuthContext$|BugReport$|^react-router-dom$/}, args => ({path:args.path, namespace:'mock'}));
      b.onLoad({filter:/.*/,namespace:'mock'}, () => ({contents:`
        export const betterAuthEnabled=true;
        export const clearAccountBrowserData=()=>{};
        export const setCookieSignOutBarrier=()=>{};
        export const authRequest=async (_,body)=>{
          if(body.action==='list') window.listCalls=(window.listCalls||0)+1;
          if(body.action==='list')return ['One','Two'].map(id=>({id,email:id==='Two'?'Two.very.long.account.address@example.com':'One@x.io'}));
          window.result=body.action==='remove' ? 'remove:'+ (body.id || 'active') : body.id || body.action;
          return new Promise(()=>{});
        };
        export const BugReportButton = () => null;
        export const useNavigate = () => path => window.result=path;
        export const useAuthContext = () => ({canAccessPage:()=>true,
          currentUser:{displayName:'Alex'}, userProfile:{profilePictureUrl:'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='}});
      `}));
    }}],
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  try {
    for (const mode of ['mouse','keyboard','touch','remove','single','hover']) {
      const page = await browser.newPage({hasTouch:mode==='touch'});
      page.setDefaultTimeout(2500);
      await page.setContent('<style>[title]{display:block;overflow:hidden;width:130px}[title]>span{display:block;white-space:nowrap;width:max-content}.invisible{visibility:hidden}.absolute{position:absolute}.relative{position:relative}.inset-0{inset:0}.top-full{top:100%}.opacity-0{opacity:0}button{height:60px}</style><main></main>');
      await page.addStyleTag({content:css});
      await page.addScriptTag({content:outputFiles[0].text});
      const profile = page.getByText('Alex');
      await profile.waitFor();
      const company = page.getByText('Company');
      await company.waitFor();
      const row = company.locator('../..');
      await page.waitForFunction(() => window.listCalls === 1);
      const expanded = (await row.boundingBox()).height;
      assert.ok(expanded > 0);
      if (!['keyboard','touch'].includes(mode)) await profile.hover();
      if (mode==='touch') await profile.tap();
      if (mode==='keyboard') { await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); }
      const toggle = page.getByText('Switch Account');
      await toggle.waitFor();
      await company.waitFor({state:'hidden'});
      await page.waitForFunction(el => el.offsetHeight === 0, await row.elementHandle());
      if (mode==='mouse') {
        await page.mouse.move(0, 500);
        await company.waitFor();
        await page.waitForFunction(([el,height]) => el.offsetHeight === height, [await row.elementHandle(),expanded]);
        await profile.hover();
        await toggle.waitFor();
      }
      if (mode==='touch') await toggle.tap();
      else await toggle.click();
      await page.getByText('Two').waitFor();
      if (mode==='touch') {
        await toggle.tap();
        await toggle.tap();
        await page.getByText('Two').waitFor();
      }
      assert.equal(await page.evaluate(() => window.listCalls), 1);
      await page.waitForFunction(()=>document.querySelector('[title^="Two"] span')?.getAnimations().length===1);
      assert.equal(await page.locator('[title^="One"] span').evaluate(el=>el.getAnimations().length),0);
      assert.equal(await page.locator('[aria-current=true] img').count(),1);
      const motion = await page.locator('[title^="Two"] span').evaluate(el=>{
        const anim=el.getAnimations()[0];
        anim.pause();
        const duration=anim.effect.getTiming().duration;
        return [0,1,2].map(n=>{
          anim.currentTime=n*duration;
          return Math.round(el.getBoundingClientRect().right-el.parentElement.getBoundingClientRect().right);
        });
      });
      assert.ok(motion[0]>0 && motion[1]===0 && motion[2]===motion[0]);
      if (mode==='keyboard') {
        await page.keyboard.press('Escape');
        await page.getByText('Two').waitFor({state:'hidden'});
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Enter');
      } else if (mode==='touch' || mode==='single') {
        for (const accept of [false, true]) {
          let message;
          page.once('dialog', dialog => {
            message = dialog.message();
            return accept ? dialog.accept() : dialog.dismiss();
          });
          if (mode==='touch') {
            await page.getByLabel('More account actions').tap();
            await page.getByText('Sign out of all accounts').tap();
          } else {
            await page.getByText('Sign Out',{exact:true}).click();
          }
          assert.match(message, mode==='touch' ? /all accounts/ : /this account/);
          if (!accept) assert.equal(await page.evaluate(()=>window.result), undefined);
        }
      } else if (mode==='hover') {
        await page.getByLabel('More account actions').hover();
        page.once('dialog', dialog => dialog.accept());
        await page.getByText('Remove Account',{exact:true}).click();
      } else if (mode==='remove') {
        page.once('dialog', dialog => dialog.accept());
        await page.getByLabel(/^Remove Two/).click();
      }
      else await page.getByText('Two').click();
      assert.equal(await page.evaluate(()=>window.result), {mouse:'Two',keyboard:'/settings',touch:'logout',single:'remove:active',hover:'remove:active',remove:'remove:Two'}[mode]);
      await page.close();
    }
  } finally { await browser.close(); }
});
