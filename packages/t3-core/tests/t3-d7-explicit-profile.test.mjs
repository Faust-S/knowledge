import test from "node:test";
import assert from "node:assert/strict";
import {createTrustedAgeExchange} from "../src/t3/age-protected-exchange.mjs";
import {HYBRID_D7_PROFILE as H} from "../src/t3/d7-protection-binding.mjs";

function fixture(){
  let calls=0;const effect=async()=>{calls++;throw Error("UNEXPECTED_NATIVE_EFFECT");};
  const ageOwner={protectionProfile:H,maxArchiveBytes:32*1024*1024,
    currentRecipient:effect,prepareSeal:effect,revalidateSeal:effect,seal:effect,
    previewInOriginalKernel:effect,commitInOriginalKernel:effect,cancelInOriginalKernel:effect,
    readbackInOriginalKernel:effect};
  return {ageOwner,confirmRecipients:effect,confirmImport:effect,isHostActive:()=>true,
    calls:()=>calls};
}
test("hybrid native owner without explicit profile cannot enter legacy Exchange",()=>{
  const {confirmImport,calls,...options}=fixture();
  assert.throws(()=>createTrustedAgeExchange(options),{code:"T3_D7_HYBRID_PROFILE_SELECTION_REQUIRED"});
  assert.equal(calls(),0);
});
test("legacy owner cannot silently ignore a supplied hybrid import review",()=>{
  const {calls,...options}=fixture();delete options.ageOwner.protectionProfile;
  assert.throws(()=>createTrustedAgeExchange(options),{code:"T3_D7_HYBRID_PROFILE_SELECTION_REQUIRED"});
  assert.equal(calls(),0);
});
test("explicit hybrid first restore keeps original preview and denies raw open",async()=>{
  const {calls,...options}=fixture();
  const port=createTrustedAgeExchange({...options,protectionProfile:H});
  assert.equal(port.protectionProfile,H);assert.equal(port.canOpen,true);
  assert.equal(port.canSeal,false);assert.equal(port.canPlaintextOpen,false);
  assert.equal(port.canNativeKernelReadback,true);
  await assert.rejects(port.open({ciphertext:Uint8Array.of(1)}),{code:"T3_D7_NATIVE_PLAINTEXT_PRIVATE"});
  assert.equal(calls(),0);
});
test("existing legacy native recipient remains usable without hybrid metadata",()=>{
  const {confirmImport,calls,...options}=fixture();delete options.ageOwner.protectionProfile;
  const port=createTrustedAgeExchange(options);
  assert.equal(port.protectionProfile,undefined);assert.equal(port.canOpen,true);
  assert.equal(port.canSeal,false);assert.equal(port.canNativeKernelPreview,true);
  assert.equal(calls(),0);
});
