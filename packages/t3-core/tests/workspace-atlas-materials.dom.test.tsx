// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor,act,within} from "@testing-library/react";
import {readFileSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {afterEach,expect,it,vi} from "vitest";
import {WorkspaceAtlasMaterials} from "../src/modules/base/features/workspace/WorkspaceAtlasMaterials";
import {AtlasMaterialResultView} from "../src/modules/base/features/workspace/AtlasMaterialResultView";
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

function materialPreview(operation:string,value:Record<string,unknown>,projection:Record<string,unknown>={kind:"FULL"}):AtlasMaterialPreview{
 return {...preview,operation,originalText:"IWXA - original verified calculation.\n\n"+JSON.stringify({
  owner:"iwxa.atlas",workspace_id:"personal",operation,source:{revision:preview.atlasRevision},
  mode:"VERIFIED_NATIVE_HEAD_CALCULATION",nativeHeadRechecked:true,readOnly:true,status:"CALCULATED",
  acceptanceConfirmed:false,liveNativeHead:false,value,projection})};
}
it("shows the actual saved project rows and original calculation, without saving again or invoking a model",async()=>{
 const f=fixture(),source={objectId:preview.objectId,receiptId:preview.receiptId,sha256:preview.sha256};
 const opened={...materialPreview("project.inspect",{name:"Цех Север",status:"active",startDate:"2026-12-01",
  dueDate:null,work:{total:3,offset:0,rows:[{id:"w1",title:"Монтаж",state:"todo",estimateDays:0,durationUnit:"working_days",
  actualStartDate:null,actualFinishDate:null,dueDate:"2026-12-20"}],nextOffset:1}}),
  state:"ALREADY_SAVED" as const,requiresConfirmation:false};
 f.writers.previewAtlasMaterial.mockResolvedValueOnce(opened);
 const list=vi.fn(async()=>({workspaceId:ws,offset:0,total:1,catalogDigest:"d".repeat(64),
  materials:[{source,title:preview.title,savedAt:"2026-12-05T09:00:00Z"}]}));
 const port={...f.port,methodCatalogAvailable:false as const,atlasSavedMaterials:{listAtlasSavedMaterials:list}};
 render(<WorkspaceAtlasMaterials port={port} {...scope}/>);
 fireEvent.click(screen.getByRole("button",{name:"Открыть сохранённые материалы"}));
 fireEvent.change(await screen.findByLabelText("Сохранённый материал Atlas"),{target:{value:source.objectId}});
 fireEvent.click(screen.getByRole("button",{name:"Открыть материал"}));
 await screen.findByText("Расчёт сохранён в исходной Workspace.");
 expect(screen.getByRole("region",{name:"Содержание расчёта Atlas"})).toBeTruthy();
 expect(screen.getByRole("heading",{name:"Цех Север"})).toBeTruthy();
 expect(screen.getByText("Монтаж")).toBeTruthy();
 expect(screen.getByText("0 раб. дн.")).toBeTruthy();
 expect(screen.getByText("В материале 1 из 3; начало выборки: 1. Показаны только сохранённые строки.")).toBeTruthy();
 expect(screen.getByText("20.12.2026")).toBeTruthy();
 expect(screen.getAllByText("Нет данных").length).toBeGreaterThan(0);
 expect(screen.getByText((_text,element)=>element?.tagName==='PRE'&&element.textContent===opened.originalText)).toBeTruthy();
 expect(f.writers.saveAtlasMaterial).not.toHaveBeenCalled();
 expect(f.writers.recoverAtlasMaterial).toHaveBeenCalledTimes(1);
});
it("rejects calculation text from another revision before displaying or writing it",async()=>{
 const f=fixture(),opened=materialPreview("project.inspect",{name:"Другой проект"});
 f.writers.previewAtlasMaterial.mockResolvedValueOnce({...opened,originalText:opened.originalText!.replace('"revision":"12"','"revision":"13"')});
 render(<WorkspaceAtlasMaterials port={f.port} {...scope}/>);
 fireEvent.click(screen.getByText("Материалы Atlas"));
 fireEvent.click(screen.getByText("Выбрать расчёт из задачи"));
 fireEvent.change(await screen.findByLabelText("Задача с расчётом Atlas"),{target:{value:selected.taskId}});
 fireEvent.change(await screen.findByLabelText("Квитанция расчёта Atlas"),{target:{value:selected.receiptId}});
 fireEvent.click(screen.getByText("Проверить исходный расчёт"));
 await screen.findByRole("alert");
 expect(screen.queryByText("Другой проект")).toBeNull();
 expect(screen.queryByText("Сохранить в материалы методики")).toBeNull();
 expect(f.writers.saveAtlasMaterial).not.toHaveBeenCalled();
});
it("represents all seven original calculation operations, including absent forecasts and resource tradeoffs",()=>{
 const scenarios=[
  ["portfolio.schedule",{totals:{projects:2,dated:1,deadlineRisks:1,unknown:1},offset:0,total:2,rows:[{name:"Проект А",projectedFinish:"2026-12-20",deadlineSlipDays:3}],warning:"Исходное ограничение графика"}, "Проект А","20.12.2026"],
  ["portfolio.resources",{totals:{assignees:1},rows:[{label:"Бригада",capacityPct:80,overloadDays:0,unavailableDays:2}]},"Бригада","80%"],
  ["project.inspect",{name:"Проект",work:{total:1,offset:0,rows:[{title:"Изготовление",state:"todo",estimateDays:6,durationUnit:"elapsed_days"}]}},"Изготовление","6 кал. дн."],
  ["project.forecast",{projectName:"Прогноз",available:false,asOf:"2026-12-05",finish:null,deadlineSlipDays:null,globalIssues:["Не введён остаток"],rows:[{title:"Работа без остатка",remainingDays:null}]},"Работа без остатка","Не рассчитан"],
  ["project.recovery",{beforeFinish:"2026-12-20",options:[{title:"Вариант А",valid:true,afterFinish:"2026-12-17",advanceDays:3,remainingSlip:0}],combined:{title:"Совместный вариант",valid:false,reason:"Нет допустимого решения"}},"Совместный вариант","Нет допустимого решения"],
  ["resource.inspect",{resourceLabel:"Ресурс",current:{overloadDays:3},participants:[{title:"Работа",projectName:"Проект Б",allocationPct:50,reserveDays:0}]},"Проект Б","50%"],
  ["resource.compare",{resourceLabel:"Ресурс",baseline:{current:{overloadDays:4}},options:[{title:"Перенос",valid:true,classification:"TRADEOFF",source:{before:{overloadDays:4},after:{overloadDays:1}},assessment:{conflictedWorkBefore:3,conflictedWorkAfter:2}}]},"Перенос","4 → 1"]
 ] as const;
 for(const [operation,value,first,second] of scenarios){
  const p=materialPreview(operation,value as unknown as Record<string,unknown>,operation==="resource.compare"?{kind:"RESOURCE_OPTIONS_SUMMARY"}:{kind:"FULL"});
  const {unmount}=render(<AtlasMaterialResultView preview={p}/>);
  expect(screen.getByText(first)).toBeTruthy();expect(screen.getByText(second)).toBeTruthy();
  if(operation==="resource.compare")expect(screen.getByText(/Сохранена сводка вариантов/)).toBeTruthy();
  if(operation==="project.forecast")expect(screen.getByText("Не введён остаток")).toBeTruthy();
  unmount();
 }
});

/* Exact adapter outputs from the existing original Atlas archive/native
 * fixture witness. Ordinary T3-only tests retain the above standalone cases;
 * the joint source qualification supplies the file and requires all 14. */
type ActualRow=Record<string,unknown>;
type ActualAtlasResponse={operation:string;mode:string;source:{revision:string};value:ActualRow;projection:{kind:string}};
const originalFixture=process.env.IWXA_ATLAS_MATERIAL_VIEW_FIXTURE;
const originalFixtureProof=process.env.IWXA_ATLAS_MATERIAL_VIEW_PROOF;
const object=(value:unknown):ActualRow=>value&&typeof value==="object"&&!Array.isArray(value)?value as ActualRow:{};
const records=(value:unknown):ActualRow[]=>Array.isArray(value)?value.map(object):[];
const shown=(value:unknown):string=>value===null||value===undefined||value===""?"Нет данных":typeof value==="boolean"?(value?"Да":"Нет"):String(value);
const shownDate=(value:unknown)=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value.split("-").reverse().join("."):shown(value);
const shownDays=(value:unknown)=>typeof value==="number"?String(value)+" дн.":shown(value);
const shownPercent=(value:unknown)=>typeof value==="number"?String(value)+"%":shown(value);
const originalOperations=["portfolio.schedule","portfolio.resources","project.inspect","project.forecast","project.recovery","resource.inspect","resource.compare"];
const originalModes=["VERIFIED_ARCHIVE_CALCULATION","VERIFIED_NATIVE_HEAD_CALCULATION"];
function expectedOriginalRows(d:ActualAtlasResponse):{rows:ActualRow[];labelIndex:number;label:(r:ActualRow)=>string;measureIndex:number;measure:(r:ActualRow)=>string}{
 const v=d.value;
 switch(d.operation){
 case "portfolio.schedule":return {rows:records(v.rows),labelIndex:0,label:r=>shown(r.name??r.id),measureIndex:2,measure:r=>shownDate(r.projectedFinish)};
 case "portfolio.resources":return {rows:records(v.rows),labelIndex:0,label:r=>shown(r.label??r.id),measureIndex:1,measure:r=>shownPercent(r.capacityPct)};
 case "project.inspect":return {rows:records(object(v.work).rows),labelIndex:0,label:r=>shown(r.title??r.id),measureIndex:2,
  measure:r=>typeof r.estimateDays==="number"?String(r.estimateDays)+(r.durationUnit==="working_days"?" раб. дн.":" кал. дн."):"Нет данных"};
 case "project.forecast":return {rows:records(v.rows),labelIndex:0,label:r=>shown(r.title??r.id),measureIndex:1,measure:r=>shownDays(r.remainingDays)};
 case "project.recovery":return {rows:[...records(v.options),...(v.combined&&typeof v.combined==="object"?[object(v.combined)]:[])],
  labelIndex:0,label:r=>shown(r.title??r.id),measureIndex:2,measure:r=>shownDate(r.afterFinish)};
 case "resource.inspect":return {rows:records(v.participants),labelIndex:1,label:r=>shown(r.title??r.workId),measureIndex:2,measure:r=>shownPercent(r.allocationPct)};
 case "resource.compare":return {rows:records(v.options),labelIndex:0,label:r=>shown(r.title??r.id),measureIndex:2,
  measure:r=>shown(object(object(r.source).before).overloadDays)+" → "+shown(object(object(r.source).after).overloadDays)};
 default:throw Error("Unexpected original Atlas operation");
 }
}
it.skipIf(!originalFixture&&!originalFixtureProof)("renders all seven actual original Atlas calculations from both verified source routes",()=>{
 if(!originalFixture)throw Error("Original Atlas fixture is required for qualification");
 const fixtureBytes=readFileSync(originalFixture);
 const actual=JSON.parse(fixtureBytes.toString("utf8")) as ActualAtlasResponse[];
 expect(actual).toHaveLength(14);
 expect(actual.map(d=>d.operation+":"+d.mode).sort()).toEqual(originalOperations.flatMap(op=>originalModes.map(mode=>op+":"+mode)).sort());
 let verified=0;
 for(const d of actual){
  const p={...preview,operation:d.operation,atlasRevision:d.source.revision,
   originalText:"IWXA - adapter calculation fixture.\n\n"+JSON.stringify(d)};
  const {unmount}=render(<AtlasMaterialResultView preview={p}/>);
  const region=screen.getByRole("region",{name:"Содержание расчёта Atlas"});
  const table=within(region).getByRole("table");
  const actualRows=within(table).getAllByRole("row").slice(1);
  const expected=expectedOriginalRows(d);
  expect(expected.rows.length).toBeGreaterThan(0);
  expect(actualRows).toHaveLength(expected.rows.length);
  expected.rows.forEach((row,i)=>{
   const cells=within(actualRows[i]).getAllByRole("cell");
   expect(cells[expected.labelIndex].textContent).toBe(expected.label(row));
   expect(cells[expected.measureIndex].textContent).toBe(expected.measure(row));
  });
  const original=within(region).getByText((_text,element)=>element?.tagName==="PRE"&&element.textContent===p.originalText);
  expect(original).toBeTruthy();
  if(d.operation==="resource.compare"){
   expect(d.projection.kind).toBe("RESOURCE_OPTIONS_SUMMARY");
   expect(within(region).getByText(/Сохранена сводка вариантов/)).toBeTruthy();
  }
  unmount();
  verified++;
 }
 expect(verified).toBe(14);
 // The private joint qualification checks this exclusive proof after the
 // normal Vitest process exits successfully. It does not depend on the
 // configured JSON reporter destination or silently skipped tests.
 if(originalFixtureProof){
  writeFileSync(originalFixtureProof,JSON.stringify({
   schema:"ATLAS_MATERIAL_VIEW_PROOF_V1",verified,
   fixtureSha256:createHash("sha256").update(fixtureBytes).digest("hex")
  }),{encoding:"utf8",flag:"wx"});
 }
});
