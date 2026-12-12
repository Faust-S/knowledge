/**
 * tests/host-router-cross-base.test.ts — PROMPT 19 §3.
 *
 * Cross-base navigation is Host-driven; the driver receives
 * `crossBase: true` and performs a full-document navigation. Refs
 * whose staticBase is not on the reserved list are refused.
 */

import { describe, expect, it, vi } from "vitest";
import { createRouteRef } from "@/workspace-contract";
import {
  HostRouter,
  RouteRegistry,
  activeHostRouteBindings,
  hostRouteRefs,
  type HostRouteBinding,
} from "@/workspace-host/router";
import type {
  HostLocation,
  HostNavigationDriver,
  HostRouteNavigationOptions,
} from "@/workspace-host/router";

function driver(initial: HostLocation): HostNavigationDriver & {
  calls: { target: HostLocation; opts?: HostRouteNavigationOptions }[];
} {
  let loc = { ...initial };
  const calls: { target: HostLocation; opts?: HostRouteNavigationOptions }[] = [];
  const listeners = new Set<(l: HostLocation) => void>();
  return {
    current: () => loc,
    navigate(target, opts) {
      calls.push({ target: { ...target }, opts });
      // In real life a cross-base call replaces the document, but for
      // tests we simply record it and stay on the same location.
      if (!opts?.crossBase) {
        loc = { ...target };
        for (const l of listeners) l(loc);
      }
    },
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    calls,
  };
}

const base: HostRouteBinding = {
  routeRef: createRouteRef("host.base.home"),
  ownerModuleId: "workspace-host",
  mode: "static",
  staticBase: "/workspace/",
  allowedParams: [],
  opaqueIdParams: [],
};
const exchange: HostRouteBinding = {
  routeRef: createRouteRef("host.exchange.home"),
  ownerModuleId: "workspace-host",
  mode: "static",
  staticBase: "/workspace/exchange/",
  allowedParams: [],
  opaqueIdParams: [],
};

describe("HostRouter cross-base (PROMPT 19 §3)", () => {
  it("marks navigation to a different staticBase as crossBase=true", () => {
    const registry = new RouteRegistry();
    registry.registerMany([base, exchange]);
    const d = driver({ pathname: "/workspace/", hash: "" });
    const router = new HostRouter({
      registry,
      driver: d,
      reservedStaticBases: ["/workspace/exchange/"],
    });
    router.navigate(exchange.routeRef);
    expect(d.calls.at(-1)?.opts?.crossBase).toBe(true);
    expect(d.calls.at(-1)?.target.pathname).toBe("/workspace/exchange/");
  });

  it("refuses a cross-base navigation to an unreserved static base", () => {
    const registry = new RouteRegistry();
    registry.registerMany([base, exchange]);
    const d = driver({ pathname: "/workspace/", hash: "" });
    const router = new HostRouter({ registry, driver: d });
    expect(() => router.navigate(exchange.routeRef)).toThrow(/not permitted/i);
  });

  it("passes replace flag through to the driver", () => {
    const registry = new RouteRegistry();
    registry.registerMany([base, exchange]);
    const d = driver({ pathname: "/workspace/", hash: "" });
    const spy = vi.spyOn(d, "navigate");
    const router = new HostRouter({
      registry,
      driver: d,
      reservedStaticBases: ["/workspace/exchange/"],
    });
    router.navigate(exchange.routeRef, undefined, { replace: true });
    expect(spy).toHaveBeenLastCalledWith(
      { pathname: "/workspace/exchange/", hash: "" },
      { replace: true, crossBase: true },
    );
  });
});


describe("compiled isolated signed Host: same-document navigation",()=>{
  const routes=[hostRouteRefs.exchange.home,hostRouteRefs.lifecycle.home,hostRouteRefs.lifecycle.trash];
  it("isolated native navigation preserves the live document and distinct route identities",()=>{
    const registry=new RouteRegistry();
    expect(registry.registerMany(activeHostRouteBindings(true)).ok).toBe(true);
    expect(registry.activateOwnerRoutes("qualification", [hostRouteRefs.base.home,...routes]).ok).toBe(true);
    const d=driver({pathname:"/workspace/",hash:"#/overview"});
    const router=new HostRouter({registry,driver:d,enforceActive:true,reservedStaticBases:["/workspace/"]});
    try{
      const hashes=["#/exchange/home","#/lifecycle/home","#/lifecycle/trash"];
      routes.forEach((ref,i)=>{
        router.navigate(ref);
        expect(d.current()).toEqual({pathname:"/workspace/",hash:hashes[i]});
        expect(d.calls.at(-1)?.opts?.crossBase).not.toBe(true);
        expect(router.currentRouteRef()?.id).toBe(ref.id);
      });
      router.navigate(hostRouteRefs.base.home);
      expect(router.currentRouteRef()?.id).toBe(hostRouteRefs.base.home.id);
      expect(d.current().hash).toBe("#/overview");
    }finally{router.dispose();}
  });
  it("single-document route addresses do not activate a missing module",()=>{
    const registry=new RouteRegistry();registry.registerMany(activeHostRouteBindings(true));
    const d=driver({pathname:"/workspace/",hash:"#/exchange/home"});
    const router=new HostRouter({registry,driver:d,enforceActive:true});
    try{
      expect(router.currentDeclaredMatch()?.binding.routeRef.id).toBe(hostRouteRefs.exchange.home.id);
      expect(router.currentMatch()).toBeNull();
      expect(()=>router.navigate(hostRouteRefs.exchange.home)).toThrow(/not currently active/);
      expect(d.calls).toHaveLength(0);
      registry.activateOwnerRoutes("exchange",[hostRouteRefs.exchange.home]);
      expect(router.currentRouteRef()?.id).toBe(hostRouteRefs.exchange.home.id);
      registry.deactivateOwnerRoutes("exchange");
      expect(router.currentMatch()).toBeNull();
    }finally{router.dispose();}
  });
  it("ordinary browser and default bindings keep their original external static bases",()=>{
    for(const bindings of [activeHostRouteBindings(),activeHostRouteBindings(false)]){
      const registry=new RouteRegistry();registry.registerMany(bindings);
      expect(registry.resolve(hostRouteRefs.exchange.home)).toBe("/workspace/exchange/#/home");
      expect(registry.resolve(hostRouteRefs.lifecycle.home)).toBe("/workspace/lifecycle/#/home");
      expect(registry.resolve(hostRouteRefs.lifecycle.trash)).toBe("/workspace/lifecycle/#/trash");
    }
  });
});
