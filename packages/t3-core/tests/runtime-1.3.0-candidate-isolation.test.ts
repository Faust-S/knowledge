import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createKernelFacade } from "../src/workspace-host/context/create-kernel-facade";
import { adapter } from "../src/kernel-client/adapter";
import type { KernelSession } from "../src/kernel-client/types";
import { PROTECTED_REVISION_READ, negotiateProtectedRevisionRead } from "../src/kernel-client/contracts/runtime-1.3.0-candidate/protected-revision-read";

const ROOT = resolve(__dirname, "..");

const ACTIVE_FILES = [
  "src/kernel-client/connect.ts",
  "src/kernel-client/index.ts",
  "src/kernel-client/types.ts",
  "src/kernel-client/adapter/index.ts",
  "src/workspace-contract/module-context.ts",
  "src/workspace-host/context/create-kernel-facade.ts",
];

// The protected read extension is a separately negotiated candidate operation,
// not activation of the archived atomic graph candidate or a change to the
// accepted contract. Allow only the exact three existing Host import lines.
const EXTENSION_IMPORTS: Record<string, string> = {
  "src/kernel-client/adapter/index.ts": 'import { PROTECTED_REVISION_READ, negotiateProtectedRevisionRead, type ProtectedRevisionSnapshot } from "../contracts/runtime-1.3.0-candidate/protected-revision-read";',
  "src/workspace-contract/module-context.ts": 'import type { ProtectedRevisionReadOperation, ProtectedRevisionReader } from "../kernel-client/contracts/runtime-1.3.0-candidate/protected-revision-read";',
  "src/workspace-host/context/create-kernel-facade.ts": 'import { PROTECTED_REVISION_READ, negotiateProtectedRevisionRead } from "@/kernel-client/contracts/runtime-1.3.0-candidate/protected-revision-read";',
};
function withoutNegotiatedExtension(path: string) {
  const source = readFileSync(resolve(ROOT, path), "utf8");
  const allowed = EXTENSION_IMPORTS[path];
  if (!allowed) return source;
  const lines = source.split(/\r?\n/);
  expect(lines.filter(line => line === allowed), path).toHaveLength(1);
  return lines.filter(line => line !== allowed).join("\n");
}

describe("Runtime 1.3 atomic graph candidate isolation", () => {
  it("does not leak candidate imports into the active Runtime 1.3 path, apart from the exact protected read extension", () => {
    for (const path of ACTIVE_FILES) {
      expect(withoutNegotiatedExtension(path), path).not.toContain("runtime-1.3.0-candidate");
    }
  });

  it("activates only the qualified atomic graph successor, never the archived candidate through the facade", () => {
    const contract = withoutNegotiatedExtension("src/workspace-contract/module-context.ts");
    const facade = withoutNegotiatedExtension("src/workspace-host/context/create-kernel-facade.ts");
    expect(contract).toContain("runtime-1.3.0");
    expect(contract).not.toContain("runtime-1.3.0-candidate");
    expect(facade).toContain("atomicAvailable");
    expect(facade).not.toContain("runtime-1.3.0-candidate");
  });

  it("keeps the active loader pinned to the qualified Runtime Contract 1.3.0 snapshot", () => {
    const connect = readFileSync(resolve(ROOT, "src/kernel-client/connect.ts"), "utf8");
    expect(connect).toContain('from "./contracts/runtime-1.3.0"');
    expect(connect).toContain("client.contract_version !== CONTRACT_VERSION");
    expect(connect).not.toContain("runtime-1.3.0-candidate");
  });
});

function historySession(grants: string[], reader: unknown, contract = "1.3.0", runtime = "0.3.6") {
  return {
    contract_version: contract, runtime_version: runtime, mode: "full",
    granted_operations: grants, granted_levels: ["T1"],
    service: { service_id: "iwxa.test" }, authorization: {},
    t1: { getObjectRevision: reader }, t2: {},
  } as unknown as KernelSession;
}

describe("separately negotiated protected history read", () => {
  it.each([
    {contract:"1.2.0", runtime:"0.3.6", grants:[PROTECTED_REVISION_READ], present:true},
    {contract:"1.3.0", runtime:"0.3.5", grants:[PROTECTED_REVISION_READ], present:true},
    {contract:"1.3.0", runtime:"0.3.6", grants:["t1.getObject","t1.commitObjectGraph"], present:true},
    {contract:"1.3.0", runtime:"0.3.6", grants:[PROTECTED_REVISION_READ], present:false},
  ])("denies mismatched contract/runtime, absent independent grant or absent method ($contract/$runtime)", ({contract,runtime,grants,present}) => {
    const reader = vi.fn(async () => null);
    const session = historySession(grants, present ? reader : undefined, contract, runtime);
    expect(negotiateProtectedRevisionRead(session)).toBeNull();
    const facade = createKernelFacade({session});
    expect(facade.hasOperation(PROTECTED_REVISION_READ)).toBe(false);
    expect(facade.grantedOperations).not.toContain(PROTECTED_REVISION_READ);
    expect(facade.getObjectRevision).toBeUndefined();
    expect(() => adapter.getObjectRevision(session,"w","r")).toThrow();
    expect(reader).not.toHaveBeenCalled();
  });
  it("dispatches the exact read once and rechecks the independent grant at each dispatch", async () => {
    const receipt = Object.freeze({recordId:"r"});
    const reader = vi.fn(async () => receipt);
    const grants = [PROTECTED_REVISION_READ];
    const session = historySession(grants,reader);
    const facade = createKernelFacade({session});
    expect(facade.grantedOperations).toEqual([PROTECTED_REVISION_READ]);
    expect(facade.hasOperation(PROTECTED_REVISION_READ)).toBe(true);
    expect(await facade.getObjectRevision!("w","r")).toBe(receipt);
    expect(reader).toHaveBeenCalledExactlyOnceWith("w","r");
    grants.length = 0;
    await expect(facade.getObjectRevision!("w","r")).rejects.toThrow();
    expect(reader).toHaveBeenCalledTimes(1);
  });
  it("does not let the runtime grant bypass a signed Host access owner", async () => {
    const reader = vi.fn(async () => null);
    const session = historySession([PROTECTED_REVISION_READ],reader);
    const facade = createKernelFacade({session,signedKernelAccess:()=>null});
    await expect(facade.getObjectRevision!("w","r")).rejects.toMatchObject({code:"T3_D1_ACCESS_OWNER_REQUIRED"});
    expect(reader).not.toHaveBeenCalled();
  });
});
