// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor,act} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {useWorkspaceMethodSelection} from "../src/modules/base/features/workspace/WorkspaceMethodRouteSelection";
import type {WorkspaceMethodRoutePort,WorkspaceMethodRouteSelection} from "../src/t3/workspace-method-route-port.mjs";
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
function Route({port,workspaceId=ws}:{port:WorkspaceMethodRoutePort|null;workspaceId?:string}){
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
