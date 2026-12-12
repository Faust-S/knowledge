import type { T3SignedActivityAccess, T3HybridAgeOwner, T3HybridAgeExchangeBinding,
  T3D7HybridSealPlan,T3D7HybridImportReview } from "./index.mjs";
import type { SignedAccessInvalidationSubscription } from "../workspace-host/runtime/types";

/** Exact browser owner shape. Every access selector is callable and
 * asynchronous; a port is either selected by original Control or null. */
export declare function createControlLoopbackOwner(input:{
  origin:string;
  token:string;
  fetchImpl?:typeof fetch;
}): {
  requireSignedOwner:true;
  signedKernelAccess:(operation:string)=>Promise<T3SignedActivityAccess|null>;
  signedActivityAccess:()=>Promise<T3SignedActivityAccess|null>;
  subscribeSignedAccessInvalidation:SignedAccessInvalidationSubscription;
  /** Trusted Kernel-realm only. Original D3 is executed in native Control. */
  reconciliationRequest:(verb:string,payload?:Record<string,unknown>)=>Promise<any>;
  /** Internal trusted Kernel realm transport. Not exposed on UI MessagePort.
   * Only the original trusted native owner can enqueue negotiated T2
   * operations. D3 APPLY and optional D7 exact import JIT/review remain native. */
  originalKernelRelay:(verb:"describe"|"attach"|"next"|"result"|"detach",
    payload?:Record<string,unknown>)=>Promise<any>;
  /** Existing D6 signed native Result owner, never raw Object material. */
  nativeD6Request:(verb:string,payload?:Record<string,unknown>)=>Promise<any>;
  /** Native age/Publisher is resolved inside the installed Control process. */
  nativeD7Request:(verb:string,payload?:Record<string,unknown>)=>Promise<any>;
};

/** Explicit non-production hybrid Control owner candidate; no raw open. */
export function createControlHybridAgeOwner(options:{
  request:(verb:string,payload?:Record<string,unknown>)=>Promise<any>;
  availability:unknown;
  trustedSelectedWorkspace?:T3HybridAgeOwner["trustedSelectedWorkspace"];
}):Readonly<T3HybridAgeOwner>;

/** Authenticated native capability, not an authority grant. */
export function hasControlHybridAge(availability:unknown):boolean;
export type T3D7ControlRequestReview =
  Readonly<{operation:"SEAL";plan:T3D7HybridSealPlan;approvalDigest:string}>|
  T3D7HybridImportReview;
export function createControlHybridAgeBinding(options:{
  request:(verb:string,payload?:Record<string,unknown>)=>Promise<any>;
  availability:unknown;
  trustedSelectedWorkspace?:T3HybridAgeOwner["trustedSelectedWorkspace"];
  /** Preliminary UI permission to submit; independent native review is
   * always performed by the original signed Control before the effect. */
  confirmRequest:(intent:T3D7ControlRequestReview)=>boolean|Promise<boolean>;
}):Readonly<T3HybridAgeExchangeBinding>;
