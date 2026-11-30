// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import {createHash,webcrypto} from "node:crypto";
import {CompanyWorkspaceReadback} from "@/modules/exchange/features/packages/CompanyWorkspaceReadback";
import type {KernelFacade} from "@/workspace-contract";

const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
const ws="workspace:factory",org="org:factory",person="person:manager";
function fixture(n:number,workspace=ws){
  const submissionId=n.toString(16).padStart(32,"0");
  const agentTaskId="TASK-CHAT-"+sha(submissionId).slice(0,24),resultId="RES-"+n;
  const objective="Производственное решение "+n;
  const objectiveSha256=sha(objective),sources:{packageSha256:string;previewDigest:string}[]=[];
  const acceptedResultText=JSON.stringify({schema:"IWXA_T3_COMPANY_ACCEPTED_RESULT/1",
    origin:{agent_task_id:agentTaskId,agent_result_id:resultId,review_id:"REV-"+n,
      accepted_artifact_id:"ACC-"+n,agent_result_sha256:"a".repeat(64),accepted_artifact_sha256:"b".repeat(64)},
    accepted_result:{task_id:agentTaskId,result_id:resultId,summary:"Подготовлен план "+n,
      claims:[{text:"Дефицит материала "+n,basis:"assumption",evidence_refs:[]}],
      uncertainties:["Не подтверждён срок "+n],draft_artifacts:["План закупки "+n],action_candidates:[]},
    human_review:{review_id:"REV-"+n,result_ref:{ref_id:resultId},decision:"approve_draft",result_digest:"a".repeat(64)},
    accepted_artifact:{accepted_artifact_id:"ACC-"+n,result_ref:{ref_id:resultId},acceptance_kind:"HUMAN_ACCEPTED_DRAFT",artifact_digest:"b".repeat(64)}});
  const text=JSON.stringify({schema:"IWXA_T3_MANAGEMENT_ANALYSIS_DOCUMENT/1",organizationId:org,workspaceId:workspace,
    personId:person,submissionId,agentTaskId,objectiveSha256,objective,resultId,sources,acceptedResultText});
  const token=sha(JSON.stringify([org,workspace,person,submissionId])),objectId="company:analysis:"+token;
  const identity={organizationId:org,workspaceId:workspace,personId:person,submissionId,agentTaskId,objectiveSha256,resultId};
  const contentSha256=sha(text),schema="IWXA_T3_MANAGEMENT_ANALYSIS_RECORD/1";
  return {objective,text,row:{workspace_id:workspace,object_id:objectId,schema_id:"iwxa.t3.management-analysis",
      schema_version:"1.0.0",revision:1,deleted:false,deleted_at:null,
      data:{schema,...identity,contentSha256,sourceCount:0,title:objective,mimeType:"application/json",text}},
    event:{workspace_id:workspace,object_id:objectId,event_id:"event:analysis:"+n,revision:1,idempotency_key:token,
      event_type:"iwxa.company.management-analysis.published",payload:{schema,objectId,...identity,contentSha256}}};
}
function kernel(items:ReturnType<typeof fixture>[],workspace=ws){
  const summary={workspace_id:workspace,deleted_at:null,updated_at:"2026-11-30T10:00:00.000Z"};
  return {sessionInfo:{contract_version:"1.3.0"},hasOperation:(op:string)=>["t1.getWorkspace","t1.listObjects","t1.listEventsSince"].includes(op),
    listWorkspaces:async()=>[summary],getWorkspace:async()=>summary,listObjects:async()=>items.map(x=>x.row),
    listEventsSince:async()=>items.map(x=>x.event)} as unknown as KernelFacade;
}
const refresh=()=>fireEvent.click(screen.getByRole("button",{name:"Прочитать рабочие записи"}));
beforeEach(()=>vi.stubGlobal("crypto",webcrypto));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe("original company Workspace management document presentation",()=>{
  it("reads the complete actual Object/Event and opens the accepted analysis without making a new decision",async()=>{
    const item=fixture(1);
    render(<CompanyWorkspaceReadback kernel={kernel([item])} workspaceId={ws}/>);
    refresh();
    const section=await screen.findByRole("region",{name:"Собственная работа руководителей"});
    expect(screen.getByText("Подтверждены рабочие записи: 0")).toBeTruthy();
    expect(within(section).getByText(/Документов: 1/)).toBeTruthy();
    expect(screen.queryByTestId("management-analysis-detail")).toBeNull();
    fireEvent.click(within(section).getByRole("button",{name:item.objective}));
    expect(screen.getByText("Подготовлен план 1")).toBeTruthy();
    expect(screen.getByText("Дефицит материала 1")).toBeTruthy();
    expect(screen.getByText("(предположение)")).toBeTruthy();
    expect(screen.getByText("Не подтверждён срок 1")).toBeTruthy();
    expect(screen.getByText("План закупки 1")).toBeTruthy();
    expect(screen.getByTestId("management-analysis-detail").querySelector("pre")?.textContent).toBe(item.text);
  });
  it("opens all 14 management documents through independent pagination, then resets after refresh",async()=>{
    const items=Array.from({length:14},(_,i)=>fixture(i+1)).sort((a,b)=>a.row.object_id.localeCompare(b.row.object_id));
    render(<CompanyWorkspaceReadback kernel={kernel(items)} workspaceId={ws}/>);
    refresh();
    await screen.findByRole("button",{name:items[0].objective});
    expect(screen.queryByRole("button",{name:items[13].objective})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Следующая страница управленческих документов"}));
    fireEvent.click(screen.getByRole("button",{name:items[13].objective}));
    expect(screen.getByTestId("management-analysis-detail").querySelector("pre")?.textContent).toBe(items[13].text);
    expect((screen.getByRole("button",{name:"Следующая страница управленческих документов"}) as HTMLButtonElement).disabled).toBe(true);
    refresh();
    await screen.findByRole("button",{name:items[0].objective});
    expect(screen.queryByTestId("management-analysis-detail")).toBeNull();
    expect(screen.queryByRole("button",{name:items[13].objective})).toBeNull();
  });
  it("removes the old selected document on workspace change and refuses a modified original document",async()=>{
    const item=fixture(1),foreign=fixture(2,"workspace:second");
    const {rerender}=render(<CompanyWorkspaceReadback kernel={kernel([item])} workspaceId={ws}/>);
    refresh();
    fireEvent.click(await screen.findByRole("button",{name:item.objective}));
    expect(screen.getByTestId("management-analysis-detail")).toBeTruthy();
    foreign.row.data.text+=" ";
    rerender(<CompanyWorkspaceReadback kernel={kernel([foreign],"workspace:second")} workspaceId="workspace:second"/>);
    expect(screen.queryByTestId("management-analysis-detail")).toBeNull();
    expect(screen.queryByRole("button",{name:item.objective})).toBeNull();
    refresh();
    await waitFor(()=>expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.queryByRole("button",{name:foreign.objective})).toBeNull();
  });
});
