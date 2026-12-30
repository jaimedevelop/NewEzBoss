const {test}=require('node:test');
const assert=require('node:assert/strict');
const {build}=require('esbuild');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

test('device registration, provider choice and recent sign-in on desktop and mobile',async()=>{
  const {outputFiles}=await build({stdin:{contents:`
    import {createRoot} from 'react-dom/client';
    import Security from './src/pages/auth/AccountSecurity';
    createRoot(document.getElementById('root')).render(<Security/>);
  `,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',
    define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'}});
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    for(const width of [1280,390]){
      const page=await browser.newPage({viewport:{width,height:850}});
      page.setDefaultTimeout(5000);
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('WebAuthn.enable');
      await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',
        hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
      const attachments=[];
      let registered=false;
      await page.route('https://example.test/**',route=>{
        const url=new URL(route.request().url());
        if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<div id="root"></div>'});
        if(url.pathname.endsWith('/generate-register-options')){
          const attachment=url.searchParams.get('authenticatorAttachment');
          attachments.push(attachment);
          if(registered)return route.fulfill({status:403,json:{code:'SESSION_NOT_FRESH',message:'Session not fresh'}});
          return route.fulfill({json:{challenge:'Y2hhbGxlbmdl',rp:{id:url.hostname,name:'EzBoss'},
            user:{id:'dXNlcg',name:'test',displayName:'Test'},pubKeyCredParams:[{type:'public-key',alg:-7}],
            authenticatorSelection:{authenticatorAttachment:attachment,userVerification:'required',residentKey:'preferred'}}});
        }
        if(url.pathname.endsWith('/verify-registration')){
          registered=!!route.request().postDataJSON().response.response.attestationObject;
          return route.fulfill({json:{id:'key'}});
        }
        return route.fulfill({json:url.pathname.includes('/list-')?[]:{}});
      });
      await page.goto('https://example.test/');
      await page.addScriptTag({content:outputFiles[0].text});
      await page.getByText('Add a passkey on this device').click();
      await page.getByText('Passkey added.').waitFor();
      assert.ok(registered);
      await page.getByText('Choose a passkey provider').click();
      await page.getByText(/Sign out and sign back in/).waitFor();
      assert.deepEqual(attachments,['platform',null]);
      await page.close();
    }
  } finally {await browser.close();}
});
