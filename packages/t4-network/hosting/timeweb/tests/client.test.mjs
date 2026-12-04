import {test} from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {createArchiveClient,newSlot,archiveDigest} from "../public/t4/client.mjs";
const bytes=new Uint8Array([80,75,3,4,1,2]);
const slot="a".repeat(32),revision="b".repeat(32);
const item={slot_id:slot,revision,filename:"order.iwxa",size_bytes:bytes.length,sha256:await archiveDigest(bytes,webcrypto)};
function fixture({corrupt=false,stale=false,conflict=false,badReceipt=false}={}){
  const calls=[];
  const api=createArchiveClient({crypto:webcrypto,fetcher:async(url,options)=>{
    calls.push({url,options});
    const action=new URL(url,"https://test.invalid").searchParams.get("action");
    const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
    if(action==="session")return json({authenticated:true,csrf:"session-proof",max_bytes:1024});
    if(action==="list")return json({packages:[item]});
    if(action==="save")return conflict?json({error:"REVISION_CONFLICT"},409):json(badReceipt?{...item,sha256:"0".repeat(64)}:item);
    if(action==="download")return new Response(corrupt?new Uint8Array([1,2,3]):bytes,{headers:{
      ETag:'"'+(stale?"c".repeat(32):revision)+'"',"X-IWXA-SHA256":item.sha256}});
    if(action==="remove")return json({removed:true});
    if(action==="logout")return json({authenticated:false});
    throw Error(action);
  }});
  return {api,calls};
}
test("session required before any list or save",async()=>{
  const {api,calls}=fixture();await assert.rejects(api.list(),{code:"LOGIN_REQUIRED"});
  await assert.rejects(api.save({slot,filename:item.filename,bytes}),{code:"LOGIN_REQUIRED"});
  assert.equal(calls.length,0);
});
test("create + SHA verified second network read",async()=>{
  const {api,calls}=fixture();await api.session();
  assert.equal((await api.save({slot,filename:item.filename,bytes})).sha256,item.sha256);
  assert.equal(calls.length,3);assert.equal(calls[1].options.headers["If-None-Match"],"*");
  assert.equal(calls[1].options.headers["X-IWXA-CSRF"],"session-proof");
  assert.equal(calls[2].options.headers["X-IWXA-CSRF"],"session-proof");
  assert.ok(calls.every(x=>x.options.credentials==="same-origin"&&x.options.cache==="no-store"&&x.options.redirect==="error"));
});
test("replace uses exact revision and cannot silently overwrite",async()=>{
  const {api,calls}=fixture({conflict:true});await api.session();
  await assert.rejects(api.save({slot,revision,filename:item.filename,bytes}),{code:"REVISION_CONFLICT"});
  assert.equal(calls[1].options.headers["If-Match"],'"'+revision+'"');assert.equal(calls.length,2);
});
test("mismatched saved digest refused",async()=>{
  const {api}=fixture({badReceipt:true});await api.session();
  await assert.rejects(api.save({slot,filename:item.filename,bytes}),{code:"SAVE_READBACK_FAILED"});
});
test("modified downloaded content refused",async()=>{
  const {api}=fixture({corrupt:true});await api.session();
  await assert.rejects(api.download(item),{code:"DOWNLOAD_READBACK_FAILED"});
});
test("revision changed while downloading refused",async()=>{
  const {api}=fixture({stale:true});await api.session();
  await assert.rejects(api.download(item),{code:"REVISION_CONFLICT"});
});
test("list, remove and logout use original session",async()=>{
  const {api,calls}=fixture();await api.session();assert.equal((await api.list())[0].slot_id,slot);
  assert.equal(calls[1].options.headers["X-IWXA-CSRF"],"session-proof");
  await api.remove(item);assert.equal(calls[2].options.headers["If-Match"],'"'+revision+'"');
  await api.logout();await assert.rejects(api.list(),{code:"LOGIN_REQUIRED"});
});
test("random slots and package size policy",async()=>{
  assert.match(newSlot(webcrypto),/^[a-f0-9]{32}$/);
  const {api}=fixture();await api.session();
  await assert.rejects(api.save({slot,filename:"file.zip",bytes}),{code:"PACKAGE_FORMAT_OR_SIZE"});
  await assert.rejects(api.save({slot,filename:"file.iwxa",bytes:new Uint8Array(1025)}),{code:"PACKAGE_FORMAT_OR_SIZE"});
});
