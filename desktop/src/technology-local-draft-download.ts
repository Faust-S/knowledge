import {readLocalTechnologyPreview,type ProductPreview} from '../../modules/activity-base-anonymizer/technology-product.mjs';

// Local draft file only. The original owner release panel never creates
// package bytes. No Exchange port, owner decision or authority enters here.
export async function downloadLocalTechnologyDraft(product:ProductPreview,isCurrent:()=>boolean):Promise<boolean>{
 const value=await readLocalTechnologyPreview(product);
 if(!isCurrent())return false;
 const a=document.createElement('a');
 const url=URL.createObjectURL(new Blob([JSON.stringify(value)],{type:'application/json'}));
 try{
  a.href=url;a.download='activity-local-product-'+value.product_sha256.slice(0,16)+'.json';
  a.click();
  return true;
 }finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
