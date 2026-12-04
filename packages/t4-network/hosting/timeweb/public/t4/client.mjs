// Same-origin transport of opaque original .iwxa bytes. No domain data parser.
const hex = (bytes) => Array.from(bytes, b => b.toString(16).padStart(2,"0")).join("");
const isSlot = value => typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
const isDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export const newSlot = (crypto = globalThis.crypto) => hex(crypto.getRandomValues(new Uint8Array(16)));
export const archiveDigest = async (bytes, crypto = globalThis.crypto) =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
const fail = code => {throw Object.assign(Error(code), {code});};
const metadata = item => {
  if (!item || !isSlot(item.slot_id) || !isSlot(item.revision) || !isDigest(item.sha256) ||
      typeof item.filename !== "string" || !item.filename.toLowerCase().endsWith(".iwxa") ||
      !Number.isSafeInteger(Number(item.size_bytes)) || Number(item.size_bytes) < 1)
    fail("INVALID_SERVER_RECEIPT");
  return Object.freeze({...item,size_bytes:Number(item.size_bytes)});
};
export function createArchiveClient({fetcher=globalThis.fetch,crypto=globalThis.crypto}={}){
  let csrf=null,maxBytes=0;
  const request=async(action,{method="GET",slot=null,headers={},body}={})=>{
    if (slot!==null&&!isSlot(slot)) fail("INVALID_SLOT");
    const url="/t4/api.php?action="+action+(slot===null?"":"&slot="+slot);
    if(method!=="GET"&&!csrf)fail("LOGIN_REQUIRED");
    const response=await fetcher(url,{method,credentials:"same-origin",cache:"no-store",redirect:"error",
      headers:{...headers,...(action==="session"?{}:{"X-IWXA-CSRF":csrf})},body});
    if(!response.ok){
      let code="REQUEST_FAILED";
      try{const error=await response.json();if(typeof error.error==="string")code=error.error;}catch{}
      if(response.status===401){csrf=null;maxBytes=0;}
      fail(code);
    }
    return response;
  };
  return Object.freeze({
    async session(){
      const state=await (await request("session")).json();
      csrf=state.authenticated===true&&typeof state.csrf==="string"?state.csrf:null;
      maxBytes=Number.isSafeInteger(state.max_bytes)&&state.max_bytes>0?state.max_bytes:0;
      return {authenticated:!!csrf,maxBytes};
    },
    async list(){
      if(!csrf)fail("LOGIN_REQUIRED");
      const result=await (await request("list")).json();
      if(!Array.isArray(result.packages))fail("INVALID_SERVER_RECEIPT");
      return result.packages.map(metadata);
    },
    async save({slot=newSlot(crypto),revision=null,filename,bytes}){
      if(!csrf)fail("LOGIN_REQUIRED");
      if(!(bytes instanceof Uint8Array)||bytes.byteLength===0||bytes.byteLength>maxBytes||
         typeof filename!=="string"||!filename.toLowerCase().endsWith(".iwxa"))
        fail("PACKAGE_FORMAT_OR_SIZE");
      if(revision!==null&&!isSlot(revision))fail("REVISION_REQUIRED");
      // Retain one immutable copy for SHA and the HTTP request.
      const content=bytes.slice(),sha=await archiveDigest(content,crypto);
      const headers={"Content-Type":"application/octet-stream","X-IWXA-Filename":encodeURIComponent(filename),
        ...(revision===null?{"If-None-Match":"*"}:{"If-Match":'"'+revision+'"'})};
      const saved=metadata(await (await request("save",{method:"PUT",slot,headers,body:content})).json());
      if(saved.slot_id!==slot||saved.filename!==filename||saved.sha256!==sha||saved.size_bytes!==content.byteLength)
        fail("SAVE_READBACK_FAILED");
      // Fetch the exact committed archive; a later edit is not this save.
      await this.download(saved);
      return saved;
    },
    async download(expected){
      if(!csrf)fail("LOGIN_REQUIRED");
      const item=metadata(expected);
      const response=await request("download",{slot:item.slot_id});
      if(response.headers.get("ETag")!=='"'+item.revision+'"'||
         response.headers.get("X-IWXA-SHA256")!==item.sha256)
        fail("REVISION_CONFLICT");
      const bytes=new Uint8Array(await response.arrayBuffer());
      if(bytes.byteLength!==item.size_bytes||await archiveDigest(bytes,crypto)!==item.sha256)
        fail("DOWNLOAD_READBACK_FAILED");
      return Object.freeze({filename:item.filename,bytes});
    },
    async remove(expected){
      const item=metadata(expected);
      const response=await request("remove",{method:"DELETE",slot:item.slot_id,
        headers:{"If-Match":'"'+item.revision+'"'}});
      if((await response.json()).removed!==true)fail("DELETE_READBACK_FAILED");
    },
    async logout(){
      await request("logout",{method:"POST"});
      csrf=null;maxBytes=0;
    }
  });
}
