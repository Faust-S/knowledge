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
const id=await start(390,false);
try{
 await move(id,"/career/");
 const detail=await until(()=>evaluate(id,String.raw`
if (location.origin!==arguments[0]||location.pathname!=='/career/'||innerWidth!==390||!document.querySelector('#prerender-content')||document.readyState!=='complete')return null;
const safe=v=>/^[A-Za-z0-9_:\- ]{1,120}$/.test(v||'')?v:null;
const shortlist=[];
for(const e of document.querySelectorAll('body *')){
 const b=e.getBoundingClientRect(),s=getComputedStyle(e);
 if(!b.height||!b.width||s.display==='none'||e.closest('[hidden]'))continue;
 if(b.right>innerWidth+1||b.left<-1||e.scrollWidth>e.clientWidth+2&&e.clientWidth>0&&s.overflowX==='visible'){
  shortlist.push({tag:e.localName,id:safe(e.id),label:safe(e.getAttribute('data-testid')),
    cls:[...e.classList].slice(0,5).map(safe).filter(Boolean),parent:safe(e.parentElement?.id)||safe(e.parentElement?.classList?.[0]),
    right:Math.round(b.right),left:Math.round(b.left),width:Math.round(b.width),scroll:e.scrollWidth,
    position:s.position,display:s.display,flow:s.overflowX,white:s.whiteSpace});
 }
}
const before=document.documentElement.scrollWidth,removal=[];
for(const child of [...document.body.children].filter(e=>!["script","style"].includes(e.localName))){
 const had=child.getAttribute("style");child.style.setProperty("display","none","important");
 const diff=before-document.documentElement.scrollWidth;
 if(had===null)child.removeAttribute("style");else child.setAttribute("style",had);
 if(diff>0)removal.push({tag:child.localName,id:safe(child.id),cls:[...child.classList].slice(0,3).map(safe).filter(Boolean),delta:diff});
}
return {width:innerWidth,scroll:document.documentElement.scrollWidth,removal,wide:shortlist.sort((a,b)=>Math.max(b.right,b.scroll)-Math.max(a.right,a.scroll)).slice(0,16)};
`,origin));
 console.log("D01_NOJS_OVERFLOW="+JSON.stringify(detail));
}finally{await wd("DELETE",id).catch(()=>{})}
