const api="http://127.0.0.1:4444",origin="https://learn.iwxa.ru";
async function wd(method,path,payload){
 const res=await fetch(api+path,{method,headers:{"Content-Type":"application/json"},body:payload===undefined?undefined:JSON.stringify(payload),signal:AbortSignal.timeout(30000)});
 const data=await res.json();
 if(!res.ok)throw Error("WEBDRIVER_"+res.status);
 return data.value;
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function bidi(url,width,height){
 const u=new URL(url);
 if(u.protocol!=="ws:"||!["localhost","127.0.0.1","[::1]"].includes(u.hostname))throw Error("NONLOCAL_DRIVER");
 const ws=new WebSocket(u),waiter=[];
 ws.addEventListener("message",e=>{const v=JSON.parse(e.data);const q=waiter[v.id];if(q){delete waiter[v.id];q(v)}});
 await new Promise((resolve,reject)=>{let id=setTimeout(()=>reject(Error("BIDI_OPEN")),8000);ws.addEventListener("open",()=>{clearTimeout(id);resolve()},{once:true});ws.addEventListener("error",()=>{clearTimeout(id);reject(Error("BIDI_OPEN"))},{once:true});});
 let serial=0;
 const call=(method,params)=>new Promise((resolve,reject)=>{
  const id=++serial;const timer=setTimeout(()=>{delete waiter[id];reject(Error("BIDI_TIMEOUT"))},8000);
  waiter[id]=v=>{clearTimeout(timer);if(v.type==="success")resolve(v.result);else reject(Error("BIDI_VIEWPORT"));};
  ws.send(JSON.stringify({id,method,params}));
 });
 try{const {contexts}=await call("browsingContext.getTree",{maxDepth:0});if(contexts.length!==1)throw Error("UNEXPECTED_WINDOWS");
  await call("browsingContext.setViewport",{context:contexts[0].context,viewport:{width,height},devicePixelRatio:1});
 }finally{ws.close()}
}
async function start(width,jsOn){
 const prefs={"javascript.enabled":jsOn,"ui.systemUsesDarkTheme":0,"network.trr.mode":5,"network.proxy.type":1,"network.proxy.http":"127.0.0.1","network.proxy.http_port":9,"network.proxy.ssl":"127.0.0.1","network.proxy.ssl_port":9,"network.proxy.no_proxies_on":"learn.iwxa.ru,localhost,127.0.0.1","network.dns.disablePrefetch":true,"network.prefetch-next":false,"browser.startup.homepage":"about:blank"};
 const a=await wd("POST","/session",{capabilities:{alwaysMatch:{browserName:"firefox",webSocketUrl:true,acceptInsecureCerts:true,pageLoadStrategy:"eager","moz:firefoxOptions":{args:["-headless"],prefs}}}});
 const id="/session/"+a.sessionId;
 try{await bidi(a.capabilities.webSocketUrl,width,900);return id;}
 catch(e){await wd("DELETE",id).catch(()=>{});throw e;}
}
const move=(id,path)=>wd("POST",id+"/url",{url:origin+path});
const evaluate=(id,script,...args)=>wd("POST",id+"/execute/sync",{script,args});
async function until(f){
 for(let i=0;i<90;i++){const x=await f();if(x)return x;await pause(125)}
 throw Error("VISIBLE_TARGET_MISSING");
}
const careerScript=()=>String.raw`
if(location.pathname!=='/career/'||location.origin!==arguments[0]||!isSecureContext)return null;
const root=document.querySelector('#root');
const fallback=root?.querySelector('#prerender-content');
const mounted=root?.getAttribute('data-learn-app-mount')==='ready'||!!root?.querySelector('[data-testid=career-workbench]');
const expected=arguments[1];
if(expected&&!mounted)return null;
if(!expected&&!fallback)return null;
const scope=expected?root:fallback;
const hero=scope.querySelector('[data-testid=home-hero]');
const head=hero||scope;
const visible=e=>e&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility==='visible';
const old=[...scope.querySelectorAll('p')].some(e=>visible(e)&&e.textContent.includes('Начните со своего опыта, сравните направления работы'));
const main=head.querySelector('h1');
const intro=hero?.querySelector('[data-testid=home-intro]')?.textContent.trim();
const a=hero?.querySelector('[data-testid=career-start]');
const y=document.querySelector('.site-footer');
return {width:innerWidth,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),old,mounted,head:main?.textContent.trim(),intro,
  useful:visible(main)&&!!intro&&visible(a)&&(!expected?a?.getAttribute('href')==='/career/start/':true),
  graph:performance.getEntriesByType('resource').some(x=>/repository-qGkSi4hz/.test(new URL(x.name,location.origin).pathname))};
`;
const catalogScript=String.raw`
if(location.pathname!=='/practice/catalog/'||location.origin!==arguments[0]||!isSecureContext)return null;
const target=document.querySelector('#learn-practice-root article a.bg-primary[href^=\"/practice/model/professional-production-order/\"]');
if(!target||target.textContent.trim()!=='Открыть упражнение')return null;
const card=target.closest('article');
const other=card?.querySelector('a[href^=\"/practice/demo/professional-production-order/\"]');
if(!other||other.textContent.trim()!=='Попробовать без сохранения')return null;
const b=target.getBoundingClientRect(),d=other.getBoundingClientRect();
return {width:innerWidth,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),primary:getComputedStyle(target).backgroundColor,
  demo:getComputedStyle(other).backgroundColor,primaryH:Math.round(b.height),demoH:Math.round(d.height),
  fits:b.left>=0&&d.left>=0&&b.right<=innerWidth+1&&d.right<=innerWidth+1,
  duplicate:[...card.querySelectorAll('p span')].some(x=>x.textContent.trim()==='Тренируется:'),
  theme:document.documentElement.getAttribute('data-theme')};
`;
let failure=0;
const variant=process.argv[2];
if(!["baseline","site"].includes(variant))process.exit(2);
async function scenario(width,jsOn,fn,label){
 let id;
 try{id=await start(width,jsOn);const out=await fn(id);console.log("D01_VISUAL_WITNESS="+JSON.stringify(out));}
 catch(e){failure++;console.log("D01_VISUAL_BLOCKED="+variant+":"+width+":"+label);}
 finally{if(id)await wd("DELETE",id).catch(()=>{})}
}
for(const width of [1440,390]){
 let initial=null;
 await scenario(width,false,async id=>{
  await move(id,"/career/");
  initial=await until(()=>evaluate(id,careerScript(),origin,false));
  const ok=initial.width===width&&(variant==="baseline"?initial.old:!initial.old&&initial.useful);
  if(!ok)failure++;
  return {variant,width,check:"career-no-js",old:intialOld(initial),accessible:!!initial.useful,overflow:initial.overflow,ok};
 },"career-no-js");
 if(variant!=="site")continue;
 await scenario(width,true,async id=>{
  await move(id,"/career/");
  const m=await until(()=>evaluate(id,careerScript(),origin,true));
  const ok=m.width===width&&m.useful&&initial?.head===m.head&&initial?.intro===m.intro&&!m.old&&!m.graph;
  if(!ok)failure++;
  return {variant,width,check:"career-mounted",copyMatch:!!(initial?.head===m.head&&initial?.intro===m.intro),graph:m.graph,overflow:m.overflow,ok};
 },"career-mounted");
 await scenario(width,true,async id=>{
  await move(id,"/practice/catalog/");
  const light=await until(()=>evaluate(id,catalogScript,origin));
  const useable=x=>x.width===width&&x.fits&&x.overflow<=1&&x.primaryH>=44&&x.demoH>=44&&x.primary!==x.demo&&x.primary==="rgb(35, 89, 62)"&&!x.duplicate;
  const loop=await wd("POST",id+"/element",{using:"css selector",value:"[data-learn-theme]"});
  await wd("POST",id+"/element/"+Object.values(loop)[0]+"/click",{});
  const dark=await until(async()=>{const x=await evaluate(id,catalogScript,origin);return x?.theme==="dark"?x:null});
  const ok=useable(light)&&useable(dark);if(!ok)failure++;
  return {variant,width,check:"practice-card",light:useable(light),dark:useable(dark),overflow:Math.max(light.overflow,dark.overflow),ok};
 },"practice-card");
}
function intialOld(x){return x.old===true}
console.log("D01_VISUAL_TARGETED="+variant+":"+(failure?"FAIL":"PASS")+":"+failure);
process.exitCode=failure?1:0;
