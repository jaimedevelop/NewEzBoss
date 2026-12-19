const {test} = require('node:test');
const assert = require('node:assert/strict');
const {build} = require('esbuild');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

test('tool draft survives failed save and reload, then clears after successful retry or discard', async () => {
  const {outputFiles} = await build({
    stdin: {resolveDir: process.cwd(), loader:'tsx', contents: `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import ToolModal from './src/pages/inventory/tools/components/toolModal/ToolModal';
      import {useResumeInventory} from './src/pages/inventory/inventoryDraft';
      function Page(){
        const [item, open] = React.useState(null);
        useResumeInventory('tool', item => open(item));
        return <>
          <button onClick={()=>open({id:'t1',name:'Original',tradeId:'trade',status:'available'})}>Edit</button>
          <ToolModal isOpen={!!item} tool={item} mode="edit" onClose={()=>open(null)} onSave={()=>{}}/>
        </>;
      }
      createRoot(document.getElementById('root')).render(<Page/>);
    `},
    loader:{'.css':'empty'}, bundle:true, write:false, jsx:'automatic', define:{'process.env.NODE_ENV':'"production"'},
    plugins:[{name:'fixtures',setup(b){
      b.onResolve({filter:/\/(AuthContext|tools|GeneralTab|ImageTab|PriceTab)$/},args=>({path:args.path.split('/').pop(),namespace:'fixture'}));
      b.onLoad({filter:/.*/,namespace:'fixture'},({path})=>({
        resolveDir:process.cwd(),loader:'tsx',contents:({
          AuthContext:`export const useAuthContext=()=>({currentUser:{uid:'user'},membershipId:location.search,canPerform:()=>true});`,
          tools:`export function updateToolItem(id, data){window.saved={id,data};return {success:!!window.allowSave}}
                 export function createToolItem(){throw Error('unexpected create')}`,
          GeneralTab:`import {useToolCreation} from './src/contexts/ToolCreationContext';
            export default function Tab(){
              const {state,updateField}=useToolCreation();
              return <input value={state.formData.name} onChange={e=>updateField('name',e.target.value)}/>;
            }`
        })[path] || 'export default function Tab(){return null}'
      }));
    }}]
  });
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    for (const width of [390,1280]) {
      const page = await browser.newPage({viewport:{width,height:900}});
      page.setDefaultTimeout(3000);
      await page.route('https://app.example.invalid/**', r=>r.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
      const mount = async () => {
        await page.addScriptTag({content:outputFiles[0].text});
        await page.getByText('Edit',{exact:true}).waitFor();
      };
      await page.goto('https://app.example.invalid/');
      await mount();
      await page.getByText('Edit',{exact:true}).click();
      const field = page.locator('input');
      await field.fill('Revised');
      const save = page.getByText('Update Tool',{exact:true});
      await save.click();
      assert.equal(await page.evaluate(()=>window.saved.id),'t1');
      await page.reload();
      await mount();
      assert.equal(await field.inputValue(),'Revised');
      await page.goto('https://app.example.invalid/?other-company');
      await mount();
      assert.equal(await field.count(),0);
      await page.goto('https://app.example.invalid/');
      await mount();
      await page.evaluate(()=>window.allowSave=true);
      await save.click();
      assert.equal(await page.evaluate(()=>window.saved.data.name),'Revised');
      await page.reload();
      await mount();
      assert.equal(await field.count(),0);
      await page.getByText('Edit',{exact:true}).click();
      await field.fill('Discard');
      page.once('dialog',d=>d.accept());
      await page.getByText('Cancel').click();
      assert.equal(await page.evaluate(()=>sessionStorage.length),0);
      await page.close();
    }
  } finally { await browser.close(); }
});
