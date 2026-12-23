const {test}=require('node:test');
const assert=require('node:assert/strict');
const {build}=require('esbuild');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

test('Reports offers passkey and authenticator, retries only after a valid code',async()=>{
 const {outputFiles}=await build({stdin:{contents:`
   import {createRoot} from 'react-dom/client';
   import {AdminStepUpDialog} from './src/components/security/AdminStepUpDialog';
   import {adminFetch} from './src/services/security/adminStepUp';
   import {useEffect} from 'react';
   function Load(){
     useEffect(()=>{adminFetch('/reports',{}).then(()=>document.title='verified').catch(e=>document.title=e.message)},[]);
     return null;
   }
   createRoot(document.body).render(<><AdminStepUpDialog/><Load/></>);
 `,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',
 define:{'import.meta.env':JSON.stringify({VITE_AUTH_PROVIDER:'better-auth'})}});
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  for(const width of [320,1280]){
   const page=await browser.newPage({viewport:{width,height:700}});
   page.setDefaultTimeout(4000);
   let calls=0;
   await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/reports')return ++calls===1?route.fulfill({status:403,json:{code:'ADMIN_STEP_UP_REQUIRED'}}):route.fulfill({json:[]});
    if(path.endsWith('/get-session'))return route.fulfill({json:{user:{id:'admin'},session:{id:'sid'}}});
    if(path.endsWith('/admin/totp')){
     const {sessionId,code}=route.request().postDataJSON();
     return route.fulfill({status:sessionId==='sid' && code==='012345'?200:403,json:{}});
    }
    return route.fulfill({contentType:'text/html',body:'<body></body>'});
   });
   await page.goto('https://fixture.test/');
   await page.addScriptTag({content:outputFiles[0].text});
   await page.getByText('Use passkey').waitFor();
   const input=page.getByLabel(/authenticator app code/);
   await input.fill('123456');
   await page.getByText('Verify code').click();
   await page.getByRole('alert').waitFor();
   assert.equal(calls,1);
   assert.equal(await input.inputValue(),'');
   await input.fill('012345');
   await input.press('Enter');
   await page.waitForFunction(()=>document.title==='verified');
   assert.equal(calls,2);
   await page.close();
  }
 }finally{await browser.close();}
});
