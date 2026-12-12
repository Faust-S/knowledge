// @vitest-environment jsdom
// Actual original UI entrypoint. Realm/Control and React mount are fixtures;
// the original HTTP/MessagePort/native-review composition is tested separately.
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {waitFor} from "@testing-library/react";

const f=vi.hoisted(()=>({
  availability:{} as Record<string,unknown>,
  mount:vi.fn(),
  invoke:vi.fn(),
  close:vi.fn(),
  unmount:vi.fn(),
  subscribe:vi.fn(()=>()=>{}),
}));
vi.mock("../src/t3/origin-isolated-kernel-transport.mjs",()=>({
  openOriginalKernelRealm:async()=>({invoke:f.invoke,close:f.close,subscribeInvalidation:f.subscribe}),
}));
vi.mock("../src/t3/origin-isolated-kernel-bootstrap.mjs",()=>({
  createIsolatedOriginalKernelBootstrap:()=>({version:1}),
}));
vi.mock("../src/mount-t3-app",()=>({mountT3App:f.mount}));
const H="IWXA_CONF_AGE_HYBRID_C1";
const legacyOff={ageOpen:false,ageSeal:false,ageNativeImport:false,ageNativeReadback:false,publisher:false};
const capability={contract:"IWXA_D7_HYBRID_CONTROL/1",profile:H,seal:true,import:true,readback:true,maxArchiveBytes:32*1024*1024};

beforeEach(()=>{
  vi.resetModules();vi.clearAllMocks();
  document.body.innerHTML='<div id="root"></div>';
  history.replaceState(null,"","/workspace/#"+"T".repeat(44));
  f.mount.mockReturnValue({unmount:f.unmount});
  f.invoke.mockImplementation(async(method:string,verb:string)=>{
    if(method==="reconciliationRequest"||method==="nativeD6Request")return {available:false};
    if(method==="nativeD7Request"&&verb==="available")return f.availability;
    throw Error("UNEXPECTED_ENTRY_EFFECT");
  });
  vi.stubGlobal("fetch",vi.fn(async()=>({
    ok:true,json:async()=>({schema:"IWXA_T3_ISOLATED_WORKSPACE_UI/1",
      kernel_origin:"http://127.0.0.1:47331",service_id:"iwxa.workspace.integration"}),
  })));
  // jsdom does not implement iframe.sandbox (DOMTokenList). Emulate only
  // that DOM feature in this fixture, preserving actual iframe creation,
  // source/origin handling and the original entrypoint's load sequence.
  const create=document.createElement.bind(document);
  vi.spyOn(document,"createElement").mockImplementation(((tag:string,options?:ElementCreationOptions)=>{
    const node=create(tag,options);
    if(node instanceof HTMLIFrameElement&&!node.sandbox){
      Object.defineProperty(node,"sandbox",{configurable:true,value:{
        add:(...tokens:string[])=>node.setAttribute("sandbox",tokens.join(" ")),
      }});
    }
    return node;
  }) as typeof document.createElement);
  const append=document.body.appendChild.bind(document.body);
  vi.spyOn(document.body,"appendChild").mockImplementation(((node:Node)=>{
    const appended=append(node);
    if(node instanceof HTMLIFrameElement)queueMicrotask(()=>node.dispatchEvent(new Event("load")));
    return appended;
  }) as typeof document.body.appendChild);
});
afterEach(()=>{
  window.dispatchEvent(new Event("pagehide"));
  vi.restoreAllMocks();vi.unstubAllGlobals();
  document.body.innerHTML="";
  history.replaceState(null,"","/workspace/");
});
async function launch(){
  await import("../src/main-isolated-signed-workspace");
}
it("original isolated entry mounts exact hybrid binding only from native Control capability",async()=>{
  f.availability={...legacyOff,hybridAge:{...capability}};
  await launch();
  await waitFor(()=>expect(f.mount).toHaveBeenCalledTimes(1));
  const props=f.mount.mock.calls[0][1];
  expect(props.requireSignedOwner).toBe(true);
  expect(props.isolatedKernelRequired).toBe(true);
  expect(document.querySelector("iframe")?.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin");
  expect(props.hybridAge.protectionProfile).toBe(H);
  expect(props.hybridAge.ageOwner.open).toBeUndefined();
  expect(props.ageOwner).toBeUndefined();
  expect(props.confirmAgeRecipients).toBeUndefined();
  expect(f.invoke.mock.calls.filter(c=>c[0]==="nativeD7Request")).toEqual([["nativeD7Request","available",{}]]);
  expect(location.hash).not.toContain("T".repeat(44));
});
it("original isolated entry refuses mixed hybrid and legacy advertisements",async()=>{
  f.availability={...legacyOff,ageSeal:true,hybridAge:{...capability}};
  await launch();
  await waitFor(()=>expect(document.getElementById("root")?.getAttribute("data-t3-error-code"))
    .toBe("T3_D7_HYBRID_OWNER_NOT_READY"));
  expect(f.mount).not.toHaveBeenCalled();
  expect(f.close).toHaveBeenCalledTimes(1);
});
it("unready hybrid advertisement never silently activates a legacy owner",async()=>{
  f.availability={...legacyOff,hybridAge:null};
  await launch();
  await waitFor(()=>expect(f.mount).toHaveBeenCalledTimes(1));
  const props=f.mount.mock.calls[0][1];
  expect(props.hybridAge).toBeUndefined();
  expect(props.ageOwner).toBeUndefined();
});
it("original legacy native capability stays separate and usable",async()=>{
  f.availability={...legacyOff,ageSeal:true,ageOpen:true,ageNativeImport:true};
  await launch();
  await waitFor(()=>expect(f.mount).toHaveBeenCalledTimes(1));
  const props=f.mount.mock.calls[0][1];
  expect(props.hybridAge).toBeUndefined();
  expect(typeof props.ageOwner.seal).toBe("function");
  expect(typeof props.ageOwner.previewInOriginalKernel).toBe("function");
  expect(typeof props.confirmAgeRecipients).toBe("function");
});
