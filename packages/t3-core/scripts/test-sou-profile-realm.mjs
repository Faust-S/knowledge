import {generateKeyPairSync,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const [lab,tools,deps,t]=process.argv.slice(2);
const {makeProof,digest,keyObjectSigner}=await import(pathToFileURL(resolve(t,'access-control/core.mjs')));
const {chromium}=createRequire(resolve(deps,'package.json'))('playwright');
const {build}=createRequire(resolve(lab,'package.json'))('esbuild');
const pair=generateKeyPairSync('ed25519'),pem=pair.publicKey.export({type:'spki',format:'pem'});
const read=p=>readFileSync(p,'utf8');
const contents=read('scripts/sou-profile-realm.mjs').replace(/const pin='[a-f0-9]+'/,
 "const pin='"+createHash('sha256').update(pem).digest('hex')+"'")+
 '\nexport {LocalStore as Store} from "../local-store/LocalStore";export {changeSouProfile} from "private-tool";';
const src=await build({stdin:{contents,loader:'ts',resolveDir:resolve(lab,'src/capability')},
 bundle:true,write:false,format:'esm',plugins:[{name:'private',setup(b){
 b.onResolve({filter:/^private-tool$/},()=>({namespace:'p',path:'tool'}));
 b.onLoad({filter:/.*/,namespace:'p'},()=>({contents:read(resolve(tools,'souProfile.ts')),loader:'ts',resolveDir:resolve(lab,'src/capability')}));
 }}]});
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 await page.route('**/*',r=>r.fulfill(r.request().url()==='https://profile.invalid/test.js'?
  {contentType:'text/javascript',body:src.outputFiles[0].text}:{contentType:'text/html',body:'<!doctype html>'}));
 await page.goto('https://profile.invalid/');
 const issued=Date.now(),workspace='iwxa-sou-test',before={workspace_id:workspace,profile:'generic',
 created_at:'2020-01-01T00:00:00Z',updated_at:'2020-01-01T00:00:00Z',read_only:false,capabilities:['T1']};
 const intent={schema:'IWXA_SOU_PROFILE/1',session:'test',organization:'iwxa',workspace,
 service:'iwxa.admin-center.workspace',from:'generic',to:'organization',backup:digest(before),issued,until:issued+600000};
 const request={principalId:'iwxa',action:'grant.issue',purpose:'access-administration',id:'sou-profile:test',operationDigest:digest(intent)};
 const proof=makeProof(request,'synthetic',issued,keyObjectSigner('test',pair.privateKey),'PRODUCTION');
 await page.evaluate(async data=>{
  const {Store,applyPrivate,changeSouProfile}=await import('/test.js');
  const s=await Store.connect();
  await s.transact(['workspaces'],'readwrite',tx=>{tx.objectStore('workspaces').add(data.before)});
  const apply=(d,session='test')=>applyPrivate(d,session,()=>true,Store,changeSouProfile);
  const deny=async f=>{try{await f()}catch{return}throw Error('expected refusal')};
  await deny(()=>apply(data,'wrong'));
  await deny(()=>apply({...data,before:{...data.before,capabilities:[]}}));
  await deny(()=>apply({...data,proof:{...data.proof,signature:'AA'}}));
  await apply(data);await deny(()=>apply(data));
  if((await s.getWorkspace('iwxa-sou-test')).profile!=='organization')throw Error('readback');
  s.close();
 },{intent,request,proof,pem,before});
 console.log('PASS synthetic signed profile, session, backup, signature, replay, readback');
}finally{await browser.close()}
