// Exact original AssetWithBytes JSON carrier, shared by the trusted browser
// realm and the existing native Control relay. No user-facing binary API,
// material store, authorization, or new archive format.
const MAX_BYTES=32*1024*1024;
const CHUNK=24*1024; // divisible by 3, bounded browser argument count
const fail=()=>{throw Object.assign(Error("T3_D3_ORIGINAL_KERNEL_ASSET_WIRE_INVALID"),{
  code:"T3_D3_ORIGINAL_KERNEL_ASSET_WIRE_INVALID"});};
const object=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const keys=(value,expected)=>object(value)&&Object.keys(value).sort().join(",")===expected;
const metadata=asset=>object(asset)&&Number.isSafeInteger(asset.size)&&
  asset.size>=0&&asset.size<=MAX_BYTES;
const toUrl=value=>value.replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");

export function encodeOriginalKernelRelayAsset(value){
  if(value===null)return null;
  if(!keys(value,"asset,bytes")||!metadata(value.asset)||
     !(value.bytes instanceof Uint8Array)||value.bytes.byteLength!==value.asset.size)fail();
  const chunks=[];
  for(let offset=0;offset<value.bytes.length;offset+=CHUNK)
    chunks.push(toUrl(btoa(String.fromCharCode(...value.bytes.subarray(offset,offset+CHUNK)))));
  return {asset:value.asset,bytesBase64url:chunks.join("")};
}

export function decodeOriginalKernelRelayAsset(value,workspaceId,assetId){
  if(value===null)return null;
  if(!keys(value,"asset,bytesBase64url")||!metadata(value.asset)||
     value.asset.workspace_id!==workspaceId||value.asset.asset_id!==assetId||
     typeof value.bytesBase64url!=="string"||
     value.bytesBase64url.length!==Math.ceil(value.asset.size*4/3)||
     !/^[A-Za-z0-9_-]*$/.test(value.bytesBase64url))fail();
  const bytes=new Uint8Array(value.asset.size);
  const encoded=value.bytesBase64url;
  const step=CHUNK/3*4;
  let written=0;
  for(let offset=0;offset<encoded.length;offset+=step){
    const part=encoded.slice(offset,offset+step);
    let raw;
    try{raw=atob(part.replace(/-/g,"+").replace(/_/g,"/"));}
    catch{fail();}
    // The final quantum must have canonical zero padding bits.
    if(toUrl(btoa(raw))!==part||written+raw.length>bytes.length)fail();
    for(let i=0;i<raw.length;i++)bytes[written++]=raw.charCodeAt(i);
  }
  if(written!==bytes.length)fail();
  return {asset:value.asset,bytes};
}
