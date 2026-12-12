// The original native relay carries a bounded archive only to the trusted
// Kernel realm. This is wire encoding, NOT authentication or encryption.
// No archive is returned via the UI MessagePort. Immutable JS/HTTP strings
// cannot be reliably erased; the caller clears the decoded owned byte array.
export const ORIGINAL_IMPORT_ARCHIVE_LIMIT=32*1024*1024;
const ALPHABET="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const invalid=()=>{throw Object.assign(Error("T3_D7_ORIGINAL_KERNEL_ARCHIVE_INVALID"),{code:"T3_D7_ORIGINAL_KERNEL_ARCHIVE_INVALID"});};
export function decodeOriginalImportArchive(encoded){
  if(typeof encoded!=="string"||encoded.length===0||
     encoded.length>Math.ceil(ORIGINAL_IMPORT_ARCHIVE_LIMIT*4/3)||
     !/^[A-Za-z0-9_-]+$/.test(encoded))invalid();
  // Canonical unpadded base64url: the final unused bits must be zero.
  const rem=encoded.length%4,last=ALPHABET.indexOf(encoded.at(-1));
  if(rem===1||(rem===2&&(last&15)!==0)||(rem===3&&(last&3)!==0))invalid();
  let raw;
  try{raw=atob(encoded.replace(/-/g,"+").replace(/_/g,"/"));}catch{invalid();}
  if(raw.length===0||raw.length>ORIGINAL_IMPORT_ARCHIVE_LIMIT)invalid();
  const result=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)result[i]=raw.charCodeAt(i);
  return result;
}
