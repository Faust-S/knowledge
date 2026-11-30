// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor,act} from "@testing-library/react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {useState} from "react";
import {useWorkspaceMethodAuthoring} from "../src/modules/base/features/workspace/WorkspaceMethodAuthoringControls";
import {WorkspaceMethodEditor} from "../src/modules/base/features/workspace/WorkspaceMethodEditor";
import {createWorkspaceMethodDraft,type WorkspaceMethodDraft} from "../src/modules/base/features/workspace/workspace-project-method.mjs";
import type {WorkspaceMethodAuthoringBinding} from "../src/modules/base/features/workspace/WorkspaceMethodRouteSelection";
import type {WorkspaceMethodRoutePort} from "../src/t3/workspace-method-route-port.mjs";
const ws="workspace:personal",projectId="purchase";
const original:WorkspaceMethodDraft={templateId:"method-purchase",templateRevision:"1",projectId,name:"Закупка",objective:"Сравнить",domainApplicability:["generic"],materials:[],
 steps:[{id:"analyse",name:"Сравнение",actor:"agent",instruction:"Сравнить",dependsOn:[],materialIds:[]},
 {id:"recommend",name:"Решение",actor:"human",instruction:"Выбрать",dependsOn:["analyse"],materialIds:[]}]};
const ref=(family:string,objectId:string,revision=1)=>({family,objectId,recordId:objectId+"-r"+revision,revision});
const basis={projectRef:ref("iwxa.project","project"),workRefs:[ref("iwxa.work","analyse"),ref("iwxa.work","recommend")]};
const view=(draft:WorkspaceMethodDraft=original,expected=basis,workspaceId=ws)=>({workspaceId,projectId,draft,expected,executionAuthority:false});
function fixture(){
 const authoring={openMethod:vi.fn(async()=>view()),createMethod:vi.fn(async(input:any)=>({method:view(input.draft)})),
 inspectMethodCreation:vi.fn(async(_input:any)=>({state:"COMPLETE",resumeCandidate:false,
  records:[basis.projectRef,...basis.workRefs].map(row=>({recordId:row.recordId,state:"CONFIRMED"}))})),resumeMethodCreation:vi.fn(async()=>({method:view()})),
 previewMethodRevision:vi.fn(async()=>({state:"CHANGES_PROPOSED",workspaceId:ws,projectId,baseRevisionSet:basis,counts:{create:0,revise:1,keep:1,releaseReview:0},removed:[]})),
 inspectMethodRevision:vi.fn(async(_input:any)=>({state:"PARTIAL",resumeCandidate:true})),
 applyMethodRevision:vi.fn(async(input:any)=>({method:view(input.draft,{...basis,workRefs:[basis.workRefs[0],ref("iwxa.work","recommend",2)]})}))};
 const port={authoring,listMethods:vi.fn(async(workspaceId:string)=>({workspaceId,contextEpoch:"1",methods:[{projectId,name:"Закупка",workCount:2}]}))} as unknown as WorkspaceMethodRoutePort;
 const binding:WorkspaceMethodAuthoringBinding={port,selectedProjectId:projectId,refreshSaved:vi.fn(async()=>{})};
 return {binding,authoring};
}
function Editor({binding,workspaceId=ws,show=true}:{binding?:WorkspaceMethodAuthoringBinding;workspaceId?:string;show?:boolean}){
 const [draft,setDraft]=useState(()=>structuredClone(original));
 const a=useWorkspaceMethodAuthoring({workspaceId,profileId:"personal",binding,draft,adopt:setDraft});
 return show?<>{a.recoveryBanner}<WorkspaceMethodEditor workspaceId={workspaceId} draft={draft} objects={[]} selectedObjectIds={[]} selectionNeedsReview={false}
 onChange={setDraft} authoringControls={a.controls} authoringLocked={a.locked}/></>:null;
}
afterEach(cleanup);
describe("existing Workspace method editor authoring",()=>{
 it("read only editor does not pretend to have an original writer",()=>{
  render(<Editor/>);expect(screen.queryByRole("button",{name:"Сохранить методику"})).toBeNull();
 });
 it("creates once and adopts exact saved revisions without launching a task",async()=>{
  const f=fixture();render(<Editor binding={f.binding}/>);
  fireEvent.click(screen.getByRole("button",{name:"Сохранить методику"}));
  await screen.findByText("Методика сохранена. Исходные редакции подтверждены.");
  expect(f.authoring.createMethod).toHaveBeenCalledTimes(1);
  expect(f.authoring.createMethod.mock.calls[0][0]).toMatchObject({workspaceId:ws,projectId,contextEpoch:"1",draft:original});
  expect(f.binding.refreshSaved).toHaveBeenCalledWith(projectId);
  expect(screen.getByRole("button",{name:"Сохранить изменения"})).toBeDisabled();
 });
 it("opens original selection and confirms selective revision after preview",async()=>{
  const f=fixture();render(<Editor binding={f.binding}/>);
  fireEvent.click(screen.getByRole("button",{name:"Открыть выбранную вместо черновика"}));
  await screen.findByText("Открыта сохранённая методика.");
  fireEvent.change(screen.getByLabelText("Цель работы"),{target:{value:"Сравнить условия"}});
  expect(screen.getByRole("button",{name:"Сохранить изменения"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Проверить изменения"}));
  await screen.findByTestId("method-authoring-revision-preview");
  fireEvent.click(screen.getByRole("button",{name:"Сохранить изменения"}));
  await screen.findByText("Методика сохранена. Исходные редакции подтверждены.");
  expect(f.authoring.applyMethodRevision.mock.calls[0][0]).toMatchObject({expected:basis,draft:{objective:"Сравнить условия"}});
 });
 it("lost creation acknowledgement locks editing across collapse and checks original records without replay",async()=>{
  const f=fixture();f.authoring.createMethod.mockRejectedValueOnce(Object.assign(Error("lost"),{code:"T3_METHOD_SOURCE_OUTCOME_UNKNOWN"}));
  const ui=render(<Editor binding={f.binding}/>);
  fireEvent.click(screen.getByRole("button",{name:"Сохранить методику"}));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("Цель работы")).toBeDisabled();
  ui.rerender(<Editor binding={f.binding} show={false}/>);
  ui.rerender(<Editor binding={f.binding}/>);
  expect(screen.getByRole("button",{name:"Сохранить методику"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Проверить результат сохранения"}));
  await screen.findByText("Методика сохранена. Исходные редакции подтверждены.");
  expect(f.authoring.createMethod).toHaveBeenCalledTimes(1);
  expect(f.authoring.inspectMethodCreation).toHaveBeenCalledTimes(1);
  expect(f.authoring.inspectMethodCreation.mock.calls[0][0]).toMatchObject({
   operationId:f.authoring.createMethod.mock.calls[0][0].operationId,knowledgeAt:f.authoring.createMethod.mock.calls[0][0].knowledgeAt,draft:original});
 });
 it("does not confirm recovery from a newer unrelated readback",async()=>{
  const f=fixture();f.authoring.createMethod.mockRejectedValueOnce(Error("lost"));
  f.authoring.openMethod.mockResolvedValueOnce(view(original,{...basis,projectRef:ref("iwxa.project","project",2)}));
  render(<Editor binding={f.binding}/>);
  fireEvent.click(screen.getByRole("button",{name:"Сохранить методику"}));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button",{name:"Проверить результат сохранения"}));
  await waitFor(()=>expect(f.authoring.openMethod).toHaveBeenCalledTimes(1));
  await screen.findByRole("alert");
  expect(screen.queryByText("Методика сохранена. Исходные редакции подтверждены.")).toBeNull();
  expect(f.binding.refreshSaved).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Цель работы")).toBeDisabled();
 });
 it("restores a retained exact revision after remount without automatically writing",async()=>{
  const f=fixture();
  const changed={...original,objective:"Сохранённый запрос предыдущего запуска"};
  const attempt={kind:"revision",input:{projectId,draft:changed,expected:basis,operationId:"previous-attempt",knowledgeAt:"2026-11-30T10:00:00Z"}};
  const recovery={readPendingMethod:vi.fn(async()=>({sourceWorkspaceId:ws,digest:"a".repeat(64),attempt})),
   acknowledgePendingMethod:vi.fn(async(_input:any)=>({cleared:true}))};
  const binding={...f.binding,port:{...f.binding.port,recovery}};
  render(<Editor binding={binding}/>);
  await screen.findByText(/Найден запрос сохранения с предыдущего запуска/);
  expect(f.authoring.applyMethodRevision).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Восстановить запрос вместо черновика"}));
  expect(screen.getByLabelText("Цель работы")).toHaveValue(changed.objective);
  expect(screen.getByLabelText("Цель работы")).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Проверить результат сохранения"}));
  await screen.findByRole("button",{name:"Продолжить сохранение"});
  expect(f.authoring.inspectMethodRevision.mock.calls[0][0]).toMatchObject({...attempt.input,workspaceId:ws,contextEpoch:"1"});
  expect(f.authoring.applyMethodRevision).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Продолжить сохранение"}));
  await screen.findByText("Методика сохранена. Исходные редакции подтверждены.");
  expect(f.authoring.applyMethodRevision).toHaveBeenCalledTimes(1);
  expect(f.authoring.applyMethodRevision.mock.calls[0][0]).toMatchObject(attempt.input);
  expect(recovery.acknowledgePendingMethod).toHaveBeenCalledWith({workspaceId:ws,contextEpoch:"1",projectId,operationId:"previous-attempt"});
 });
 it("blocks new writes when durable recovery cannot be read",async()=>{
  const f=fixture();
  const recovery={readPendingMethod:vi.fn(async()=>{throw Error("unavailable");}),acknowledgePendingMethod:vi.fn()};
  const binding={...f.binding,port:{...f.binding.port,recovery}};
  render(<Editor binding={binding}/>);
  await screen.findByText(/Не удалось проверить незавершённое сохранение/);
  expect(screen.getByRole("button",{name:"Сохранить методику"})).toBeDisabled();
  expect(f.authoring.createMethod).not.toHaveBeenCalled();
 });
 it("requires original no-write review and an explicit cancellation",async()=>{
  const f=fixture();
  const changed={...original,objective:"Несохранённая редакция"};
  const attempt={kind:"revision",input:{projectId,draft:changed,expected:basis,operationId:"pending-op",knowledgeAt:"2026-11-30T10:00:00Z"}};
  const recovery={readPendingMethod:vi.fn(async()=>({sourceWorkspaceId:ws,digest:"a".repeat(64),attempt})),
   acknowledgePendingMethod:vi.fn(),
   abandonPendingMethod:vi.fn(async(input:any)=>input.confirm?{cleared:true,resolution:"ABANDONED"}:{abandonCandidate:true})};
  const binding={...f.binding,port:{...f.binding.port,recovery}};
  render(<Editor binding={binding}/>);
  await screen.findByText(/Найден запрос сохранения с предыдущего запуска/);
  fireEvent.click(screen.getByRole("button",{name:"Восстановить запрос вместо черновика"}));
  expect(screen.queryByRole("button",{name:"Отменить запрос"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Проверить возможность отмены"}));
  await screen.findByRole("button",{name:"Отменить запрос"});
  expect(recovery.abandonPendingMethod).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button",{name:"Отменить запрос"}));
  await screen.findByText("Запрос отменён. Исходные записи не изменены.");
  expect(recovery.abandonPendingMethod.mock.calls.map(([input])=>input.confirm)).toEqual([false,true]);
  expect(f.authoring.applyMethodRevision).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Цель работы")).toHaveValue(original.objective);
  expect(screen.getByLabelText("Цель работы")).not.toBeDisabled();
 });
 it("keeps a partially written method locked rather than discarding its request",async()=>{
  const f=fixture(),attempt={kind:"create",input:{projectId,draft:original,operationId:"pending-op",knowledgeAt:"2026-11-30T10:00:00Z"}};
  const recovery={readPendingMethod:vi.fn(async()=>({sourceWorkspaceId:ws,digest:"a".repeat(64),attempt})),
   acknowledgePendingMethod:vi.fn(),abandonPendingMethod:vi.fn(async(_input:any)=>({abandonCandidate:false}))};
  render(<Editor binding={{...f.binding,port:{...f.binding.port,recovery}}}/>);
  await screen.findByText(/Найден запрос сохранения с предыдущего запуска/);
  fireEvent.click(screen.getByRole("button",{name:"Восстановить запрос вместо черновика"}));
  fireEvent.click(screen.getByRole("button",{name:"Проверить возможность отмены"}));
  await screen.findByText(/В истории есть записи этого запроса/);
  expect(screen.queryByRole("button",{name:"Отменить запрос"})).toBeNull();
  expect(screen.getByLabelText("Цель работы")).toBeDisabled();
  expect(recovery.abandonPendingMethod).toHaveBeenCalledTimes(1);
 });
 it("ignores late original readback from another Workspace",async()=>{
  const f=fixture();let resolve!:(value:any)=>void;
  f.authoring.createMethod.mockImplementationOnce(()=>new Promise(r=>{resolve=r}));
  const ui=render(<Editor binding={f.binding}/>);
  fireEvent.click(screen.getByRole("button",{name:"Сохранить методику"}));
  await waitFor(()=>expect(f.authoring.createMethod).toHaveBeenCalledTimes(1));
  ui.rerender(<Editor workspaceId="workspace:other"/>);
  await act(async()=>resolve({method:view()}));
  expect(f.binding.refreshSaved).not.toHaveBeenCalled();
  expect(screen.queryByText("Методика сохранена. Исходные редакции подтверждены.")).toBeNull();
 });
});

describe("method draft keyboard and accessibility route",()=>{
 it("focuses the named first field and prepares two dependent steps without a writer",()=>{
  function DraftEditor(){
   const [draft,setDraft]=useState(()=>createWorkspaceMethodDraft({allocate:p=>p+"accessibility"}));
   return <WorkspaceMethodEditor workspaceId={ws} draft={draft} objects={[]} selectedObjectIds={[]}
    selectionNeedsReview={false} onChange={setDraft}/>;
  }
  render(<DraftEditor/>);
  const name=screen.getByRole("textbox",{name:"Название проекта"});
  expect(name).toHaveFocus();
  fireEvent.change(name,{target:{value:"Supplier review"}});
  fireEvent.change(screen.getByRole("textbox",{name:"Цель работы"}),{target:{value:"Compare two offers"}});
  fireEvent.change(screen.getByRole("textbox",{name:"Название этапа"}),{target:{value:"Collect offers"}});
  fireEvent.change(screen.getByRole("textbox",{name:"Что сделать и получить"}),{target:{value:"Collect two offers"}});
  fireEvent.click(screen.getByRole("button",{name:"Добавить этап"}));
  expect(screen.getByRole("textbox",{name:"Название этапа"})).toHaveValue("");
  fireEvent.change(screen.getByRole("textbox",{name:"Название этапа"}),{target:{value:"Compare offers"}});
  fireEvent.change(screen.getByRole("textbox",{name:"Что сделать и получить"}),{target:{value:"Compare cost and lead time"}});
  fireEvent.change(screen.getByRole("combobox",{name:"Добавить предшествующий этап"}),{target:{value:"step-1"}});
  fireEvent.click(screen.getByRole("button",{name:"Проверить структуру"}));
  const preview=screen.getByTestId("workspace-method-preview");
  expect(preview).toHaveTextContent("Группа 1");
  expect(preview).toHaveTextContent("Группа 2");
  expect(preview).toHaveTextContent("Collect offers");
  expect(preview).toHaveTextContent("Compare offers");
  expect(screen.queryByRole("button",{name:"Сохранить методику"})).toBeNull();
 });
 it("does not autofocus a locked pending request editor",()=>{
  render(<WorkspaceMethodEditor workspaceId={ws} draft={original} objects={[]} selectedObjectIds={[]}
   selectionNeedsReview={false} onChange={vi.fn()} authoringLocked/>);
  const name=screen.getByRole("textbox",{name:"Название проекта"});
  expect(name).toBeDisabled();
  expect(name).not.toHaveFocus();
 });
});
