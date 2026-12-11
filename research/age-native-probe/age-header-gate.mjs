// Synthetic research gate. This checks structure, not authenticity or admission.
function ascii(s){return Uint8Array.from([...s].map(c=>c.charCodeAt(0)));}

function concat(...parts){const a=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){a.set(p,i);i+=p.length;}return a;}

function canonicalB64(s,n){
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
 if(typeof s!=="string"||s.length!==Math.ceil(n*8/6))return false;
 for(const c of s)if(!alphabet.includes(c))return false;
 const unused=s.length*6-n*8;
 return unused===0||((alphabet.indexOf(s[s.length-1])&((1<<unused)-1))===0);
}

function inspectNativeHeader(input,expected){
 const MAGIC="age-encryption.org/v1\n",MAX_HEADER=32768,MAX_LINE=2048,MAX_FILE=33*1024*1024;
 const fail=reason=>({state:"REJECTED",reason,authenticated:false,admitted:false});
 if(!(input instanceof Uint8Array)||input.length>MAX_FILE||input.length<MAGIC.length+32)return fail("SIZE");
 if(expected!=="HYBRID_ONLY"&&expected!=="LEGACY_ONLY")return fail("EXPECTED_PROFILE");
 for(let i=0;i<MAGIC.length;i++)if(input[i]!==MAGIC.charCodeAt(i))return fail("MAGIC");
 let pos=MAGIC.length,count=0;
 const line=()=>{const begin=pos;let s="";while(pos<input.length&&pos<MAX_HEADER&&pos-begin<=MAX_LINE){const b=input[pos++];if(b===10)return s;if(b<32||b>126)return null;s+=String.fromCharCode(b);}return null;};
 while(pos<MAX_HEADER){
  const l=line();if(l===null)return fail("HEADER_BOUND_OR_ASCII");
  if(l.startsWith("--- ")){
   if(!count||!canonicalB64(l.slice(4),32)||input.length-pos<32)return fail("FOOTER_OR_PAYLOAD");
   return {state:"STRUCTURE_MATCH_ONLY",profile:expected,count,headerBytes:pos,authenticated:false,admitted:false};
  }
  const kind=expected==="HYBRID_ONLY"?"mlkem768x25519":"X25519",prefix="-> "+kind+" ";
  if(!l.startsWith(prefix)||!canonicalB64(l.slice(prefix.length),expected==="HYBRID_ONLY"?1120:32))return fail("STANZA_PROFILE_OR_ENCODING");
  if(++count>16)return fail("RECIPIENT_LIMIT");
  const body=line();if(body===null||!canonicalB64(body,32))return fail("STANZA_BODY");
 }
 return fail("HEADER_BOUND");
}

function makeFixture(types,body="A".repeat(43),mac="A".repeat(43),payloadLength=32){
 const text="age-encryption.org/v1\n"+types.map(type=>"-> "+type+" "+"A".repeat(type==="mlkem768x25519"?1494:43)+"\n"+body+"\n").join("")+"--- "+mac+"\n";
 return concat(ascii(text),new Uint8Array(payloadLength));
}

function selftest(){
 let count=0;const assert=(ok,label)=>{if(!ok)throw Error(label);count++;};
 const hy="mlkem768x25519",old="X25519",H="HYBRID_ONLY",L="LEGACY_ONLY";
 for(let n=1;n<=16;n++){
  const h=inspectNativeHeader(makeFixture(Array(n).fill(hy)),H),l=inspectNativeHeader(makeFixture(Array(n).fill(old)),L);
  assert(h.state==="STRUCTURE_MATCH_ONLY"&&h.count===n&&h.headerBytes===70+1557*n&&!h.authenticated&&!h.admitted,"hybrid count "+n);
  assert(l.state==="STRUCTURE_MATCH_ONLY"&&l.count===n&&l.headerBytes===70+98*n&&!l.authenticated&&!l.admitted,"legacy count "+n);
 }
 for(let n=1;n<=16;n++){
  const mixed=Array(n).fill(hy);mixed[n-1]=old;
  assert(inspectNativeHeader(makeFixture(mixed),H).state==="REJECTED","classical stanza at "+n);
  const reverse=Array(n).fill(old);reverse[n-1]=hy;
  assert(inspectNativeHeader(makeFixture(reverse),L).state==="REJECTED","hybrid stanza at "+n);
 }
 for(const k of ["scrypt","ssh-ed25519","plugin","grease","mlkem768p256tagv2"]){
  assert(inspectNativeHeader(makeFixture([hy,k]),H).state==="REJECTED","unsupported "+k);
 }
 for(const p of [0,1,15,16,31])assert(inspectNativeHeader(makeFixture([hy],undefined,undefined,p),H).state==="REJECTED","short payload "+p);
 for(const v of ["A".repeat(42)+"B","A".repeat(42)+"=","A".repeat(42),"A".repeat(44),"A".repeat(42)+"_"]){
  assert(inspectNativeHeader(makeFixture([hy],v),H).state==="REJECTED","invalid body");
  assert(inspectNativeHeader(makeFixture([hy],undefined,v),H).state==="REJECTED","invalid mac");
 }
 for(const v of ["B","=","_"," ","\r"]){
  const f=makeFixture([hy]);f["age-encryption.org/v1\n".length+("-> "+hy+" ").length+1493]=v.charCodeAt(0);
  assert(inspectNativeHeader(f,H).state==="REJECTED","invalid encapsulation tail");
 }
 const valid=makeFixture([hy]);
 for(const off of [0,20,21,22,30,40,1512,1533,1600]){const f=valid.slice();f[off]=255;assert(inspectNativeHeader(f,H).state==="REJECTED","non ASCII header "+off);}
 assert(inspectNativeHeader(makeFixture([]),H).state==="REJECTED","empty stanza list");
 assert(inspectNativeHeader(makeFixture(Array(17).fill(hy)),H).state==="REJECTED","17 recipients");
 assert(inspectNativeHeader(makeFixture([hy]),"AUTO").state==="REJECTED","no auto downgrade");
 assert(inspectNativeHeader(ascii("age-encryption.org/v1\n"+"A".repeat(2049)+"\n"+"A".repeat(40)),H).state==="REJECTED","line limit");
 assert(inspectNativeHeader(valid.subarray(0,100),H).state==="REJECTED","truncated header");
 return {checks:count,status:"PASS",scope:"synthetic header structure only",crypto:"NOT_RUN",product:"NOT_RUN",hybrid16:inspectNativeHeader(makeFixture(Array(16).fill(hy)),H).headerBytes};
}
export {inspectNativeHeader,selftest};
