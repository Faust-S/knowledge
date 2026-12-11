// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import ExchangeHomeRoute from "@/modules/exchange/routes/ExchangeHomeRoute";
import {ExportView} from "@/modules/exchange/features/packages/ExportView";
import type {KernelFacade} from "@/workspace-contract";

const runtime=vi.hoisted(()=>({operations:new Set<string>(["t2.importPreview","t2.exportPreview"])}));
vi.mock("@/workspace-host/rendering/ModuleRenderContext",()=>({
 useWorkspaceModuleRuntime:()=>({context:{kernel:{
  hasOperation:(op:string)=>runtime.operations.has(op),
  listWorkspaces:async()=>[],
 }}}),
}));
vi.mock("@/modules/exchange/features/packages/PackagesView",()=>({
 PackagesView:({initialTab}:{initialTab:string})=><div data-testid="entry-tab">{initialTab}</div>,
}));
afterEach(()=>{cleanup();window.history.replaceState(null,"","/");runtime.operations=new Set(["t2.importPreview","t2.exportPreview"]);});
const rows=[
 {workspace_id:"personal-fixture",profile:"personal",created_at:"2026-01-01T00:00:00Z",deleted_at:null},
 {workspace_id:"care-fixture",profile:"generic",created_at:"2026-02-01T00:00:00Z",deleted_at:null},
];
const kernel=(list=rows)=>({
 hasOperation:(op:string)=>op==="t2.exportPreview",
 listWorkspaces:async()=>list,
}) as unknown as KernelFacade;
const choices=()=>Array.from(document.querySelectorAll<HTMLInputElement>('[data-testid="export-view"] fieldset:first-of-type input[type="checkbox"]'));
describe("ordinary multi-workspace Exchange requires deliberate scope",()=>{
 it("does not preselect either independent area and enables preview only after explicit selection",async()=>{
  render(<ExportView kernel={kernel()} scopedWorkspaceId="care-fixture"/>);
  await waitFor(()=>expect(choices()).toHaveLength(2));
  expect(choices().map(x=>x.checked)).toEqual([false,false]);
  expect((screen.getByTestId("export-preview") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(choices()[1]);
  await waitFor(()=>expect(choices().map(x=>x.checked)).toEqual([false,true]));
  expect((screen.getByTestId("export-preview") as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(choices()[1]);
  await waitFor(()=>expect((screen.getByTestId("export-preview") as HTMLButtonElement).disabled).toBe(true));
 });
 it("retains the single-workspace ordinary export path",async()=>{
  render(<ExportView kernel={kernel([rows[0]])}/>);
  await waitFor(()=>expect(choices()).toHaveLength(1));
  expect(choices()[0].checked).toBe(true);
 });
});
describe("direct import entry does not silently switch to export",()=>{
 it("opens import for the exact single query parameter",()=>{
  window.history.replaceState(null,"","/?tab=import");
  render(<ExchangeHomeRoute/>);
  expect(screen.getByTestId("entry-tab").textContent).toBe("import");
 });
 it("blocks explicit import if no import operation is available",()=>{
  runtime.operations=new Set(["t2.exportPreview"]);
  window.history.replaceState(null,"","/?tab=import");
  render(<ExchangeHomeRoute/>);
  expect(screen.queryByTestId("entry-tab")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("Импорт недоступен");
 });
 it("keeps ordinary export default without a query or with ambiguous query",()=>{
  window.history.replaceState(null,"","/?tab=import&tab=export");
  render(<ExchangeHomeRoute/>);
  expect(screen.getByTestId("entry-tab").textContent).toBe("export");
 });
});
