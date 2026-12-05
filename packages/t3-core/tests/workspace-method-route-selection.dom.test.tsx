// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor,act} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {useWorkspaceMethodSelection} from "../src/modules/base/features/workspace/WorkspaceMethodRouteSelection";
import {deferWorkspaceMethodRoutePort,type WorkspaceMethodRouteSource,type WorkspaceMethodRoutePort,type WorkspaceMethodRouteSelection} from "../src/t3/workspace-method-route-port.mjs";
const ws="workspace:personal",projectId="purchase";
const ref=(family:string,objectId:string)=>({family,objectId,recordId:objectId+"-r1",revision:1});
const selection={workspaceId:ws,projectId,contextEpoch:"1",personal:true,
 expected:{projectRef:ref("iwxa.project","project"),workRefs:[ref("iwxa.work","analyse"),ref("iwxa.work","recommend")]},
 stages:[{stepId:"analyse",name:"Сравнение",actor:"agent"},{stepId:"recommend",name:"Рекомендация",actor:"agent"}],
 tasks:[{taskId:"TASK-first",title:"Сравнить предложения"},{taskId:"TASK-last",title:"Рекомендовать поставщика"}]} as WorkspaceMethodRouteSelection;
function fixture(){
 const port={listMethods:vi.fn(async(workspaceId:string)=>({workspaceId,contextEpoch:"1",methods:[{projectId,name:"Закупка",workCount:2}]})),
 selectMethod:vi.fn(async()=>selection),reader:{overview:vi.fn()}} as unknown as WorkspaceMethodRoutePort;
 return port;
}
function Route({port,workspaceId=ws}:{port:WorkspaceMethodRouteSource|null;workspaceId?:string}){
 const method=useWorkspaceMethodSelection(port,workspaceId);
 return <>{method.control}<output data-testid="selection">{JSON.stringify(method.binding?.personalResultSelections??null)}</output></>;
}
afterEach(cleanup);
describe("ordinary Workspace method selection",()=>{
 it("opens saved methodology and explicitly associates distinct accepted Tasks",async()=>{
  const port=fixture();render(<Route port={port}/>);
  fireEvent.click(screen.getByRole("button",{name:"Открыть методики"}));
  await screen.findByRole("option",{name:"Закупка (2)"});
  fireEvent.change(screen.getByLabelText("Проект"),{target:{value:projectId}});
  const first=await screen.findByLabelText("Принятая задача: Сравнение");
  const last=screen.getByLabelText("Принятая задача: Рекомендация");
  fireEvent.change(first,{target:{value:"TASK-first"}});
  expect(screen.getByTestId("selection").textContent).toBe('[{"stepId":"analyse","taskId":"TASK-first"}]');
  expect(Array.from((last as HTMLSelectElement).options).some(o=>o.value==="TASK-first")).toBe(false);
  fireEvent.change(last,{target:{value:"TASK-last"}});
  expect(screen.getByTestId("selection").textContent).toContain("TASK-last");
  fireEvent.click(screen.getByRole("button",{name:"Обновить задачи и методику"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Обновить задачи и методику"})).not.toBeDisabled());
  expect(screen.getByTestId("selection").textContent).toContain("TASK-first");
 });
 it("does not show previous Workspace or late result after switching",async()=>{
  let resolve!:(value:Awaited<ReturnType<WorkspaceMethodRoutePort["listMethods"]>>)=>void;
  const port=fixture();
  vi.mocked(port.listMethods).mockImplementation(()=>new Promise(r=>{resolve=r;}));
  const {rerender}=render(<Route port={port}/>);
  fireEvent.click(screen.getByRole("button",{name:"Открыть методики"}));
  rerender(<Route port={null} workspaceId="workspace:other"/>);
  await act(async()=>resolve({workspaceId:ws,contextEpoch:"1",methods:[{projectId,name:"Old",workCount:2}]}));
  expect(screen.queryByText("Old (2)")).toBeNull();
  expect(screen.queryByRole("button",{name:"Открыть методики"})).toBeNull();
  expect(screen.getByTestId("selection").textContent).toBe("null");
 });
});

describe("signed first-run Workflow availability",()=>{
 it("does not observe native availability before the real Workspace route is mounted",async()=>{
  const f=fixture(),request=vi.fn(async(verb:string,input:any)=>{
   if(verb==="available")return {available:true,methods:["overview","inspect","previewHandoff","previewContinuation","recoverContinuation","createPersonalDraft"]};
   return f.listMethods(input.workspaceId);
  });
  const source=deferWorkspaceMethodRoutePort(request);
  expect(request).not.toHaveBeenCalled();
  const {rerender}=render(<Route port={source} workspaceId=""/>);
  expect(request).not.toHaveBeenCalled();
  rerender(<Route port={source} workspaceId={ws}/>);
  await screen.findByRole("button",{name:"Открыть методики"});
  expect(request).toHaveBeenCalledWith("available",{});
  fireEvent.click(screen.getByRole("button",{name:"Открыть методики"}));
  await screen.findByRole("option",{name:"Закупка (2)"});
  expect(f.listMethods).toHaveBeenCalledWith(ws);
 });
 it("ignores a late available owner after Workspace/source selection changes",async()=>{
  let finish!:(value:unknown)=>void;
  const source=deferWorkspaceMethodRoutePort(()=>new Promise(resolve=>{finish=resolve}));
  const {rerender}=render(<Route port={source}/>);
  rerender(<Route port={null} workspaceId="workspace:other"/>);
  await act(async()=>finish({available:true,methods:["overview","inspect","previewHandoff","previewContinuation","recoverContinuation"]}));
  expect(screen.queryByRole("button",{name:"Открыть методики"})).toBeNull();
 });
 it("only reports methods advertised by the original owner and permits explicit connection retry",async()=>{
  const request=vi.fn().mockRejectedValueOnce(Object.assign(Error("lost"),{code:"T3_METHOD_ROUTE_CONTEXT_CHANGED"}))
   .mockResolvedValueOnce({available:true,methods:["overview","inspect","previewHandoff","previewContinuation","recoverContinuation"]});
  const source=deferWorkspaceMethodRoutePort(request);
  render(<Route port={source}/>);
  fireEvent.click(await screen.findByRole("button",{name:"Проверить подключение методик"}));
  await screen.findByRole("button",{name:"Открыть методики"});
  expect(request).toHaveBeenCalledTimes(2);
 });
});

describe("native method connection feedback",()=>{
 const readMethods=["overview","inspect","previewHandoff","previewContinuation","recoverContinuation"];
 it("shows pending connection and distinguishes unavailable from empty catalog",async()=>{
  let finish!:(value:unknown)=>void;
  const request=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
   .mockResolvedValueOnce({available:true,methods:readMethods});
  const source=deferWorkspaceMethodRoutePort(request);
  render(<Route port={source}/>);
  expect(screen.getByText("Проверяем подключение методик…")).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Открыть методики"})).toBeNull();
  await act(async()=>finish({available:false}));
  expect(screen.getByText("Методики недоступны в текущей рабочей области. Сохранённые методики не загружены.")).toBeTruthy();
  expect(screen.queryByText("В этой рабочей области ещё нет сохранённых методик.")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Проверить подключение методик"}));
  await screen.findByRole("button",{name:"Открыть методики"});
  expect(screen.getByText("Сохранение методик недоступно. Сохранённые методики можно открывать.")).toBeTruthy();
  expect(request.mock.calls.map(call=>call[0])).toEqual(["available","available"]);
 });
 it("does not display a previous native status on changing to an ordinary unsigned route",async()=>{
  const source=deferWorkspaceMethodRoutePort(async()=>({available:false}));
  const {rerender}=render(<Route port={source}/>);
  await screen.findByRole("button",{name:"Проверить подключение методик"});
  rerender(<Route port={null} workspaceId="workspace:ordinary"/>);
  expect(screen.queryByLabelText("Методики проектов")).toBeNull();
  expect(screen.queryByRole("button",{name:"Проверить подключение методик"})).toBeNull();
 });
 it("does not label the writer as unavailable when the original port advertises authoring",()=>{
  const port={...fixture(),authoring:{}} as unknown as WorkspaceMethodRoutePort;
  render(<Route port={port}/>);
  expect(screen.getByRole("button",{name:"Открыть методики"})).toBeTruthy();
  expect(screen.queryByText("Сохранение методик недоступно. Сохранённые методики можно открывать.")).toBeNull();
 });
});

describe("stable original Atlas material route without protected history",()=>{
 it("offers material actions without falsely opening an empty method catalogue",async()=>{
  const request=vi.fn(async(verb:string,input:any)=>{
   if(verb==="available")return {available:true,methods:[],methodCatalogAvailable:false,
    materialScope:{workspaceId:ws,contextEpoch:"1"},
    atlasMaterials:["previewAtlasMaterial","saveAtlasMaterial","recoverAtlasMaterial"],
    atlasGraphMaterials:["listAtlasMaterialGraphs","listAtlasGraphMaterials"]};
   if(verb==="listAtlasMaterialGraphs")return {workspaceId:ws,executions:[]};
   throw Error("unexpected");
  });
  render(<Route port={deferWorkspaceMethodRoutePort(request)}/>);
  expect(await screen.findByText("Методики недоступны в текущей поставке T3. Сохранённые методики не загружены.")).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Открыть методики"})).toBeNull();
  expect(screen.queryByText("В этой рабочей области ещё нет сохранённых методик.")).toBeNull();
  const materialPanel=screen.getByRole("region",{name:"Материалы Atlas"});
  expect(materialPanel.querySelector("details")).toBeNull();
  expect(screen.getByRole("button",{name:"Выбрать расчёт из цепочки"})).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:"Выбрать расчёт из цепочки"}));
  await screen.findByText("Среди последних цепочек нет завершённых расчётов Atlas этой рабочей области.");
  expect(request).toHaveBeenCalledWith("listAtlasMaterialGraphs",{workspaceId:ws,contextEpoch:"1"});
  expect(request.mock.calls.map(c=>c[0])).not.toContain("listMethods");
 });
});
