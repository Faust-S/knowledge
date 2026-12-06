import puppeteer from 'puppeteer';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const out=process.env.D08_GUIDE_OUT,origin='http://127.0.0.1:5173';
mkdirSync(out,{recursive:true});
const browser=await puppeteer.launch({headless:true,executablePath:process.env.PUPPETEER_EXECUTABLE_PATH,args:['--no-sandbox','--disable-dev-shm-usage'],defaultViewport:{width:1440,height:960,deviceScaleFactor:1}});
try {
 const page=await browser.newPage();
 await page.setRequestInterception(true);
 page.on('request',r=>r.url().startsWith(origin+'/')||r.url().startsWith('data:')?r.continue():r.abort());
 const open=async(path)=>{const res=await page.goto(origin+path,{waitUntil:'networkidle0',timeout:90000});if(!res?.ok())throw Error('D08_GUIDE_NAVIGATION');await page.waitForSelector('h1',{visible:true});};
 const capture=async(name,handle)=>{if(!handle)throw Error('D08_GUIDE_TARGET');await handle.scrollIntoView();await page.evaluate(()=>document.fonts.ready);const box=await handle.boundingBox();if(!box||box.width<80||box.height<20||box.height>450)throw Error('D08_GUIDE_CROP');const bytes=Buffer.from(await handle.screenshot({type:'webp',quality:88}));if(bytes.length<500||bytes.length>160000)throw Error('D08_GUIDE_IMAGE_SIZE');writeFileSync(join(out,name+'.webp'),bytes);const data=bytes.toString('base64'),sha=createHash('sha256').update(bytes).digest('hex');console.log('D08_GUIDE_IMAGE '+name+' '+Math.round(box.width)+' '+Math.round(box.height)+' '+bytes.length+' '+sha);for(let i=0;i<data.length;i+=4000)console.log('D08_GUIDE_DATA '+name+' '+String(i/4000).padStart(4,'0')+' '+data.slice(i,i+4000));};
 await open('/');
 const start=await page.$('a[href="#business-directions"]');if(!start)throw Error('D08_GUIDE_HOME');await capture('start-actions',await start.evaluateHandle(x=>x.parentElement));
 const offer=await page.$('[data-launch-offer-kind="service"]');await capture('offer-actions',offer);
 await page.setViewport({width:390,height:844,deviceScaleFactor:1});
 await page.goto('about:blank');await open('/');
 const mobile=await page.$('a[href="#business-directions"]');await capture('start-actions-mobile',await mobile.evaluateHandle(x=>x.parentElement));
 await page.setViewport({width:1440,height:960,deviceScaleFactor:1});
 await page.goto('about:blank');await open('/business/');
 const service=await page.evaluateHandle(()=>[...document.querySelectorAll('[aria-label="Направления бизнеса"] button')].find(x=>x.textContent.includes('Бизнес в сфере услуг')));await capture('business-direction',service.asElement());
 console.log('D08_GUIDE_SCREENSHOTS=PASS');
}finally{await browser.close();}
