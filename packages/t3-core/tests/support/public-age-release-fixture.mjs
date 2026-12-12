// Public test-only fixture for official age 1.4.0. No installed key custody.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {isAbsolute} from "node:path";
const sha=b=>createHash("sha256").update(b).digest("hex");
const fixed=Object.freeze({
  "linux:x64":["6626cb0c408c915ed7a0142e07a372407b7026acc851ae9850bdfed17f5707af","bcc001aa922dd062ebc8a83385abac101737e3cab7e7efc316097c374fabb7e3"],
  "win32:x64":["9524968f96e3295ff5366c722aa60270e6833f3e4f6886660558fba34fc377a7","79a2c0a7be8146525a883ce1e2614289f158bc33607e4d5d7f9b4cad6056ef43"]
});
const darwinArchivePin="4df1e454ac5385da12332df159e74c1c834cd59aac80dc084d0dcac3a9ce4876";
export function verifiedPublicAgeFixture(root){
  const os=process.platform+":"+process.arch,windows=process.platform==="win32";
  const age=process.env.IWXA_D7_AGE,keygen=process.env.IWXA_D7_KEYGEN;
  for(const exe of [age,keygen])assert.ok(typeof exe==="string"&&isAbsolute(exe),"ABSOLUTE_PUBLIC_AGE_FIXTURE_REQUIRED");
  const allowed=["PATH","Path","SystemRoot","WINDIR","USERPROFILE","APPDATA","LOCALAPPDATA","HOMEDRIVE","HOMEPATH","PSModulePath","ComSpec","ProgramData","PATHEXT","TEMP","TMP","HOME"];
  const env={...Object.fromEntries(allowed.filter(k=>typeof process.env[k]==="string").map(k=>[k,process.env[k]])),HOME:root,LANG:"C",AGE_PQC_REQUIRED:"YES"};
  const python=windows?"python":"python3";
  let pins=fixed[os];
  if(os==="darwin:arm64"){
    const archive=process.env.IWXA_D7_AGE_ARCHIVE;
    assert.ok(typeof archive==="string"&&isAbsolute(archive),"PINNED_MACOS_ARCHIVE_REQUIRED");
    assert.equal(sha(readFileSync(archive)),darwinArchivePin,"OFFICIAL_MACOS_ARCHIVE_PIN");
    // Derive member hashes independently from the pinned release archive,
    // never from an unverified environment-provided executable hash.
    pins=["age","age-keygen"].map(name=>sha(execFileSync("tar",["-xOzf",archive,"age/"+name],{env,maxBuffer:40*1024*1024,timeout:20000})));
  }
  assert.ok(pins,"UNSUPPORTED_PUBLIC_TEST_PLATFORM");
  const [agePin,keygenPin]=pins;
  assert.equal(sha(readFileSync(age)),agePin,"PUBLIC_AGE_EXECUTABLE_PIN");
  assert.equal(sha(readFileSync(keygen)),keygenPin,"PUBLIC_AGE_KEYGEN_EXECUTABLE_PIN");
  console.log("PUBLIC_AGE_FIXTURE "+JSON.stringify({platform:process.platform,arch:process.arch,agePin,keygenPin}));
  return {age,keygen,agePin,keygenPin,env,python};
}
