const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {build}=require('esbuild');
async function setup(provider = 'auth0', fetch){
 const state={subject:'admin',popup:0,fresh:0};
 const sdk={getUser:async()=>({sub:state.subject}),getTokenWithPopup:async options=>{state.popup++;state.options=options;return 'fresh-token';},getTokenSilently:async()=>{state.fresh++;throw new Error('Silent refresh must not replace the popup token');}};
 const {outputFiles}=await build({entryPoints:['src/services/security/adminStepUp.ts'],bundle:true,write:false,format:'iife',globalName:'stepup',define:{'import.meta.env':JSON.stringify({VITE_AUTH_PROVIDER:provider})},plugins:[{name:'sdk',setup(b){b.onResolve({filter:/apiAuth$/},()=>({path:'sdk',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const getAuth0Client=()=>globalThis.sdk;'}));}}]});
 const ctx=vm.createContext({sdk,Headers,Response,Error,AbortSignal,fetch});vm.runInContext(outputFiles[0].text,ctx);return {...ctx.stepup,state,sdk};
}
const denial=()=>new Response(JSON.stringify({code:'ADMIN_STEP_UP_REQUIRED'}),{status:403});
test('admin action waits for explicit verification, bypasses token cache and retries its original body once',async()=>{
 const s=await setup();let approve;const ready=new Promise(resolve=>{s.installAdminStepUpPresenter(action=>{approve=action;resolve();return new Promise((accept,reject)=>{s.finish=()=>action().then(accept,reject);});});});
 const calls=[];const fetcher=async(url,init)=>{calls.push({url,init});return calls.length===1?denial():new Response('{}');};
 const pending=s.adminFetch('https://api.test/roles',{method:'PATCH',body:'{"role":1}',headers:{Authorization:'Bearer old'}},fetcher);
 await ready;assert.equal(s.state.popup,0);assert.equal(typeof approve,'function');s.finish();
 assert.equal((await pending).status,200);assert.equal(s.state.fresh,0);assert.equal(calls.length,2);assert.equal(calls[1].init.body,calls[0].init.body);
 assert.equal(calls[1].init.headers.get('Authorization'),'Bearer fresh-token');assert.equal(s.state.options.authorizationParams.max_age,0);assert.equal(s.state.options.authorizationParams.acr_values,'urn:ezboss:phishing-resistant-mfa');
});
test('denial after verification is returned without looping',async()=>{
 const s=await setup();s.installAdminStepUpPresenter(action=>action());let calls=0;
 assert.equal((await s.adminFetch('https://api.test/roles',{},async()=>{calls++;return denial();})).status,403);assert.equal(calls,2);
});
test('cancelled verification and account switching never replay an admin mutation',async()=>{
 for(const mode of ['cancel','switch']){
  const s=await setup();let calls=0;
  s.installAdminStepUpPresenter(action=>mode==='cancel'?Promise.reject(new Error('cancelled')):action());
  s.sdk.getTokenWithPopup=async()=>{s.state.subject='other';};
  await assert.rejects(s.adminFetch('https://api.test/roles',{method:'DELETE'},async()=>{calls++;return denial();}));assert.equal(calls,1);
 }
});
test('concurrent assurance denials share one verification prompt',async()=>{
 const s=await setup();let prompts=0;s.installAdminStepUpPresenter(async action=>{prompts++;return action();});
 const fetcher=async(_url,init)=>new Headers(init?.headers).has('Authorization')?new Response('{}'):denial();
 await Promise.all([s.adminFetch('https://api.test/roles',{},fetcher),s.adminFetch('https://api.test/users',{},fetcher)]);assert.equal(prompts,1);
});

test('empty popup tokens never replay the pending action',async()=>{
 const s=await setup();s.sdk.getTokenWithPopup=async()=>undefined;s.installAdminStepUpPresenter(action=>action());let calls=0;
 await assert.rejects(s.adminFetch('https://api.test/reports',{},async()=>{calls++;return denial();}),/no access token/);assert.equal(calls,1);
});
test('verification failures have safe actionable messages',async()=>{
 const s=await setup();
 assert.match(s.adminVerificationMessage({error:'popup_closed'}),/window was closed/);
 assert.match(s.adminVerificationMessage({error:'popup_open_error'}),/Allow popups/);
 assert.match(s.adminVerificationMessage({error:'access_denied'}),/Auth0 denied/);
 assert(!s.adminVerificationMessage({error_description:'secret-token'}).includes('secret-token'));
});

test('a missing passkey gives enrollment instructions and never replays the admin request', async () => {
 const authPaths = [];
 const s = await setup('better-auth', async path => {
  authPaths.push(path);
  return path.endsWith('/get-session')
   ? Response.json({ user: { id: 'admin' }, session: { id: 'session' } })
   : Response.json({ code: 'ADMIN_PASSKEY_REQUIRED' }, { status: 403 });
 });
 s.installAdminStepUpPresenter(async action => {
  try {
   return await action();
  } catch (error) {
   throw new Error(s.adminVerificationMessage(error));
  }
 });
 let requests = 0;
 await assert.rejects(s.adminFetch('/api/roles', { method: 'DELETE' }, async () => {
  requests++;
  return denial();
 }), /Add a passkey in Settings → Security/);
 assert.equal(requests, 1);
 assert.deepEqual(authPaths, ['/api/auth/get-session', '/api/auth/ezboss/admin/challenge']);
});

test('a late Access Control denial shares cancellation and explicit retry can verify', async () => {
 const s = await setup();
 let cancel;
 let prompts = 0;
 const shown = new Promise(resolve => {
  s.installAdminStepUpPresenter(() => {
   prompts++;
   return new Promise((_, reject) => {
    cancel = () => reject(new Error('Verification cancelled.'));
    resolve();
   });
  });
 });
 let sendLateDenial;
 const lateDenial = new Promise(resolve => { sendLateDenial = resolve; });
 const attempt = {};
 const users = s.adminFetch('https://api.test/users', {}, async () => denial(), attempt);
 const roles = s.adminFetch('https://api.test/roles', {}, () => lateDenial, attempt);
 const cancelledUsers = assert.rejects(users, /Verification cancelled/);
 const cancelledRoles = assert.rejects(roles, /Verification cancelled/);

 await shown;
 cancel();
 await cancelledUsers;
 sendLateDenial(denial());
 await cancelledRoles;
 assert.equal(prompts, 1);
 assert.equal(s.state.popup, 0);

 const error = await users.catch(error => error);
 assert.equal(await error.retry(), 'fresh-token');
 assert.equal(s.state.popup, 1);
 assert.equal(prompts, 1);
});
