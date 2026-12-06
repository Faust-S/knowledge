import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,readdirSync,statSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startD08T3Preview,closeD08T3Preview} from './scripts/preview-t3.mjs';
const preview=await startD08T3Preview(),downloads=mkdtempSync(join(tmpdir(),'marketops-guide-'));
let browser,ctx,page,archive,workspaceId;
const cabinet='section[aria-label="Хранение проектов"]',testid=id=>'[data-testid="'+id+'"]';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const ready=async sel=>page.waitForFunction(sel=>{const x=document.querySelector(sel);return x&&!x.disabled&&x.getClientRects().length>0},{timeout:20000},sel);
const click=async sel=>{await ready(sel);await page.click(sel)};
const text=async value=>page.waitForFunction(v=>document.body?.innerText.includes(v),{timeout:20000},value);
const visible=async sel=>page.waitForSelector(sel,{visible:true,timeout:20000});
const go=async path=>{
 let r=await page.goto(preview.origin+path,{waitUntil:'domcontentloaded',timeout:35000});
 if(!r)r=await page.reload({waitUntil:'domcontentloaded',timeout:35000});
 assert.equal(r?.status(),200,'D08_GUIDE_HTTP');
 assert.equal(await page.evaluate(()=>location.origin),preview.origin);
};
const clickText=async (v,scope='body')=>{
 const h=await page.waitForFunction((v,s)=>[...(document.querySelector(s)?.querySelectorAll('button')||[])].find(x=>!x.disabled&&x.getClientRects().length&&x.textContent.trim().includes(v))||null,{timeout:20000},v,scope);
 await h.asElement().click();await h.dispose();
};
const captureHandle=async(name,h)=>{
 assert.ok(h,'D08_GUIDE_TARGET');await h.scrollIntoView();await page.evaluate(()=>document.fonts.ready);
 const b=await h.boundingBox();assert.ok(b&&b.width>=50&&b.height>=22&&b.height<=720,'D08_GUIDE_CROP');
 const raw=Buffer.from(await h.screenshot({type:'webp',quality:88}));assert.ok(raw.length>300&&raw.length<175000,'D08_GUIDE_IMAGE_SIZE');
 const data=raw.toString('base64');console.log('D08_GUIDE_IMAGE '+name+' '+Math.round(b.width)+' '+Math.round(b.height)+' '+raw.length+' '+createHash('sha256').update(raw).digest('hex'));
 for(let i=0;i<data.length;i+=4000)console.log('D08_GUIDE_DATA '+name+' '+String(i/4000).padStart(4,'0')+' '+data.slice(i,i+4000));
 await h.dispose();
};
const crop=async(name,sel)=>captureHandle(name,await visible(sel));
const byText=async(name,v,tag='section')=>{
 const h=await page.waitForFunction((v,tag)=>[...document.querySelectorAll(tag)].find(x=>x.getClientRects().length&&[...x.children].some(c=>c.textContent.trim()===v))||null,{timeout:10000},v,tag);
 await captureHandle(name,h.asElement());
};
const parentCrop=async(name,sel)=>{
 const h=await visible(sel),parent=await h.evaluateHandle(x=>x.parentElement);await h.dispose();await captureHandle(name,parent.asElement());
};
const field=async(label,value)=>{
 const h=await page.waitForFunction(label=>[...document.querySelectorAll('label')].filter(x=>x.textContent.trim().startsWith(label)).map(x=>x.control||x.querySelector('input')).find(x=>x?.tagName==='INPUT'&&!x.disabled&&x.getClientRects().length),{timeout:18000},label);
 const el=h.asElement();await el.click();await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');await page.keyboard.press('Backspace');await page.keyboard.sendCharacter(value);
 await page.waitForFunction((x,v)=>x.value===v,{timeout:4000},el,value);await h.dispose();
};
const group=async(name,fn)=>{try{await fn();console.log('D08_GUIDE_'+name+'=PASS');return true;}catch(e){console.log('D08_GUIDE_'+name+'=FAIL');console.log('D08_GUIDE_FAILURE_TYPE='+e.name);console.log('D08_GUIDE_FAILURE_CATEGORY='+(String(e.message).match(/D08_GUIDE_[A-Z_]+/)?.[0]??'OTHER'));return false;}};
const check=async id=>{const sel=testid(id);await ready(sel);if(!await page.$eval(sel,x=>x.checked))await page.click(sel)};
const state=async(kind,value)=>page.waitForFunction((k,v)=>document.querySelector('[data-testid="'+k+'-view"]')?.getAttribute('data-'+k+'-state')===v,{timeout:22000},kind,value);
try {
 browser=await puppeteer.launch({headless:true,protocolTimeout:30000,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage',...preview.browserArgs],defaultViewport:{width:1080,height:960,deviceScaleFactor:1}});
 ctx=await browser.createBrowserContext();page=await ctx.newPage();
 const results=[];
 results.push(await group('CABINET',async()=>{
  await go('/workspace/#/domain');await visible('[data-marketops-cabinet]');await click(testid('marketops-create-cabinet'));
  await visible(cabinet+'[data-focus-verified="true"]');
  workspaceId=await page.$eval(cabinet,x=>x.getAttribute('data-workspace-id'));assert.ok(workspaceId);
  await clickText('Настройки и данные');await crop('data-management','nav[aria-label="Управление данными"]');
  await crop('cabinet-choice',cabinet);
 }));
 results.push(await group('RESULT',async()=>{
  await go('/tools/product-viability/');await visible('[data-marketops-tool-form-recovery="active"]');
  await field('Название товара','Стеллаж настольный');await field('Плановая цена продажи, ₽','2500');await field('Закупочная цена / себестоимость, ₽','1200');
  await clickText('Рассчитать');await visible('#viability-result');
  await clickText('Добавить в карту запуска');
  await go('/tools/launch-map/');await text('Стеллаж настольный');await clickText('Сохранить карту в мои проекты');
  await visible('#marketops-project-target');
  await visible(cabinet+'[data-focus-verified="true"]');
  await page.select('#marketops-project-target','new');
  await crop('save-confirmation','section[aria-label="Подтверждение сохранения проекта"]');
  await clickText('Подтвердить сохранение проекта');await text('сохран');
  await visible('[aria-label="Состав кабинета"]');
  const list=await visible('details[aria-label="Список товарных карт"] summary');await list.click();await list.dispose();
  await clickText('Стеллаж настольный','details[aria-label="Список товарных карт"]');
  const history=await page.waitForFunction(()=>[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='История изменений'&&!x.disabled),{timeout:18000});
  const parent=await history.asElement().evaluateHandle(x=>x.parentElement);await captureHandle('result-actions',parent.asElement());await history.asElement().click();await history.dispose();
  await byText('result-history','События истории');
 }));
 results.push(await group('EXPORT',async()=>{
  await go('/workspace/exchange/');await visible(testid('export-view'));
  await page.waitForFunction(()=>document.querySelector('[data-testid="export-view"] fieldset input[type=checkbox]'),{timeout:20000});
  const h=await page.$('[data-testid="export-view"] fieldset input[type=checkbox]');if(!await h.evaluate(x=>x.checked))await h.click();await h.dispose();
  await crop('export-selection','[data-testid="export-view"] fieldset:nth-of-type(1)');
  await crop('export-scope','[data-testid="export-view"] fieldset:nth-of-type(2)');
  for(const k of ['history','assets','relations','schemas'])await check('export-include_'+k);
  await click(testid('export-preview'));await state('export','preview-ready');await crop('export-preview',testid('export-preview-result'));
  await parentCrop('export-ack',testid('export-ack-sensitive'));
  await check('export-ack-sensitive');await click(testid('export-package'));await state('export','package-ready');
  await parentCrop('export-actions',testid('export-download'));
  const cdp=await page.createCDPSession();await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  await click(testid('export-download'));await state('export','download-initiated');
  for(let i=0;i<35;i++){const files=readdirSync(downloads).filter(f=>f.endsWith('.iwxa'));if(files.length===1&&statSync(join(downloads,files[0])).size>0){archive=join(downloads,files[0]);break}await sleep(300);}
  assert.ok(archive,'D08_GUIDE_DOWNLOAD');await check('export-confirm-saved-file');await click(testid('export-confirm'));await state('export','confirmed');
  await crop('export-receipt',testid('export-receipt'));
 }));
 results.push(await group('IMPORT',async()=>{
  const other=await browser.createBrowserContext();const old=page;page=await other.newPage();
  try{
   await go('/workspace/exchange/');await click(testid('packages-tab-import'));await crop('import-file',testid('import-view'));
   if(!archive)return;
   await (await page.$(testid('import-file'))).uploadFile(archive);await state('import','preview-ready');
   await parentCrop('import-mode',testid('import-mode'));
   await parentCrop('import-conflict',testid('import-conflict'));
   const mode=await page.$(testid('import-mode'));const allowed=await mode.evaluate(x=>[...x.options].filter(o=>!o.disabled).map(o=>o.value));
   const selected=allowed.includes('full')?'full':allowed.includes('selective')?'selective':null;assert.ok(selected);await mode.select(selected);
   await click(testid('import-commit'));await state('import','committed');await crop('import-receipt',testid('import-receipt'));
  }finally{await other.close();page=old;}
 }));
 results.push(await group('LIFECYCLE',async()=>{
  await go('/workspace/#/workspaces');await visible(testid('workspaces-view'));await visible(testid('workspace-card'));
  await parentCrop('workspace-filters','input[aria-label="Поиск рабочих областей по идентификатору"]');
  await parentCrop('workspace-actions',testid('workspace-card-soft-delete'));
  await click(testid('workspace-card-soft-delete'));
  await go('/workspace/lifecycle/#/trash');await visible(testid('lifecycle-trash-list'));await crop('trash-list',testid('lifecycle-trash-list'));
  const restore='[data-testid^="lifecycle-restore-"]';await click(restore);await visible(testid('lifecycle-trash-empty'));
  await crop('trash-empty',testid('lifecycle-trash-route'));
 }));
 console.log('D08_GUIDE_CAPTURE_GROUPS='+results.filter(Boolean).length+'/'+results.length);
 if(results.some(x=>!x))process.exitCode=1;
}finally{if(browser)await browser.close();await closeD08T3Preview(preview);rmSync(downloads,{recursive:true,force:true});}
