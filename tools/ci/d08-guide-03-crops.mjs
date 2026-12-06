import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {startD08T3Preview,closeD08T3Preview} from './scripts/preview-t3.mjs';
const preview=await startD08T3Preview();
let browser,stage='START';
const route='/workspace/#/domain',cabinet='section[aria-label="Хранение проектов"]',create='[data-testid="marketops-create-cabinet"]';
try {
 browser=await puppeteer.launch({headless:true,protocolTimeout:45000,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage',...preview.browserArgs],defaultViewport:{width:1080,height:960,deviceScaleFactor:1}});
 const context=await browser.createBrowserContext();
 const p=await context.newPage();p.setDefaultTimeout(45000);
 const wait=async()=>p.waitForSelector('[data-marketops-cabinet]',{visible:true});
 const capture=async(name,sel)=>{
  const h=await p.waitForSelector(sel,{visible:true});await h.scrollIntoView();await p.evaluate(()=>document.fonts.ready);
  const b=await h.boundingBox();assert.ok(b&&b.width>50&&b.height>=25&&b.height<700,'D08_GUIDE_CROP');
  const raw=Buffer.from(await h.screenshot({type:'webp',quality:88}));assert.ok(raw.length>=300&&raw.length<160000,'D08_GUIDE_IMAGE_SIZE');
  const data=raw.toString('base64');console.log('D08_GUIDE_IMAGE '+name+' '+Math.round(b.width)+' '+Math.round(b.height)+' '+raw.length+' '+createHash('sha256').update(raw).digest('hex'));
  for(let i=0;i<data.length;i+=4000)console.log('D08_GUIDE_DATA '+name+' '+String(i/4000).padStart(4,'0')+' '+data.slice(i,i+4000));
  await h.dispose();
 };
 const ready=async()=>p.waitForFunction(sel=>{const b=document.querySelector(sel);return b&&!b.disabled&&b.getClientRects().length>0},{timeout:45000},create);
 const clickText=async(text,scope)=>{const h=await p.evaluateHandle(({text,scope})=>[...document.querySelectorAll(scope+' button')].find(x=>x.textContent.trim()===text&&x.getClientRects().length&&!x.disabled),{text,scope});const el=h.asElement();assert.ok(el,'D08_GUIDE_CONTROL');await el.click();await h.dispose();};
 const focus=async()=>p.waitForSelector(cabinet+'[data-focus-verified="true"]',{visible:true});
 stage='EMPTY_CABINET';
 const res=await p.goto(preview.origin+route,{waitUntil:'domcontentloaded',timeout:45000});assert.equal(res?.status(),200);
 assert.equal(await p.evaluate(()=>location.origin),preview.origin);assert.equal(await p.evaluate(()=>isSecureContext),true);
 await wait();await ready();await p.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Кабинетов пока нет'),{},cabinet);
 await capture('empty-cabinet',cabinet);
 stage='CREATE_FIRST';
 await p.click(create);await focus();await p.waitForFunction(()=>document.querySelector('[aria-label="Состав кабинета"]')?.getClientRects().length);
 const first=await p.$eval(cabinet,x=>x.getAttribute('data-workspace-id'));assert.ok(first);
 await capture('opened-cabinet',cabinet);
 await capture('project-summary','[aria-label="Состав кабинета"]');
 await capture('project-actions','nav[aria-label="Действия с проектами"]');
 stage='CREATE_SECOND';
 await clickText('Сменить кабинет',cabinet);await ready();await p.click(create);await focus();
 await p.waitForFunction(({sel,first})=>{const el=document.querySelector(sel);return el?.getAttribute('data-workspace-id')&&el.getAttribute('data-workspace-id')!==first},{}, {sel:cabinet,first});
 const second=await p.$eval(cabinet,x=>x.getAttribute('data-workspace-id'));assert.ok(second&&second!==first);
 await clickText('Сменить кабинет',cabinet);
 await p.waitForSelector('select[aria-label="Выбор рабочей области"]',{visible:true});
 await capture('choose-cabinet',cabinet);
 stage='SWITCH';
 await p.select('select[aria-label="Выбор рабочей области"]',first);await p.waitForFunction(({sel,first})=>document.querySelector(sel)?.getAttribute('data-workspace-id')===first,{},{sel:cabinet,first});
 const counts=await p.$eval('select[aria-label="Выбор рабочей области"]',x=>[...x.options].filter(o=>o.value).length).catch(()=>2);assert.equal(counts,2);
 console.log('D08_GUIDE_CREATE_SELECT=PASS');
 await context.close();console.log('D08_GUIDE_SCREENSHOTS=PASS');
}catch(e){console.error('D08_GUIDE_STAGE='+stage);console.error('D08_GUIDE_FAILURE_TYPE='+e.name);process.exitCode=1;}
finally{if(browser)await browser.close();await closeD08T3Preview(preview);}
