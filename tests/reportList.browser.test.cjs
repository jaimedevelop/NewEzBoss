const {test}=require('node:test');
const assert=require('node:assert/strict');
const {build}=require('esbuild');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const postcss = require('postcss');
const tailwind = require('tailwindcss');

test('report rows open full details and status saves independently', async () => {
  const {css} = await postcss([tailwind({content:['./src/pages/reports/Reports.tsx']})])
    .process('@tailwind base; @tailwind utilities;', {from:undefined});
  const {outputFiles} = await build({
    stdin:{contents:`
      import {createRoot} from 'react-dom/client';
      import Reports from './src/pages/reports/Reports';
      createRoot(document.getElementById('root')).render(<Reports/>);
    `,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,jsx:'automatic',
    plugins:[{name:'fixtures',setup(builder){
      builder.onResolve({filter:/AuthContext|services.reports.api/},args=>({path:args.path,namespace:'fixture'}));
      builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
        export const useAuthContext=()=>({isSuperuser:true});
        export const notifyReportsChanged=()=>{};
        const reports=Array.from({length:50},(_,id)=>({id:String(id),location:'Jobs '+id,
          description:'long '.repeat(300)+'last line',reporterName:'Tester',createdAt:'2026-01-01',
          context:{screen:'jobs'},status:'open'}));
        export async function reportsRequest(path,options){
          if(!options.method)return {reports:structuredClone(reports),total:50,services:[],events:[]};
          const body=JSON.parse(options.body);
          if(body.status)await new Promise((resolve,reject)=>{
            window.finish=ok=>ok?resolve():reject(new Error('Save failed'));
          });
          Object.assign(reports[path.slice(1)],body,{readAt:'today'});
        }
      `}));
    }}]
  });
  const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
  try {
    for(const width of [320,1280]){
      const page=await browser.newPage({viewport:{width,height:700}});
      page.setDefaultTimeout(3000);
      await page.setContent('<div id="root"></div>');
      await page.addStyleTag({content:css});
      await page.addScriptTag({content:outputFiles[0].text});
      const row=page.locator('li').first();
      const status=row.locator('button').last();
      await row.click({position:{x:5,y:5}});
      const dialog=page.getByRole('dialog');
      await dialog.getByText(/last line/).waitFor();
      await dialog.locator('summary').click();
      await dialog.locator('pre').waitFor();
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      for(const success of [false,true]){
        await status.click();
        await status.getByText('resolved').waitFor();
        assert.equal(await dialog.count(),0);
        await page.getByText('Refresh').click();
        await page.evaluate(ok=>window.finish(ok),success);
        if(!success)await page.getByRole('alert').waitFor();
        await row.locator('button:not(:disabled)').nth(1).waitFor();
        assert.equal(await status.innerText(),success?'resolved':'open');
      }
      await page.close();
    }
  } finally {await browser.close();}
});
