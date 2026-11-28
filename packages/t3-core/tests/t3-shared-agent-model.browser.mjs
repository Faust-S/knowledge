// Engineering witness for the original local-model port. The HTTPS sites are
// neutral fixtures, not published domains or an installed desktop UI.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const setup=JSON.parse(process.env.IWXA_SHARED_MODEL_WITNESS||'null');
assert.ok(setup&&['warm','cold'].includes(setup.phase));
const allowed=new Set([setup.agent,...setup.sites.map(x=>x.origin)]);
const context=await chromium.launchPersistentContext(setup.profile,{
  headless:true,args:['--ignore-certificate-errors-spki-list='+setup.tlsSpki],
  viewport:{width:1280,height:800},
});
const outside=[];
try{
  await context.route('**/*',route=>{
    if(allowed.has(new URL(route.request().url()).origin))return route.continue();
    outside.push(new URL(route.request().url()).origin);return route.abort();
  });
  for(const [i,site] of setup.sites.entries()){
    const page=await context.newPage();
    await page.goto(site.origin+'/');
    assert.equal(await page.locator('main').innerText(),'Shared model witness');
    if(setup.phase==='warm'){
      const install=page.locator('#iwxa-t3-install-launcher');
      await install.click();
      page.once('dialog',dialog=>dialog.accept());
      await page.locator('#iwxa-t3-install-offline').click();
      await page.waitForFunction(()=>document.documentElement.hasAttribute('data-iwxa-t3-autonomous'),null,{timeout:60000});
      await page.reload();
    }
    await page.waitForFunction(()=>document.documentElement.hasAttribute('data-iwxa-t3-autonomous')&&navigator.serviceWorker.controller!==null,null,{timeout:60000});
    const answer=await page.evaluate(async ({code,deny})=>{
      const {AgentLocalModelAdapter}=await import('/assets/model-policy.mjs');
      const adapter=new AgentLocalModelAdapter(code);
      try{
        const state=await adapter.connect();
        if(deny)return {denied:false};
        const text=await adapter.invoke('What is two plus three? Answer briefly.',{maxTokens:96});
        return {ready:true,model:state.model,answerPresent:typeof text==='string'&&text.trim().length>0};
      }catch(error){return {denied:error?.code==='AGENT_LOCAL_UNAVAILABLE'};}
      finally{adapter.dispose();}
    },{code:site.code,deny:setup.phase==='cold'&&i===0});
    if(setup.phase==='cold'&&i===0)assert.deepEqual(answer,{denied:true});
    else assert.deepEqual(answer,{ready:true,model:setup.model,answerPresent:true});
    await page.close();
  }
  assert.equal(outside.length,0,'no unapproved origin requested by fixture pages');
  console.log(setup.phase==='warm'?'T3_SHARED_MODEL_TWO_HTTPS_ORIGINS_REAL_INFERENCE_PASS':'T3_SHARED_MODEL_COLD_SNAPSHOT_AND_REVOKED_ORIGIN_PASS');
}finally{await context.close();}
