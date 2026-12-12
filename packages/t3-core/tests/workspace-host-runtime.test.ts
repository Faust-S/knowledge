/**
 * tests/workspace-host-runtime.test.ts — PROMPT 19 §4-§6, §9.
 *
 * Exercises the WorkspaceHostRuntime factory end-to-end against a
 * minimal fake session and workspace config:
 *   - starts, activates the base module, exposes base routes as active;
 *   - dispose() rolls everything back cleanly;
 *   - starting a second runtime after dispose is possible.
 */

import { describe, expect, it, vi } from "vitest";
import type { T3HybridAgeExchangeBinding } from "@/t3/index.mjs";
import type { KernelSession } from "@/kernel-client/types";
import { createWorkspaceHostRuntime } from "@/workspace-host/runtime";
import { hostRouteRefs } from "@/workspace-host/router";

function fakeSession(): KernelSession {
  return {
    contract_version: "1.3.0",
    runtime_version: "0.3.6",
    granted_levels: ["T0", "T1", "T2"],
    granted_operations: [
      "t0.validate",
      "t1.listWorkspaces",
      "t1.getWorkspace",
      "t1.createWorkspace",
      "t1.listObjects",
      "t1.getObject",
      "t1.putObject",
      "t1.deleteObject",
      "t1.listEventsSince",
      "t1.purgeStart",
      "t1.purgeCancel",
      "t2.exportPreview",
      "t2.exportSnapshot",
      "t2.importPreview",
      "t2.importCommit",
    ],
  } as unknown as KernelSession;
}

const baseWorkspaceConfig = {
  modules: [
    { module_id: "iwxa.workspace.base", state: "active" as const, dependencies: [] },
  ],
};

describe("WorkspaceHostRuntime (PROMPT 19)", () => {
  it("boots and activates the base module + its routes", async () => {
    const runtime = await createWorkspaceHostRuntime({
      session: fakeSession(),
      workspaceConfig: baseWorkspaceConfig,
      termResolver: (k, f) => f ?? k,
    });
    try {
      const activated = runtime.moduleSnapshot.filter(
        (m) => m.status === "activated",
      );
      expect(activated.map((m) => m.moduleId)).toContain("iwxa.workspace.base");
      const active = runtime.router.registry.listActive();
      expect(active.length).toBeGreaterThan(0);
      // At least one of the base refs must be active.
      const activeIds = new Set(active.map((b) => b.routeRef.id));
      expect(activeIds.has(hostRouteRefs.base.home.id)).toBe(true);
    } finally {
      await runtime.dispose();
    }
  });

  it("dispose() deactivates all routes and empties active list", async () => {
    const runtime = await createWorkspaceHostRuntime({
      session: fakeSession(),
      workspaceConfig: baseWorkspaceConfig,
      termResolver: (k) => k,
    });
    await runtime.dispose();
    expect(runtime.router.registry.listActive()).toHaveLength(0);
  });

  it("can start again after dispose (session change simulation)", async () => {
    const r1 = await createWorkspaceHostRuntime({
      session: fakeSession(),
      workspaceConfig: baseWorkspaceConfig,
      termResolver: (k) => k,
    });
    await r1.dispose();
    const r2 = await createWorkspaceHostRuntime({
      session: fakeSession(),
      workspaceConfig: baseWorkspaceConfig,
      termResolver: (k) => k,
    });
    try {
      expect(r2.router.registry.listActive().length).toBeGreaterThan(0);
    } finally {
      await r2.dispose();
    }
  });

  it("opens original Exchange for native Publisher first licence, without workspace/data grants",async()=>{
    const session={
      ...fakeSession(),granted_operations:[],
    } as unknown as KernelSession;
    const config={modules:[
      {module_id:"iwxa.workspace.base",state:"active" as const,dependencies:[]},
      {module_id:"iwxa.workspace.exchange",state:"active" as const,
        dependencies:["iwxa.workspace.base"]},
    ]};
    // No native owner: original Exchange route must remain inactive when
    // all T2 data transfer operations are ungranted.
    const ordinary=await createWorkspaceHostRuntime({
      session,workspaceConfig:config,termResolver:k=>k,
    });
    try {
      expect(ordinary.publisherHandoff).toBeNull();
      expect(ordinary.router.registry.isActive(hostRouteRefs.exchange.home)).toBe(false);
    }finally {await ordinary.dispose();}
    const holder={
      currentSubject:async()=>({holderId:"holder:person",
        recipientId:"recipient:installed",subjectType:"PERSON" as const,
        bindingEpoch:"epoch:installed"}),
      inspect:async()=>null,apply:async()=>null,receipt:async()=>null,
      statusReadback:async()=>null,
    };
    const native=await createWorkspaceHostRuntime({
      session,workspaceConfig:config,termResolver:k=>k,
      publisherHolder:holder,confirmPublisherHandoff:async()=>true,
      // No signedKernelAccess and NO selected Workspace here.
    });
    try {
      expect(native.currentWorkspaceStore.get()).toBeNull();
      expect(native.publisherHandoff).not.toBeNull();
      expect(native.grantedOperations).toEqual([]);
      expect(native.router.registry.isActive(hostRouteRefs.exchange.home)).toBe(true);
      expect(native.hub.getRouteContribution(hostRouteRefs.exchange.home.id)?.moduleId)
        .toBe("iwxa.workspace.exchange");
    }finally {await native.dispose();}
    expect(native.router.registry.isActive(hostRouteRefs.exchange.home)).toBe(false);
  });

  it("opens original Exchange for complete native age preview/commit/cancel on clean install",async()=>{
    const session={...fakeSession(),granted_operations:[]} as unknown as KernelSession;
    const config={modules:[
      {module_id:"iwxa.workspace.base",state:"active" as const,dependencies:[]},
      {module_id:"iwxa.workspace.exchange",state:"active" as const,
        dependencies:["iwxa.workspace.base"]},
    ]};
    // Native installed owner already contains the ORIGINAL signed Kernel.
    // No Publisher, no local Workspace, no invented T2 data operation.
    const ageOwner={
      currentRecipient:async()=>({recipientId:"recipient:installed",
        bindingEpoch:"epoch:one"}),
      previewInOriginalKernel:async()=>{throw Error("ONLY_AFTER_FILE_OPEN");},
      commitInOriginalKernel:async()=>{throw Error("ONLY_AFTER_HUMAN_CONFIRM");},
      cancelInOriginalKernel:async()=>true,
    };
    const runtime=await createWorkspaceHostRuntime({
      session,workspaceConfig:config,termResolver:k=>k,ageOwner,
    });
    try{
      expect(runtime.currentWorkspaceStore.get()).toBeNull();
      expect(runtime.publisherHandoff).toBeNull();
      expect(runtime.grantedOperations).toEqual([]);
      expect(runtime.protectedExchange?.canNativeKernelPreview).toBe(true);
      expect(runtime.protectedExchange?.canOpen).toBe(true);
      expect(runtime.protectedExchange?.canSeal).toBe(false);
      expect(runtime.router.registry.isActive(hostRouteRefs.exchange.home)).toBe(true);
    }finally{await runtime.dispose();}
    expect(runtime.router.registry.isActive(hostRouteRefs.exchange.home)).toBe(false);
  });

  it("makes native recipient-only age import available without signed Workspace rights",async()=>{
    const ageOwner={
      currentRecipient:async()=>({recipientId:"recipient:installed",
        bindingEpoch:"login:initial"}),
      open:async()=>null,
      // No prepareSeal, seal or D1 signed Access. Import still passes
      // through the separately permission-gated original Kernel.
    };
    const runtime=await createWorkspaceHostRuntime({
      session:fakeSession(),workspaceConfig:baseWorkspaceConfig,
      termResolver:k=>k,ageOwner,
    });
    try{
      expect(runtime.currentWorkspaceStore.get()).toBeNull();
      expect(runtime.protectedExchange?.canOpen).toBe(true);
      expect(runtime.protectedExchange?.canSeal).toBe(false);
      await expect(runtime.protectedExchange!.seal({
        workspace_id:"ws:missing",archiveBytes:new Uint8Array([80,75,3,4]),
      })).rejects.toMatchObject({code:"T3_D7_SIGNED_EXPORT_OWNER_REQUIRED"});
    }finally{await runtime.dispose();}
  });

});

describe("D7 explicit hybrid binding in the original Workspace Host",()=>{
  const H="IWXA_CONF_AGE_HYBRID_C1" as const;
  const session={...fakeSession(),granted_operations:[]} as unknown as KernelSession;
  const config={modules:[
    {module_id:"iwxa.workspace.base",state:"active" as const,dependencies:[]},
    {module_id:"iwxa.workspace.exchange",state:"active" as const,dependencies:["iwxa.workspace.base"]},
  ]};
  const start={session,workspaceConfig:config,termResolver:(k:string)=>k};
  function fixture():T3HybridAgeExchangeBinding {
    const never=async()=>{throw Error("NO_EFFECT_AT_HOST_START");};
    return Object.freeze({protectionProfile:H,ageOwner:Object.freeze({
      protectionProfile:H,maxArchiveBytes:32*1024*1024,
      currentRecipient:vi.fn(never),prepareSeal:never,revalidateSeal:never,seal:never,
      previewInOriginalKernel:never,commitInOriginalKernel:never,
      cancelInOriginalKernel:never,readbackInOriginalKernel:never,
    }),confirmRecipients:never,confirmImport:never});
  }
  it("selects the exact explicit hybrid port on first restore without inventing grants",async()=>{
    const hybridAge=fixture();
    const runtime=await createWorkspaceHostRuntime({...start,hybridAge});
    try{
      expect(runtime.grantedOperations).toEqual([]);
      expect(runtime.currentWorkspaceStore.get()).toBeNull();
      expect(runtime.publisherHandoff).toBeNull();
      expect(runtime.router.registry.isActive(hostRouteRefs.exchange.home)).toBe(true);
      const port=runtime.protectedExchange!;
      expect(port.protectionProfile).toBe(H);
      expect(port.canOpen).toBe(true);
      expect(port.canPlaintextOpen).toBe(false);
      expect(port.canSeal).toBe(false);
      expect(port.canNativeKernelReadback).toBe(true);
      await expect(port.open({ciphertext:new Uint8Array([1])})).rejects.toMatchObject({
        code:"T3_D7_NATIVE_PLAINTEXT_PRIVATE",
      });
      expect(hybridAge.ageOwner.currentRecipient).not.toHaveBeenCalled();
    }finally{await runtime.dispose();}
    await expect(runtime.protectedExchange!.previewInOriginalKernel({ciphertext:new Uint8Array([1])}))
      .rejects.toMatchObject({code:"T3_HOST_DISPOSED"});
  });
  it("trusted isolated runtime binds native Exchange inside the live document without new grants",async()=>{
    const runtime=await createWorkspaceHostRuntime({...start,hybridAge:fixture(),singleDocumentRoutes:true});
    try{
      expect(runtime.grantedOperations).toEqual([]);
      expect(runtime.router.registry.isActive(hostRouteRefs.exchange.home)).toBe(true);
      expect(runtime.router.registry.resolve(hostRouteRefs.exchange.home)).toBe("/workspace/#/exchange/home");
      expect(runtime.router.registry.resolve(hostRouteRefs.lifecycle.trash)).toBe("/workspace/#/lifecycle/trash");
      expect(runtime.protectedExchange?.canNativeKernelPreview).toBe(true);
      expect(runtime.protectedExchange?.canPlaintextOpen).toBe(false);
    }finally{await runtime.dispose();}
  });
  it("rejects a hybrid owner accidentally supplied through the legacy input",async()=>{
    await expect(createWorkspaceHostRuntime({...start,ageOwner:fixture().ageOwner as never}))
      .rejects.toThrow("T3_D7_HYBRID_PROFILE_SELECTION_REQUIRED");
  });
  it("rejects simultaneous legacy and hybrid ownership",async()=>{
    await expect(createWorkspaceHostRuntime({...start,hybridAge:fixture(),
      ageOwner:{open:async()=>null}})).rejects.toThrow("T3_D7_MULTIPLE_PROTECTION_OWNERS_FORBIDDEN");
  });
  it("rejects missing independent import review",async()=>{
    await expect(createWorkspaceHostRuntime({...start,hybridAge:{...fixture(),confirmImport:undefined} as never}))
      .rejects.toThrow("T3_D7_HYBRID_OWNER_NOT_READY");
  });
  it("rejects a mismatched profile or incomplete owner",async()=>{
    const a=fixture();
    await expect(createWorkspaceHostRuntime({...start,hybridAge:{...a,protectionProfile:"AUTO"} as never}))
      .rejects.toThrow("T3_D7_HYBRID_OWNER_NOT_READY");
    await expect(createWorkspaceHostRuntime({...start,hybridAge:{...a,
      ageOwner:{...a.ageOwner,readbackInOriginalKernel:undefined}} as never}))
      .rejects.toThrow("T3_D7_HYBRID_OWNER_NOT_READY");
  });
});
