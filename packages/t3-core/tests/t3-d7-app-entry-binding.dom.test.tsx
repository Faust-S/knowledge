// @vitest-environment jsdom
import {act,cleanup,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {createElement} from "react";
import {mountT3App} from "@/mount-t3-app";
import type {T3HybridAgeExchangeBinding} from "@/t3/index.mjs";

const spy=vi.hoisted(()=>({shell:[] as Record<string,unknown>[],host:{
  status:"ready",domain:{},shell:{},workspace:{profile:"generic"},
}}));
vi.mock("../src/shell",()=>({
  AppShell:(props:Record<string,unknown>)=>{
    spy.shell.push(props);
    return createElement("output",{"data-testid":"original-shell"},
      props.hybridAge?"hybrid":"ordinary");
  },
}));
vi.mock("../src/config/host-config",()=>({
  useHostConfig:()=>spy.host,HostConfigError:class extends Error{},
}));
vi.mock("../src/config/profile-loader",()=>({
  activateProfile:async()=>({definition:{id:"generic",label:"Generic",description:"",accent:"#64748b"},fallback:false}),
}));
afterEach(()=>{cleanup();spy.shell.length=0;document.body.innerHTML="";vi.unstubAllEnvs();});
it("original mount and App forward only the supplied explicit hybrid binding to AppShell",async()=>{
  vi.stubEnv("VITE_IWXA_KERNEL_MODE","real");
  const H="IWXA_CONF_AGE_HYBRID_C1" as const,never=async()=>{throw Error("NO_NATIVE_EFFECT_ON_MOUNT");};
  const binding:T3HybridAgeExchangeBinding=Object.freeze({protectionProfile:H,
    ageOwner:Object.freeze({protectionProfile:H,maxArchiveBytes:32*1024*1024,
      currentRecipient:never,prepareSeal:never,revalidateSeal:never,seal:never,
      previewInOriginalKernel:never,commitInOriginalKernel:never,
      cancelInOriginalKernel:never,readbackInOriginalKernel:never}),
    confirmRecipients:never,confirmImport:never});
  const root=document.createElement("div");document.body.append(root);
  let mounted:ReturnType<typeof mountT3App>|null=null;
  await act(async()=>{mounted=mountT3App(root,{requireSignedOwner:true,hybridAge:binding});});
  await waitFor(()=>expect(screen.getByTestId("original-shell").textContent).toBe("hybrid"));
  expect(spy.shell.at(-1)?.hybridAge).toBe(binding);
  expect(spy.shell.at(-1)?.ageOwner).toBeUndefined();
  await act(async()=>mounted!.unmount());
  await act(async()=>{mounted=mountT3App(root);});
  await waitFor(()=>expect(screen.getByTestId("original-shell").textContent).toBe("ordinary"));
  expect(spy.shell.at(-1)?.hybridAge).toBeUndefined();
  await act(async()=>mounted!.unmount());
});
