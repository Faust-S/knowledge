// Projection for the existing trusted realm's original native relay only.
// This is not an authority, session issuer, new Store or UI-facing facade.
import {createKernelFacade} from "./create-kernel-facade";
import type {KernelSession} from "@/kernel-client/types";
import type {KernelFacade} from "@/workspace-contract";
import {companyExchangeServiceId,COMPANY_PACKAGE_OPERATIONS} from "@/t3/company-exchange-profile.mjs";
import type {OperationId} from "@/kernel-client";

const imports=["t2.importPreview","t2.importCommit","t2.importCancel"] as const;
const methods=["importPreview","importCommit","importCancel"] as const;
const refuse=()=>{throw Object.assign(Error("T3_D7_ORIGINAL_RECIPIENT_SESSION_INVALID"),{code:"T3_D7_ORIGINAL_RECIPIENT_SESSION_INVALID"});};

export function createOriginalNativeRelayFacade(session:KernelSession,
  privateExchange?:KernelSession):KernelFacade{
  const product=createKernelFacade({session});
  const expected=companyExchangeServiceId(session.service?.service_id);
  if(!expected){
    if(privateExchange)refuse();
    // Ordinary domains keep their original, operation-gated session.
    return product;
  }
  // For installed company services never fall back to their ordinary
  // writable-objects import scope when the trusted session is absent.
  // Do not expose private T1, export, purge or confirmExport capabilities.
  let recipient:KernelFacade|undefined;
  if(privateExchange){
    if(privateExchange.service?.service_id!==expected||
       privateExchange.contract_version!==session.contract_version||
       privateExchange.runtime_version!==session.runtime_version||
       privateExchange.mode!=="ready"||
       !COMPANY_PACKAGE_OPERATIONS.every(op=>privateExchange.granted_operations?.includes(op as OperationId))||
       !methods.every(m=>typeof privateExchange.t2?.[m]==="function"))refuse();
    recipient=createKernelFacade({session:privateExchange});
  }
  const granted=Object.freeze([...new Set([
    ...product.grantedOperations.filter(op=>!imports.some(x=>x===op)),
    ...(recipient?imports:[]),
  ])]);
  return Object.freeze({...product,grantedOperations:granted,
    hasOperation:(op:OperationId)=>granted.includes(op),
    importPreview:async(bytes:Uint8Array)=>{
      if(!recipient)return refuse();
      return recipient.importPreview(bytes);
    },
    importCommit:async(input:Parameters<KernelFacade["importCommit"]>[0])=>{
      if(!recipient)return refuse();
      return recipient.importCommit(input);
    },
    importCancel:async(token:string)=>{
      if(!recipient)return refuse();
      return recipient.importCancel(token);
    },
  });
}
