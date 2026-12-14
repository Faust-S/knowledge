// Actual original client and original SSE invalidation reader, synthetic fetch.
// No HTTP, native owner, age, actual Kernel or real human review in this test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createControlLoopbackOwner} from '../src/t3/control-loopback-owner.mjs';
import {HYBRID_D7_PROFILE as H} from '../src/t3/d7-protection-binding.mjs';
const origin='http://127.0.0.1:12345',token='a'.repeat(48),MiB=1024*1024;
function fixture(encoded){
 let controller,posts=0,notifications=0;
 const emit=name=>controller.enqueue(new TextEncoder().encode('event: '+name+'\n\n'));
 const fetchImpl=async (url,options)=>{
   if(url===origin+'/api/t3/owner-events'){
     const stream=new ReadableStream({start(c){controller=c;emit('ready');}});
     options.signal.addEventListener('abort',()=>{try{controller.close();}catch{}},{once:true});
     return {ok:true,body:stream};
   }
   if(url===origin+'/api/t3/context-epoch')return {ok:true,json:async()=>({contextEpoch:1})};
   assert.equal(url,origin+'/api/t3/native-d7');posts++;
   const p=JSON.parse(options.body);assert.equal(p.verb,'age.seal');assert.equal(p.payload.profile,H);
   assert.equal(p.payload.archiveBytesBase64url,'AQID');
   return {ok:true,json:async()=>({result:{profile:H,ciphertextBase64url:encoded}})};
 };
 const client=createControlLoopbackOwner({origin,token,fetchImpl});
 const stop=client.subscribeSignedAccessInvalidation(()=>{notifications++;});
 return {send:()=>client.nativeD7Request('age.seal',{profile:H,archiveBytes:Uint8Array.of(1,2,3)}),
   invalidate:()=>emit('invalidated'),closeStream:()=>controller.close(),stop,
   get posts(){return posts;},get notifications(){return notifications;}};
}
for(const size of [4096,2*MiB+1]){
 test('exact hybrid seal result '+size,async()=>{
   const bytes=Buffer.alloc(size,0x5a),f=fixture(bytes.toString('base64url'));
   try{
     const out=await f.send();assert.equal(out.profile,H);
     assert.deepEqual(Buffer.from(out.ciphertext),bytes);assert.equal(f.posts,1);
   }finally{f.stop();}
 });
}
for(const kind of ['invalidated','unavailable']){
 test('hybrid seal denies release after '+kind+' during cooperative decode',async()=>{
   const bytes=Buffer.alloc(4*MiB+1,0x5a),f=fixture(bytes.toString('base64url'));
   const timer=globalThis.setTimeout,originalSet=Uint8Array.prototype.set;
   let triggered=false,observed=null;
   // Deterministically deliver the ORIGINAL SSE signal at the first actual
   // zero-delay yield. This is a synthetic scheduling fixture, not UI timing.
   globalThis.setTimeout=function(fn,delay,...args){
     if(delay===0&&!triggered){
       triggered=true;
       if(kind==='invalidated')f.invalidate();else f.closeStream();
     }
     return timer(fn,delay,...args);
   };
   Uint8Array.prototype.set=function(...args){
     if(this.length===bytes.length)observed=this;
     return originalSet.apply(this,args);
   };
   try{
     await assert.rejects(f.send(),{code:'T3_D7_NATIVE_OUTCOME_UNKNOWN'});
     assert.equal(triggered,true);assert.equal(f.notifications,1);assert.equal(f.posts,1);
     assert.ok(observed);assert.equal(observed.some(x=>x!==0),false);
   }finally{globalThis.setTimeout=timer;Uint8Array.prototype.set=originalSet;f.stop();}
 });
}
test('malformed late ciphertext refuses return and never resubmits',async()=>{
 const s=Buffer.alloc(2*MiB+1,0x5a).toString('base64url'),f=fixture(s.slice(0,-3)+'!'+s.slice(-2));
 try{await assert.rejects(f.send(),{code:'T3_D7_NATIVE_BYTES_INVALID'});assert.equal(f.posts,1);}finally{f.stop();}
});

// A caller-owned request object may change during the original epoch await.
// Classification must match the captured transmitted profile, not that object.
for(const initial of [H,'IWXA_T3_AGE_CARRIER/1']){
 test('lost seal response classification follows captured profile '+initial,async()=>{
   let signalEpoch,releaseEpoch,posts=0,sentProfile;
   const epochRequested=new Promise(r=>signalEpoch=r);
   const epochReply=new Promise(r=>releaseEpoch=r);
   const fetchImpl=async(url,options)=>{
     if(url===origin+'/api/t3/owner-events'){
       let controller;
       const stream=new ReadableStream({start(c){controller=c;c.enqueue(new TextEncoder().encode('event: ready\n\n'));}});
       options.signal.addEventListener('abort',()=>{try{controller.close();}catch{}},{once:true});
       return {ok:true,body:stream};
     }
     if(url===origin+'/api/t3/context-epoch'){
       signalEpoch();await epochReply;return {ok:true,json:async()=>({contextEpoch:1})};
     }
     assert.equal(url,origin+'/api/t3/native-d7');posts++;
     sentProfile=JSON.parse(options.body).payload.profile;
     throw Error('SYNTHETIC_RESPONSE_LOST');
   };
   const client=createControlLoopbackOwner({origin,token,fetchImpl});
   const stop=client.subscribeSignedAccessInvalidation(()=>{});
   try{
     const payload={profile:initial,archiveBytes:Uint8Array.of(1,2,3)};
     const pending=client.nativeD7Request('age.seal',payload);
     const denied=assert.rejects(pending,{code:initial===H?'T3_D7_NATIVE_OUTCOME_UNKNOWN':'T3_D7_ORIGINAL_NATIVE_OWNER_UNAVAILABLE'});
     await epochRequested;
     payload.profile=initial===H?'IWXA_T3_AGE_CARRIER/1':H;
     releaseEpoch();
     await denied;
     assert.equal(sentProfile,initial);assert.equal(posts,1);
   }finally{releaseEpoch();stop();}
 });
}
