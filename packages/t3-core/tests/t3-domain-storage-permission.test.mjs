import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";

const platformPath = new URL("../src/t3/domain-mode/t3-domain-mode.mjs", import.meta.url);
const source = readFileSync(platformPath,"utf8");
const origin = "https://hop.iwxa.ru";
const version = "fixture-version";
const ready = {type:"READY",version,files:1};
const nextTurn = () => new Promise(resolve => setImmediate(resolve));

function harness({persist,agree=true,reply=ready,workerReady=Promise.resolve(),fastTimeout=false}={}) {
  const calls = {confirm:0,persist:0,register:0,install:0,reload:0};
  class Channel {
    port1 = {onmessage:null,close(){}};
    port2 = {send:data=>this.port1.onmessage({data})};
  }
  const worker = {
    scriptURL:origin+"/t3-sw.js",
    postMessage(data,[port]) {
      assert.equal(data.type,"T3_INSTALL");
      assert.equal(data.expectedVersion,version);
      calls.install++;
      queueMicrotask(()=>port.send(reply));
    }
  };
  const navigator = {
    serviceWorker:{
      getRegistrations:async()=>[],
      getRegistration:async()=>null,
      ready:workerReady,
      register:async(path,options)=>{
        calls.register++;
        assert.equal(path,"/t3-sw.js");
        assert.equal(options.scope,"/");
        assert.equal(options.updateViaCache,"none");
        return {active:worker};
      }
    }
  };
  if(persist) navigator.storage={persist(){calls.persist++;return persist();}};
  const context = {
    navigator,
    location:{origin,reload(){calls.reload++;}},
    window:{addEventListener(){},confirm(message){
      calls.confirm++;
      assert.match(message,/Установить автономную версию сайта/);
      return agree;
    }},
    document:{readyState:"loading",addEventListener(){}},
    fetch:async(path,options)=>{
      assert.equal(path,"/t3-offline-manifest.json");
      assert.equal(options.cache,"no-store");
      return {ok:true,json:async()=>({domain_origin:origin,schema:"iwxa.t3.domain-offline/1",
        complete_static_tree:true,total_bytes:8,files:[{path:"/"}],version})};
    },
    localStorage:{setItem(){}},
    MessageChannel:Channel,URL,setTimeout:fastTimeout?(fn,ms)=>setTimeout(fn,ms===60000?1:ms):setTimeout,clearTimeout
  };
  vm.createContext(context);
  vm.runInContext(source.replace("/* IWXA_RELEASE_ORIGIN */ null",JSON.stringify(origin))
    +"\nglobalThis.exercise = () => enable({state:{textContent:''}});",context);
  return {run:()=>context.exercise(),calls};
}

test("an unanswered optional storage permission does not hold up registration or READY",async()=>{
  let resolvePersistence;
  const persistence=new Promise(resolve=>{resolvePersistence=resolve;});
  const {run,calls}=harness({persist:()=>persistence});
  const install=run();
  try {
    await nextTurn();
    assert.deepEqual(calls,{confirm:1,persist:1,register:1,install:1,reload:1});
    await install;
  } finally {
    resolvePersistence(false);
    await install;
  }
});

test("explicit refusal does not request persistent storage or register the worker",async()=>{
  const {run,calls}=harness({agree:false,persist:()=>Promise.resolve(true)});
  await run();
  assert.deepEqual(calls,{confirm:1,persist:0,register:0,install:0,reload:0});
});

for(const [name,persist] of [
  ["denied",()=>Promise.resolve(false)],
  ["granted",()=>Promise.resolve(true)],
  ["rejected",()=>Promise.reject(Error("browser denied request"))],
  ["synchronous failure",()=>{throw Error("unsupported");}],
  ["missing API",undefined],
]){
  test("verified installation completes with persistence "+name,async()=>{
    const {run,calls}=harness({persist});
    await run();
    await nextTurn();
    assert.deepEqual(calls,{confirm:1,persist:persist?1:0,register:1,install:1,reload:1});
  });
}

test("an eventual persistence rejection is handled after installation",async()=>{
  let rejectPermission;
  const permission=new Promise((_,reject)=>{rejectPermission=reject;});
  const {run,calls}=harness({persist:()=>permission});
  const install=run();
  try {
    await nextTurn();
    assert.equal(calls.reload,1);
  } finally {
    rejectPermission(Error("late browser response"));
    await install;
  }
  await nextTurn();
});

for(const reply of [
  {type:"READY",version:"wrong",files:1},
  {type:"READY",version,files:0},
]){
  test("invalid Worker receipt does not permit reload: "+JSON.stringify(reply),async()=>{
    const {run,calls}=harness({persist:()=>Promise.resolve(false),reply});
    await assert.rejects(run(),/T3_DOMAIN_INSTALL_NOT_VERIFIED/);
    assert.equal(calls.install,1);
    assert.equal(calls.reload,0);
  });
}

test("unresolved serviceWorker.ready gives a bounded failure without installation or reload",async()=>{
  const {run,calls}=harness({workerReady:new Promise(()=>{}),fastTimeout:true});
  await assert.rejects(run(),/T3_DOMAIN_SW_READY_TIMEOUT/);
  assert.equal(calls.register,1);
  assert.equal(calls.install,0);
  assert.equal(calls.reload,0);
});

test("hosted domain hides the whole download surface without disabling its controller",()=>{
  for (const [pageOrigin, visible] of [
    [origin,false], ["https://club.iwxa.ru",false], ["https://localhost",false],
    ["http://localhost:18447",true], ["http://127.0.0.1:18447",true], ["http://[::1]:18447",true],
  ]) {
    const makeNode=()=>({hidden:false,dataset:{},append(){},setAttribute(){},toggleAttribute(){}});
    const styles=[];
    const context={
      URL,location:{origin:pageOrigin},window:{addEventListener(){}},navigator:{},
      document:{readyState:"loading",addEventListener(){},createElement:makeNode,
        head:{append(node){styles.push(node.textContent);}},body:{append(){}}},
      localStorage:{getItem(){return null;},setItem(){assert.ok(visible,"hidden UI must not consume reminders");}}
    };
    const exposed=vm.runInNewContext(source.replace("/* IWXA_RELEASE_ORIGIN */ null",JSON.stringify(origin))+
      `\nconst control=createControl();
      control.active=true;control.complete=true;control.blocked=false;
      ({hidden:control.box.hidden,inert:control.box.inert,offer:maybeOfferUpdate(control),allowed:permittedOrigin(location.origin)});`,context);
    assert.equal(exposed.hidden,!visible,pageOrigin);
    assert.equal(exposed.inert,!visible,pageOrigin);
    assert.equal(exposed.offer,visible,pageOrigin);
    assert.equal(exposed.allowed,visible||pageOrigin===origin,pageOrigin);
    assert.match(styles[0],/#iwxa-t3-domain-controls\[hidden\]\{display:none!important\}/);
  }
});
