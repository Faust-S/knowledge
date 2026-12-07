/* Authenticated one-use HOP guide transport. No keys are embedded here.
 * RFC 8439 ChaCha20-Poly1305; the sender uses Python cryptography.
 * Decoder is deliberately dependency-free for the repository connector.
 */
function hexBytes(s) {
  if (!/^(?:[0-9a-f]{2})+$/i.test(s)) throw Error("HEX");
  return Uint8Array.from(s.match(/../g), x => parseInt(x,16));
}
const b64chars="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function fromBase64(s) {
  if(s.length%4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw Error("BASE64");
  const out=[];
  for(let i=0;i<s.length;i+=4){
    let x=b64chars.indexOf(s[i]),y=b64chars.indexOf(s[i+1]),z=b64chars.indexOf(s[i+2]),w=b64chars.indexOf(s[i+3]);
    if(x<0||y<0)throw Error("BASE64_HEAD");
    out.push((x<<2)|(y>>4));if(z>=0)out.push(((y&15)<<4)|(z>>2));if(w>=0)out.push(((z&3)<<6)|w);
  }return Uint8Array.from(out);
}
function toBase64(a) {
  let s="";
  for(let i=0;i<a.length;i+=3){const n=(a[i]<<16)|((a[i+1]||0)<<8)|(a[i+2]||0);
    s+=b64chars[(n>>>18)&63]+b64chars[(n>>>12)&63]+(i+1<a.length?b64chars[(n>>>6)&63]:"=")+(i+2<a.length?b64chars[n&63]:"=");
  }return s;
}
function ascii(s){if(/[^\x00-\x7f]/.test(s))throw Error("AAD_ASCII");return Uint8Array.from(s,c=>c.charCodeAt(0));}
function utf8(a) {
  let s="";for(let i=0;i<a.length;){let v=a[i++];if(v<128){s+=String.fromCharCode(v);continue;}
    let n=v<224?1:v<240?2:3;let x=v&((1<<(6-n))-1);
    for(let j=0;j<n;j++){if(i>=a.length||(a[i]&192)!==128)throw Error("UTF8");x=(x<<6)|(a[i++]&63);}
    s+=String.fromCodePoint(x);
  }return s;
}
const rotl=(x,n)=>((x<<n)|(x>>>(32-n)))>>>0;
const read32=(a,i)=>(a[i]|(a[i+1]<<8)|(a[i+2]<<16)|(a[i+3]<<24))>>>0;
function chachaBlock(key,nonce,counter){
  if(key.length!==32||nonce.length!==12)throw Error("KEY_NONCE");
  const initial=new Uint32Array(16);initial.set([0x61707865,0x3320646e,0x79622d32,0x6b206574]);
  for(let i=0;i<8;i++)initial[i+4]=read32(key,i*4);
  initial[12]=counter;for(let i=0;i<3;i++)initial[13+i]=read32(nonce,i*4);
  const x=initial.slice();
  function q(a,b,c,d){
    x[a]=(x[a]+x[b])>>>0;x[d]=rotl(x[d]^x[a],16);
    x[c]=(x[c]+x[d])>>>0;x[b]=rotl(x[b]^x[c],12);
    x[a]=(x[a]+x[b])>>>0;x[d]=rotl(x[d]^x[a],8);
    x[c]=(x[c]+x[d])>>>0;x[b]=rotl(x[b]^x[c],7);
  }
  for(let i=0;i<10;i++){q(0,4,8,12);q(1,5,9,13);q(2,6,10,14);q(3,7,11,15);q(0,5,10,15);q(1,6,11,12);q(2,7,8,13);q(3,4,9,14);}
  const out=new Uint8Array(64);
  for(let i=0;i<16;i++){const v=(x[i]+initial[i])>>>0;for(let j=0;j<4;j++)out[4*i+j]=(v>>>(8*j))&255;}
  return out;
}
function little(a){let n=0n;for(let i=a.length-1;i>=0;i--)n=(n<<8n)|BigInt(a[i]);return n;}
function polyTag(oneTime,aad,cipher){
  const r=little(oneTime.subarray(0,16))&0x0ffffffc0ffffffc0ffffffc0fffffffn;
  const s=little(oneTime.subarray(16,32)),p=(1n<<130n)-5n;
  let h=0n;
  function feed(bytes){for(let i=0;i<bytes.length;i+=16){const block=new Uint8Array(16);block.set(bytes.subarray(i,i+16));h=((h+little(block)+(1n<<128n))*r)%p;}}
  feed(aad);feed(cipher);
  h=((h+BigInt(aad.length)+(BigInt(cipher.length)<<64n)+(1n<<128n))*r)%p;
  let t=(h+s)&((1n<<128n)-1n);const out=new Uint8Array(16);
  for(let i=0;i<16;i++){out[i]=Number(t&255n);t>>=8n;}return out;
}
function decrypt(key,nonce,aad,packet){
  if(packet.length<16||packet.length>524288+16)throw Error("PACKET_SIZE");
  const cipher=packet.subarray(0,packet.length-16),tag=packet.subarray(packet.length-16);
  const want=polyTag(chachaBlock(key,nonce,0).subarray(0,32),aad,cipher);
  let diff=0;for(let i=0;i<16;i++)diff|=tag[i]^want[i];if(diff!==0)throw Error("AUTHENTICATION");
  const out=new Uint8Array(cipher.length);
  for(let i=0;i<cipher.length;i+=64){const b=chachaBlock(key,nonce,1+(i>>>6));for(let j=0;j<64&&i+j<cipher.length;j++)out[i+j]=cipher[i+j]^b[j];}
  return out;
}
const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
const rr=(v,n)=>((v>>>n)|(v<<(32-n)))>>>0;
function sha256(bytes) {
 const n=bytes.length,m=new Uint8Array((n+9+63)&~63);m.set(bytes);m[n]=128;let bits=BigInt(n)*8n;
 for(let i=0;i<8;i++){m[m.length-1-i]=Number(bits&255n);bits>>=8n;}
 const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),w=new Uint32Array(64);
 for(let i=0;i<m.length;i+=64){for(let j=0;j<16;j++){let k=i+4*j;w[j]=((m[k]<<24)|(m[k+1]<<16)|(m[k+2]<<8)|m[k+3])>>>0;}
 for(let j=16;j<64;j++){const x=w[j-15],y=w[j-2];w[j]=(w[j-16]+(rr(x,7)^rr(x,18)^(x>>>3))+w[j-7]+(rr(y,17)^rr(y,19)^(y>>>10)))>>>0;}
 let [a,b,c,d,e,f,g,z]=h;
 for(let j=0;j<64;j++){const t1=(z+(rr(e,6)^rr(e,11)^rr(e,25))+((e&f)^(~e&g))+K[j]+w[j])>>>0,t2=((rr(a,2)^rr(a,13)^rr(a,22))+((a&b)^(a&c)^(b&c)))>>>0;z=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}
 [a,b,c,d,e,f,g,z].forEach((v,j)=>h[j]=(h[j]+v)>>>0);}
 return Array.from(h,x=>x.toString(16).padStart(8,"0")).join("");
}
function decodeGuideLogs(log,keyHex,revision){
  if(!/^[0-9a-f]{40}$/.test(revision))throw Error("REVISION");
  const key=hexBytes(keyHex);if(key.length!==32)throw Error("KEY");
  const records=new Map();
  for(const line of log.split("\n")){
    const m=line.match(/(?:^|Z )D09_CAPTURE_FRAME=([a-z0-9-]+)\/([a-z0-9-]+\.(?:png|json)):(\d+):(\d+):([A-Za-z0-9+/=]+)\s*$/);
    if(!m)continue;
    const path=m[1]+"/"+m[2],index=Number(m[3]),count=Number(m[4]);if(count<1||count>200||index<0||index>=count||m[5].length>8192)throw Error("FRAME");
    if(!records.has(path))records.set(path,{count,parts:new Map()});
    const rec=records.get(path);if(rec.count!==count||rec.parts.has(index))throw Error("DUPLICATE_FRAME");rec.parts.set(index,m[5]);
  }
  const files=new Map();
  for(const [path,r] of records){if(r.parts.size!==r.count)throw Error("MISSING_FRAME "+path);
    let data="";for(let j=0;j<r.count;j++)data+=r.parts.get(j);
    const packet=fromBase64(data),nonce=packet.subarray(0,12);
    files.set(path,decrypt(key,nonce,ascii("D09-HOP-GUIDE/1:"+revision+":"+path),packet.subarray(12)));
  }
  const guides=[];
  for(const [path,bytes] of files){
    if(!path.endsWith("/manifest.json"))continue;
    const slug=path.split("/")[0],manifest=JSON.parse(utf8(bytes));
    if(manifest.schema!=="hop.instruction-captures/1"||manifest.route!==slug||manifest.sourceCommit!==revision||manifest.routeVerified!==true||Object.values(manifest.paths).length<4||!Object.values(manifest.paths).every(x=>x===true))throw Error("MANIFEST "+slug);
    const entries=[{path,bytes}];
    for(const [id,meta] of Object.entries(manifest.images)){
      if(!/^[a-z0-9-]+$/.test(id))throw Error("IMAGE_ID");
      const f=slug+"/"+id+".png",b=files.get(f);
      if(!b||b.length<24||b.length>524288||Array.from(b.subarray(0,8)).join(",")!=="137,80,78,71,13,10,26,10"||String.fromCharCode(...b.subarray(12,16))!=="IHDR")throw Error("PNG "+f);
      const view=new DataView(b.buffer,b.byteOffset,b.byteLength),width=view.getUint32(16),height=view.getUint32(20);
      if(width<40||width>1200||height<24||height>780||meta.width!==width||meta.height!==height||meta.sha256!==sha256(b))throw Error("PNG_HASH "+f);
      entries.push({path:f,bytes:b});
    }
    guides.push({slug,images:entries.length-1,entries});
  }
  if(guides.reduce((n,g)=>n+g.entries.length,0)!==files.size)throw Error("UNMANIFESTED_DATA");
  return guides;
}
return {hexBytes,ascii,utf8,fromBase64,toBase64,decrypt,sha256,decodeGuideLogs};
