const {test}=require('node:test');
const assert=require('node:assert/strict');
const {build}=require('esbuild');
const {readFile}=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

test('Settings navigation and authenticator setup on desktop and mobile',async()=>{
 const css=await require('postcss')([require('tailwindcss')]).process(await readFile('src/index.css','utf8'),{from:'src/index.css'});
 const {outputFiles}=await build({stdin:{contents:`
   import {createRoot} from 'react-dom/client';
   import AccountSecurity from './src/pages/auth/AccountSecurity';
   import Navigation from './src/pages/settings/components/SettingsNavigation';
   createRoot(document.getElementById('root')).render(<>
     <Navigation activeTab="security" onTabChange={()=>{}}/>
     <div className="settings-content min-w-0"><AccountSecurity/></div>
   </>);
 `,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',
 plugins:[{name:'owner',setup(b){
   b.onResolve({filter:/contexts\/AuthContext$/},()=>({path:'owner',namespace:'mock'}));
   b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const useAuthContext=()=>({accountKind:"owner"})'}));
 }}],define:{'import.meta.env':JSON.stringify({VITE_AUTH_PROVIDER:'better-auth'})}});
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  for(const width of [320,1280,375,1024]){
   const page=await browser.newPage({viewport:{width,height:800}});
   page.setDefaultTimeout(5000);
   let attempts=0, social;
   await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname;
    const json=(value,status=200)=>route.fulfill({status,json:value});
    if(path.endsWith('/merge/status'))return json({hasPassword:width===1280,canAddPassword:width===320,googleConnected:width!==1280,email:"owner@example.com"});
    if(path.endsWith('/sign-in/social')){
      social=route.request().postDataJSON();
      return json({redirect:false});
    }
    if(path.endsWith('/merge/start'))return json({factor:'email',id:'fixture'});
    if(path.endsWith('/merge/confirm'))return json({ok:true});
    if(path.endsWith('/get-session'))return json({user:{id:'admin'},session:{id:'sid'}});
    if(path.endsWith('/list-sessions'))return json({},503);
    if(path.endsWith('/list-user-passkeys'))return json([]);
    if(path.endsWith('/two-factor/enable')){
      attempts++;
      if(route.request().postDataJSON().password!=='fixture password')return json({code:'INVALID_PASSWORD'},400);
      return json({totpURI:'otpauth://totp/EzBoss?secret=AAAA',backupCodes:['fixture-recovery']});
    }
    if(path.endsWith('/verify-totp'))return json({ok:true});
    return route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><div id="root" class="settings-view grid grid-cols-1 lg:grid-cols-[16rem_minmax(0,1fr)] gap-5"></div>'});
   });
   await page.goto('https://fixture.test/');
   await page.addStyleTag({content:css.css});
   await page.addScriptTag({content:outputFiles[0].text});
   const button=name=>page.getByRole('button',{name,exact:true});
   await button('Security').waitFor();
   const icons=await page.locator('nav svg').evaluateAll(nodes=>nodes.map(node=>{
     const {x,width,height}=node.getBoundingClientRect();
     return [x,width,height];
   }));
   assert.equal(icons.length,8);
   assert.equal(new Set(icons.map(String)).size,1);
   assert.deepEqual(icons[0].slice(1),[20,20]);
   await page.getByText(/any authenticator app/).waitFor();
   if(width===375||width===1024){
     await Promise.all([page.waitForResponse('**/sign-in/social'),button('Confirm with Google').click()]);
     assert.equal(social.provider,'google');
     assert.equal(social.loginHint,'owner@example.com');
     assert.equal(new URL(social.callbackURL).searchParams.get('returnTo'),'/settings?tab=security');
     assert.equal(attempts,0);
     await page.close();
     continue;
   }
   if(width===320){
     await button('Send email code').click();
     await page.getByLabel('New EzBoss password').fill('fixture password');
     await page.getByLabel('Email code').fill('012345');
     await button('Create EzBoss password').click();
   }
   const start=button('Set up authenticator');
   await start.waitFor();
   const color=()=>start.evaluate(el=>getComputedStyle(el).backgroundColor);
   assert.equal(await color(),'rgb(234, 88, 12)');
   await start.hover();
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('.btn-primary')).backgroundColor==='rgb(194, 65, 12)');
   await start.click();
   assert.equal(attempts,0);
   assert.ok(await page.getByLabel('Current password').evaluate(el=>el.matches(':invalid')));
   await page.getByLabel('Current password').fill('incorrect');
   await start.click();
   await page.getByText(/Incorrect EzBoss password/).waitFor();
   await page.getByLabel('Current password').fill('fixture password');
   await start.click();
   await page.waitForFunction(()=>document.querySelector('img')?.naturalWidth===240);
   assert.equal(await page.getByText('fixture-recovery').count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.getByLabel('Authenticator code').fill('012345');
   await button('Verify authenticator').click();
   await page.getByText('fixture-recovery').waitFor();
   assert.equal(await page.locator('img').count(),0);
   await page.close();
  }
 }finally{await browser.close();}
});
