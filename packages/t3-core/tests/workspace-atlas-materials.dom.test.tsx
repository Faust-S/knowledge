// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor,act} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {WorkspaceAtlasMaterials} from "../src/modules/base/features/workspace/WorkspaceAtlasMaterials";
import type {WorkspaceMethodRoutePort,AtlasMaterialReceipt,AtlasMaterialPreview} from "../src/t3/workspace-method-route-port.mjs";
const ws="workspace:personal",scope={workspaceId:ws,contextEpoch:"1"};
const selected={taskId:"TASK-atlas",snapshotId:"CSN-atlas",sourcePath:"attachments/01-tool-read-TRR-atlas.txt",
 sha256:"a".repeat(64),receiptId:"TRR-atlas"};
const preview:AtlasMaterialPreview={workspaceId:ws,state:"READY_TO_SAVE",objectId:"atlas-material:"+"b".repeat(64),
 title:"Atlas. Состояние проекта",receiptId:selected.receiptId,sha256:selected.sha256,
 atlasRevision:"12",operation:"project.inspect",candidateDigest:"c".repeat(64),currentPlanClaimed:false,requiresConfirmation:true};
const receipt:AtlasMaterialReceipt={workspaceId:ws,state:"SAVED",objectId:preview.objectId,revision:1,originalKernelReadback:true,
 receiptId:selected.receiptId,sha256:selected.sha256,currentPlanClaimed:false};
function fixture(){
 const readers={listAtlasMaterialTasks:vi.fn(async()=>({workspaceId:ws,tasks:[{taskId:selected.taskId,title:"Проверка проекта"}]})),
  listAcceptedAtlasMaterials:vi.fn(async()=>({workspaceId:ws,taskId:selected.taskId,materials:[selected]}))};
 const writers={previewAtlasMaterial:vi.fn(async()=>preview),saveAtlasMaterial:vi.fn(async()=>receipt),recoverAtlasMaterial:vi.fn(async()=>receipt)};
 return {readers,writers,port:{atlasMaterials:writers,atlasTaskMaterials:readers} as unknown as WorkspaceMethodRoutePort};
}
async function select(){
 fireEvent.click(screen.getByText("Материалы Atlas"));
 fireEvent.click(screen.getByText("Выбрать расчёт из задачи"));
 fireEvent.change(await screen.findByLabelText("Задача с расчётом Atlas"),{target:{value:selected.taskId}});
 fireEvent.change(await screen.findByLabelText("Квитанция расчёта Atlas"),{target:{value:selected.receiptId}});
 fireEvent.click(screen.getByText("Проверить исходный расчёт"));
 await screen.findByText("Редакция Atlas: 12");
}
afterEach(cleanup);
it("requires exact original preview before confirmed save, not a new task or calculation",async()=>{
 const f=fixture();render(<WorkspaceAtlasMaterials port={f.port} {...scope}/>);
 await select();
 expect(f.writers.previewAtlasMaterial).toHaveBeenCalledWith({...scope,acceptedSource:selected});
 expect(f.writers.saveAtlasMaterial).not.toHaveBeenCalled();
 fireEvent.click(screen.getByText("Сохранить в материалы методики"));
 await screen.findByText("Расчёт сохранён в исходной Workspace.");
 expect(f.writers.saveAtlasMaterial).toHaveBeenCalledWith({...scope,acceptedSource:selected,
  expectedCandidateDigest:preview.candidateDigest,confirm:true});
 expect(f.writers.saveAtlasMaterial).toHaveBeenCalledTimes(1);
});
it("lost save reply permits only original recovery, no automatic write retry",async()=>{
 const f=fixture();f.writers.saveAtlasMaterial.mockRejectedValueOnce(Error("lost"));
 render(<WorkspaceAtlasMaterials port={f.port} {...scope}/>);
 await select();fireEvent.click(screen.getByText("Сохранить в материалы методики"));
 await screen.findByText("Сохранение не подтверждено. Проверьте исходную запись, не повторяйте сохранение.");
 expect(screen.queryByText("Сохранить в материалы методики")).toBeNull();
 fireEvent.click(screen.getByText("Проверить сохранённый материал"));
 await screen.findByText("Расчёт сохранён в исходной Workspace.");
 expect(f.writers.saveAtlasMaterial).toHaveBeenCalledTimes(1);
 expect(f.writers.recoverAtlasMaterial).toHaveBeenCalledWith({...scope,acceptedSource:selected});
});
it("discards a stale accepted-task reply after Workspace scope changes",async()=>{
 const f=fixture();let finish!:(value:Awaited<ReturnType<typeof f.readers.listAtlasMaterialTasks>>)=>void;
 f.readers.listAtlasMaterialTasks.mockImplementationOnce(()=>new Promise(r=>{finish=r;}));
 const {rerender}=render(<WorkspaceAtlasMaterials port={f.port} {...scope}/>);
 fireEvent.click(screen.getByText("Материалы Atlas"));fireEvent.click(screen.getByText("Выбрать расчёт из задачи"));
 rerender(<WorkspaceAtlasMaterials port={f.port} workspaceId="workspace:other" contextEpoch="2"/>);
 await act(async()=>finish({workspaceId:ws,tasks:[{taskId:selected.taskId,title:"Старая задача"}]}));
 await waitFor(()=>expect(screen.queryByText("Старая задача")).toBeNull());
 expect(screen.queryByText("Сохранить в материалы методики")).toBeNull();
});

it("saves a completed Graph step directly without selecting or creating a Task",async()=>{
 const f=fixture(),graph={executionId:"atlas-exec",graphId:"atlas-chain",graphDigest:"d".repeat(64)};
 const graphSource={executionId:graph.executionId,nodeId:"calculate",graphDigest:graph.graphDigest,artifactDigest:"e".repeat(64)};
 const listGraphs=vi.fn(async()=>({workspaceId:ws,executions:[graph]}));
 const listMaterials=vi.fn(async()=>({workspaceId:ws,executionId:graph.executionId,graphDigest:graph.graphDigest,materials:[graphSource]}));
 const port={...f.port,atlasGraphMaterials:{listAtlasMaterialGraphs:listGraphs,listAtlasGraphMaterials:listMaterials}};
 render(<WorkspaceAtlasMaterials port={port} {...scope}/>);
 fireEvent.click(screen.getByText("Материалы Atlas"));
 fireEvent.click(screen.getByText("Из цепочки"));
 fireEvent.click(screen.getByText("Выбрать расчёт из цепочки"));
 fireEvent.change(await screen.findByLabelText("Сохранённая цепочка Atlas"),{target:{value:graph.executionId}});
 fireEvent.change(await screen.findByLabelText("Завершённый шаг Atlas"),{target:{value:graphSource.nodeId}});
 fireEvent.click(screen.getByText("Проверить исходный расчёт"));
 await screen.findByText("Редакция Atlas: 12");
 expect(f.writers.previewAtlasMaterial).toHaveBeenCalledWith({...scope,graphSource});
 expect(f.readers.listAtlasMaterialTasks).not.toHaveBeenCalled();
 expect(f.writers.saveAtlasMaterial).not.toHaveBeenCalled();
 fireEvent.click(screen.getByText("Сохранить в материалы методики"));
 await screen.findByText("Расчёт сохранён в исходной Workspace.");
 expect(f.writers.saveAtlasMaterial).toHaveBeenCalledWith({...scope,graphSource,
  expectedCandidateDigest:preview.candidateDigest,confirm:true});
});

it("exposes stable material controls on both fresh and cold mounts and recovers without another write",async()=>{
 const f=fixture(),graph={executionId:"atlas-cold-exec",graphId:"atlas-cold-chain",graphDigest:"d".repeat(64)};
 const graphSource={executionId:graph.executionId,nodeId:"calculate",graphDigest:graph.graphDigest,artifactDigest:"e".repeat(64)};
 const listGraphs=vi.fn(async()=>({workspaceId:ws,executions:[graph]}));
 const listMaterials=vi.fn(async()=>({workspaceId:ws,executionId:graph.executionId,graphDigest:graph.graphDigest,materials:[graphSource]}));
 const port={...f.port,methodCatalogAvailable:false as const,atlasGraphMaterials:{listAtlasMaterialGraphs:listGraphs,listAtlasGraphMaterials:listMaterials}};
 const chooseGraph=async()=>{
  const panel=screen.getByRole("region",{name:"Материалы Atlas"});
  expect(panel.querySelector("details")).toBeNull();
  expect(screen.getByRole("button",{name:"Из цепочки"})).toBeVisible();
  expect(screen.getByRole("button",{name:"Из принятой задачи"})).toBeVisible();
  fireEvent.click(screen.getByRole("button",{name:"Из цепочки"}));
  fireEvent.click(screen.getByRole("button",{name:"Выбрать расчёт из цепочки"}));
  fireEvent.change(await screen.findByLabelText("Сохранённая цепочка Atlas"),{target:{value:graph.executionId}});
  fireEvent.change(await screen.findByLabelText("Завершённый шаг Atlas"),{target:{value:graphSource.nodeId}});
  fireEvent.click(screen.getByRole("button",{name:"Проверить исходный расчёт"}));
  await screen.findByText("Редакция Atlas: 12");
 };
 const first=render(<WorkspaceAtlasMaterials port={port} {...scope}/>);
 await chooseGraph();
 fireEvent.click(screen.getByRole("button",{name:"Сохранить в Workspace"}));
 await screen.findByText("Расчёт сохранён в исходной Workspace.");
 expect(f.writers.saveAtlasMaterial).toHaveBeenCalledTimes(1);
 first.unmount();
 const coldScope={...scope,contextEpoch:"2"};
 f.writers.previewAtlasMaterial.mockResolvedValueOnce({...preview,state:"ALREADY_SAVED",requiresConfirmation:false});
 render(<WorkspaceAtlasMaterials port={{...port}} {...coldScope}/>);
 expect(f.writers.recoverAtlasMaterial).not.toHaveBeenCalled();
 await chooseGraph();
 expect(f.writers.previewAtlasMaterial).toHaveBeenLastCalledWith({...coldScope,graphSource});
 expect(screen.queryByRole("button",{name:"Сохранить в Workspace"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Проверить сохранённый материал"}));
 await screen.findByText("Расчёт сохранён в исходной Workspace.");
 expect(screen.getByText(receipt.objectId+" · редакция 1")).toBeVisible();
 expect(f.writers.recoverAtlasMaterial).toHaveBeenCalledWith({...coldScope,graphSource});
 expect(f.writers.saveAtlasMaterial).toHaveBeenCalledTimes(1);
 expect(f.readers.listAtlasMaterialTasks).not.toHaveBeenCalled();
 expect(listGraphs).toHaveBeenCalledTimes(2);
 expect(listMaterials).toHaveBeenCalledTimes(2);
});

it("reuses only a confirmed saved Atlas material in the ordinary Agent editor and reconciles a lost reply",async()=>{
 const f=fixture();
 const ready={kind:"ATLAS_MATERIAL",workspaceId:ws,objectId:receipt.objectId,receiptId:receipt.receiptId,
  candidateDigest:preview.candidateDigest,agentWorkspaceId:"personal",draftDigest:"e".repeat(64),
  state:"DRAFT_ALREADY_PRESENT",draftSaved:true,taskCreated:false,executionPerformed:false,modelInvoked:false} as const;
 const create=vi.fn().mockResolvedValueOnce({...ready,state:"DRAFT_OCCUPIED",draftSaved:false,draftDigest:null})
  .mockRejectedValueOnce(Error("lost"));
 const recover=vi.fn(async()=>ready);
 const port={...f.port,atlasMaterialDrafts:{createAtlasMaterialDraft:create,recoverAtlasMaterialDraft:recover}};
 render(<WorkspaceAtlasMaterials port={port} {...scope}/>);
 await select();
 expect(screen.queryByRole("button",{name:"Подготовить задачу Agent"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Сохранить в материалы методики"}));
 await screen.findByText("Расчёт сохранён в исходной Workspace.");
 fireEvent.click(screen.getByRole("button",{name:"Подготовить задачу Agent"}));
 await screen.findByText("Редактор Agent уже занят или изменился. Сохраните свою работу. Исходный черновик не заменён.");
 const request={...scope,acceptedSource:selected,expectedCandidateDigest:preview.candidateDigest,expectedObjectId:receipt.objectId};
 expect(create).toHaveBeenCalledWith({...request,confirm:true});
 fireEvent.click(screen.getByRole("button",{name:"Подготовить задачу Agent"}));
 await screen.findByRole("button",{name:"Проверить черновик задачи"});
 expect(screen.queryByRole("button",{name:"Подготовить задачу Agent"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Проверить черновик задачи"}));
 await screen.findByText("Черновик задачи сохранён. Вернитесь в Agent, уточните вопрос и выберите доступную модель. Задача ещё не запущена.");
 expect(recover).toHaveBeenCalledWith(request);
 expect(create).toHaveBeenCalledTimes(2);
 expect(f.writers.saveAtlasMaterial).toHaveBeenCalledTimes(1);
});

it("opens the saved material directly without loading old tasks or graphs, and never saves it again",async()=>{
 const f=fixture(),source={objectId:preview.objectId,receiptId:preview.receiptId,sha256:preview.sha256};
 const row={source,title:preview.title,savedAt:"2026-12-05T09:00:00Z"};
 const page={workspaceId:ws,offset:0,total:1,catalogDigest:"d".repeat(64),materials:[row]};
 const list=vi.fn(async()=>page);
 f.writers.previewAtlasMaterial.mockResolvedValueOnce({...preview,state:"ALREADY_SAVED",requiresConfirmation:false});
 const port={...f.port,methodCatalogAvailable:false as const,atlasSavedMaterials:{listAtlasSavedMaterials:list}};
 render(<WorkspaceAtlasMaterials port={port} {...scope}/>);
 expect(screen.getByRole("button",{name:"Сохранённые материалы"})).toHaveAttribute("aria-pressed","true");
 fireEvent.click(screen.getByRole("button",{name:"Открыть сохранённые материалы"}));
 fireEvent.change(await screen.findByLabelText("Сохранённый материал Atlas"),{target:{value:source.objectId}});
 fireEvent.click(screen.getByRole("button",{name:"Открыть материал"}));
 await screen.findByText("Расчёт сохранён в исходной Workspace.");
 expect(list).toHaveBeenCalledWith({...scope,offset:0});
 expect(f.writers.previewAtlasMaterial).toHaveBeenCalledWith({...scope,savedSource:source});
 expect(f.writers.recoverAtlasMaterial).toHaveBeenCalledWith({...scope,savedSource:source});
 expect(f.writers.saveAtlasMaterial).not.toHaveBeenCalled();
 expect(f.readers.listAtlasMaterialTasks).not.toHaveBeenCalled();
 expect(screen.queryByRole("button",{name:"Сохранить в Workspace"})).toBeNull();
});
it("navigates bounded pages of saved materials using the original journal digest",async()=>{
 const f=fixture(),rows=Array.from({length:51},(_,i)=>({source:{objectId:"atlas-material:"+i.toString(16).padStart(64,"0"),
  receiptId:"TRR-atlas-"+i,sha256:"a".repeat(64)},title:"Atlas. Состояние проекта",savedAt:"2026-12-05T09:00:00Z"}));
 const initial={workspaceId:ws,offset:0,total:51,catalogDigest:"e".repeat(64),materials:rows.slice(0,50)};
 const list=vi.fn().mockResolvedValueOnce(initial).mockResolvedValueOnce({...initial,offset:50,materials:rows.slice(50)});
 const port={...f.port,methodCatalogAvailable:false as const,atlasSavedMaterials:{listAtlasSavedMaterials:list}};
 render(<WorkspaceAtlasMaterials port={port} {...scope}/>);
 fireEvent.click(screen.getByRole("button",{name:"Открыть сохранённые материалы"}));
 await screen.findByText("Материалы 1–50 из 51");
 fireEvent.click(screen.getByRole("button",{name:"Следующая страница"}));
 await screen.findByText("Материалы 51–51 из 51");
 expect(list).toHaveBeenLastCalledWith({...scope,offset:50,expectedCatalogDigest:initial.catalogDigest});
 expect(screen.getByRole("button",{name:"Следующая страница"})).toBeDisabled();
});
