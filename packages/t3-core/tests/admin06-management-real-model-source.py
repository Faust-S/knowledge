"""Real local model + original Agent Core management work source witness.

This intentionally reuses the existing Agent AnalysisPort SOURCE TEST fixture
for organizational admission and employee evidence. It is not a native
signed-holder, Kernel write, installed GUI or real human acceptance proof.
Only the existing Core, scheduler, local inference, review artifact and
publication source bytes are exercised with a genuine local model.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import sys

HEX = re.compile(r"[0-9a-f]{64}\Z")
MODEL = "qwen3:0.6b"
ENDPOINT = "http://127.0.0.1:11434"
OBJECTIVE = (
    "Проанализируй производственный отчёт сотрудника. Определи отклонение "
    "от плана, причины и необходимые уточнения. Подготовь проект действий "
    "руководителя на следующую смену. Не считай неподтверждённые поставки "
    "фактом и не утверждай исполнение действий. Краткая записка руководителю, "
    "до 150 слов: отклонение, неопределённость и три следующих действия."
)
REPORT = [
    "Смена 30 ноября. Заказ М-241, партия кронштейнов. План 80 годных "
    "деталей, фактически предъявлено ОТК 61, принято 58, три на доработке. ",
    "Простой станка 45 минут из-за отсутствия заготовок. Остаток 12 "
    "заготовок. Поступление следующей партии обещано, но срок не "
    "подтверждён. Нужны подтверждение снабжения и план завершения 22 деталей."
]
ASSIGNMENT = "Проверить выпуск и остаток заготовок по заказу М-241."
SUBMISSION = "8c9e03b567044712a3790214ed2c784b"


def require(value, code):
    if not value:
        raise AssertionError(code)


def file_sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def open_core(root, agent_root):
    from runtime.daily_driver_engine import DailyDriverEngine
    config = root / "source-qualification-config.json"
    if not config.exists():
        profile = json.loads((agent_root / "config" / "daily-driver.example.json").read_text(encoding="utf-8"))
        profile["slots"]["model"]["active_provider"] = "OLLAMA_LOCAL_V1"
        profile["instance_root"] = str(root / "instance")
        # Preserve the original product generation budget. Thinking and
        # answer tokens share num_predict; 512 was not a valid full report.
        with config.open("x", encoding="utf-8") as out:
            json.dump(profile, out, ensure_ascii=False, sort_keys=True)
    saved = json.loads(config.read_text(encoding="utf-8"))
    require(saved["slots"]["model"]["active_provider"] == "OLLAMA_LOCAL_V1" and
            Path(saved["instance_root"]).resolve() == (root / "instance").resolve() and
            saved["defaults"]["max_output_tokens"] == 4096,
            "ADMIN06_MODEL_CONFIG_CHANGED")
    print('ADMIN06_MODEL_PHASE=CORE_OPEN', flush=True)
    engine = DailyDriverEngine(config)
    require(engine.ui_preferences().get("t3_enabled") is True, "ADMIN06_T3_MODE_REQUIRED")
    print('ADMIN06_MODEL_PHASE=CONNECT_LOCAL_SOURCE', flush=True)
    if engine.local_ai.selection.get("source_confirmed") is not True:
        engine.local_ai_connect_source("USER_LOOPBACK_ENDPOINT", endpoint=ENDPOINT, confirmed=True)
    print('ADMIN06_MODEL_PHASE=SELECT_LOCAL_WEIGHTS', flush=True)
    observed = engine.local_ai.status()
    rows = [r for r in observed.get("local_models", []) if r.get("name") == MODEL and
            HEX.fullmatch(str(r.get("digest", "")))]
    require(len(rows) == 1 and observed.get("daemon_ready") is True, "ADMIN06_REAL_MODEL_REQUIRED")
    digest = rows[0]["digest"]
    if (engine.local_ai.selection.get("name") != MODEL or
            engine.local_ai.selection.get("digest") != digest):
        engine.local_ai_select_model(name=MODEL, digest=digest,
                                     mode="USER_SELECTED_LOCAL", confirmed=True)
    ready = engine.local_ai.status()
    require(ready.get("ready_for_activation") is True and ready.get("selected_model") == MODEL and
            ready.get("selected_identity_matches") is True and
            engine.registry.current_binding("model")["provider_id"] == "OLLAMA_LOCAL_V1",
            "ADMIN06_LOCAL_MODEL_BINDING_REQUIRED")
    return engine, digest


def fixture(epoch):
    from test_agent067_management_analysis import AnalysisPort, ROW, SCOPE
    port = AnalysisPort()
    port.epoch = epoch
    port.parts = list(REPORT)
    port.change = lambda row, _n: row.update({"taskText": ASSIGNMENT})
    scope = {**SCOPE, "contextEpoch": epoch}
    request = {**scope, "submissionId": SUBMISSION, "objective": OBJECTIVE,
               "sources": [dict(ROW)], "confirmed": True}
    return port, scope, request


def execute(engine, digest, root, port, scope, request):
    from runtime.t3_management_analysis import (start, catalog, preview_publication,
                                                publication_source, sha)
    from runtime.t3_original_employee_port import CorporateT3Error
    require(catalog(port, engine)["total"] == 0, "ADMIN06_TEST_ROOT_NOT_FRESH")
    print('ADMIN06_MODEL_PHASE=MANAGEMENT_ADMISSION', flush=True)
    ack = start(port, engine, request)
    task = ack["taskId"]
    require(ack["accepted"] is True and ack["sources"] == request["sources"] and
            ack["companyWorkspaceWritten"] is False, "ADMIN06_MANAGEMENT_ADMISSION_REQUIRED")
    select = {**scope, "submissionId": SUBMISSION, "taskId": task,
              "objectiveSha256": sha(OBJECTIVE)}
    try:
        preview_publication(port, engine, select)
    except CorporateT3Error as exc:
        require(str(exc) == "T3_MANAGEMENT_ANALYSIS_PUBLICATION_ACCEPTED_RESULT_REQUIRED",
                "ADMIN06_PRE_REVIEW_WRONG_REFUSAL")
    else:
        raise AssertionError("ADMIN06_PRE_REVIEW_PUBLICATION_NOT_BLOCKED")
    print('ADMIN06_MODEL_PHASE=ACTUAL_INFERENCE', flush=True)
    runs = engine.automation_run_due(limit=1)
    require(runs.get("claimed") == 1 and len(runs.get("results", [])) == 1,
            "ADMIN06_ONE_MODEL_JOB_REQUIRED")
    run = runs["results"][0]
    if run.get("status") != "SUCCEEDED":
        # Only bounded scheduler failure codes, never prompt/response/source.
        saved = run.get("run") or {}
        code = saved.get("error_code") or saved.get("failure_code") or run.get("error")
        print("ADMIN06_MODEL_JOB_FAILURE_CLASS", code if isinstance(code, str) and
              re.fullmatch(r"[A-Za-z0-9_]{2,100}", code) else "UNCLASSIFIED")
        # Preserve a bounded failure witness; a length stop is NOT a Result.
        if code == "ollama_output_truncated":
            detail = engine.task_detail(task)
            require(detail["status"] == "awaiting_result" and not detail.get("summary"),
                    "ADMIN06_TRUNCATED_RESULT_WRONGLY_IMPORTED")
            print("ADMIN06_TRUNCATED_OUTPUT_NOT_IMPORTED=PASS")
        raise AssertionError("ADMIN06_MODEL_JOB_FAILED")
    detail = engine.task_detail(task)
    require(detail.get("status") == "result_imported" and
            detail.get("local_document_mode") is True and
            detail.get("provider", {}).get("id") == "OLLAMA_LOCAL_V1" and
            detail.get("provider", {}).get("model") == MODEL and
            bool(detail.get("summary", "").strip()) and detail.get("performed_external_actions") is False,
            "ADMIN06_REAL_MANAGEMENT_RESULT_REQUIRED")
    # Start admission, scheduler preflight and final provider preflight.
    # The existing fixture returns two pages of one complete source per gate.
    require(len(port.admissions) == 3 and port.page_calls == 3 * len(REPORT) and
            all(row["objectiveSha256"] == select["objectiveSha256"] and
                row["sources"] == request["sources"] for row in port.admissions),
            "ADMIN06_SOURCE_RECHECK_AT_INFERENCE_REQUIRED")
    record_id = run["result"]["run_record_id"]
    require(isinstance(record_id, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,120}", record_id),
            "ADMIN06_MODEL_RECORD_ID_INVALID")
    path = engine.work_root / "daily-driver-runs" / (record_id + ".json")
    record = json.loads(path.read_text(encoding="utf-8"))
    require(record["task_id"] == task and record["provider_id"] == "OLLAMA_LOCAL_V1" and
            record["model"] == MODEL and record.get("usage", {}).get("finish_reason") == "stop" and
            all(HEX.fullmatch(str(record[k])) for k in
                ("raw_response_digest", "context_projection_digest", "normalized_result_digest")),
            "ADMIN06_REAL_MODEL_RECORD_REQUIRED")
    print("ADMIN06_ORIGINAL_MANAGEMENT_PREFLIGHTS=3")
    print("ADMIN06_REAL_CORE_MANAGEMENT_INFERENCE_PASS")
    # Explicit source-test Human Review, not a claim of a GUI human action.
    print('ADMIN06_MODEL_PHASE=REVIEW_AND_PUBLICATION_SOURCE', flush=True)
    engine.review(task, "approve")
    accepted = engine.task_detail(task)
    require(accepted["status"] == "closed" and
            accepted["review_decision"]["decision"] == "approve_draft" and
            HEX.fullmatch(accepted.get("accepted_artifact_digest", "")),
            "ADMIN06_CORE_REVIEW_REQUIRED")
    preview = preview_publication(port, engine, select)
    source = publication_source(port, engine, preview["selection"])
    require(preview["publicationPerformed"] is False and preview["requiresExplicitConfirm"] is True and
            source["humanAccepted"] is True and source["originalCoreReadback"] is True and
            sha(source["text"]) == source["contentSha256"],
            "ADMIN06_ACCEPTED_PUBLICATION_SOURCE_REQUIRED")
    document = json.loads(source["text"])
    envelope = json.loads(document["acceptedResultText"])
    require(document["agentTaskId"] == task and document["sources"] == request["sources"] and
            envelope["accepted_result"]["summary"] == accepted["summary"] and
            envelope["human_review"]["decision"] == "approve_draft",
            "ADMIN06_ACCEPTED_MODEL_DOCUMENT_CHANGED")
    proof = {"taskId": task, "modelDigest": digest, "objectiveSha256": select["objectiveSha256"],
             "resultId": document["resultId"], "contentSha256": source["contentSha256"],
             "acceptedDigest": accepted["accepted_artifact_digest"], "runRecordId": record_id,
             "runRecordSha256": file_sha(path)}
    with (root / "proof.json").open("x", encoding="utf-8") as out:
        json.dump(proof, out, sort_keys=True)
    print("ADMIN06_REAL_CORE_REVIEW_AND_PUBLICATION_SOURCE_PASS")


def cold(engine, digest, root, port, scope):
    from runtime.t3_management_analysis import catalog, open_existing, preview_publication, publication_source
    proof = json.loads((root / "proof.json").read_text(encoding="utf-8"))
    require(digest == proof["modelDigest"], "ADMIN06_COLD_MODEL_IDENTITY_CHANGED")
    records = engine.work_root / "daily-driver-runs"
    before = {p.name: file_sha(p) for p in records.glob("*.json")}
    require(before.get(proof["runRecordId"] + ".json") == proof["runRecordSha256"],
            "ADMIN06_COLD_MODEL_RUN_RECORD_CHANGED")
    engine.workspace_select("personal")
    page = catalog(port, engine)
    require(page["total"] == 1 and page["rows"][0]["humanAccepted"] is True,
            "ADMIN06_COLD_ACCEPTED_CATALOG_REQUIRED")
    select = {**scope, "submissionId": SUBMISSION, "taskId": proof["taskId"],
              "objectiveSha256": proof["objectiveSha256"]}
    reopened = open_existing(port, engine, select)
    require(reopened["executionStarted"] is False and reopened["resultId"] == proof["resultId"] and
            reopened["humanAccepted"] is True, "ADMIN06_COLD_OPEN_CHANGED")
    preview = preview_publication(port, engine, select)
    source = publication_source(port, engine, preview["selection"])
    detail = engine.task_detail(proof["taskId"])
    require(source["contentSha256"] == proof["contentSha256"] and
            detail["accepted_artifact_digest"] == proof["acceptedDigest"] and
            before == {p.name: file_sha(p) for p in records.glob("*.json")} and
            len(port.admissions) == 0, "ADMIN06_COLD_REOPEN_REPLAY_OR_CHANGED")
    # Optional local bridge to the existing original Kernel qualification.
    # This is not an export/authority operation. It carries only the exact
    # cold-read Core callback and the original selection on this disposable
    # runner. No artifact upload, reconstructed JSON, or public log content.
    if os.environ.get("ADMIN06_RETAIN_COLD_SOURCE") == "1":
        bridge = {"schema": "ADMIN06_SOURCE_TEST_COLD_BRIDGE/1",
                  "selection": preview["selection"], "source": source,
                  "proof": proof, "authorityFixture": True}
        require(bridge["selection"]["contentSha256"] == proof["contentSha256"],
                "ADMIN06_COLD_BRIDGE_DIGEST_CHANGED")
        with (root / "cold-publication-source.json").open("x", encoding="utf-8") as out:
            json.dump(bridge, out, ensure_ascii=False, sort_keys=True)
        print("ADMIN06_COLD_SOURCE_BRIDGE_READY")
    print("ADMIN06_REAL_CORE_MANAGEMENT_COLD_NO_REPLAY_PASS")


def main():
    phase = sys.argv[1]
    require(phase in ("execute", "cold"), "ADMIN06_MODEL_PHASE_INVALID")
    root = Path(os.environ["ADMIN06_MODEL_PROOF_ROOT"]).resolve()
    root.mkdir(parents=True, exist_ok=True)
    agent = Path(os.environ["ADMIN06_AGENT_ROOT"]).resolve()
    engine, digest = open_core(root, agent)
    port, scope, request = fixture(2 if phase == "execute" else 3)
    # Source-test boundary only: use the EXISTING test fixture for authority.
    # The scheduler, model adapter, filesystem, Task and Result remain real.
    engine.corporate_t3 = port
    try:
        if phase == "execute":
            execute(engine, digest, root, port, scope, request)
        else:
            cold(engine, digest, root, port, scope)
    finally:
        port.close()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # CI retains the detailed output only in its disposable local log.
        # Do not emit private Task content or a stack in public job output.
        msg = str(exc)
        # Only known fixed product codes or this witness's bounded codes.
        # A private model error or response body is never published.
        allowed = {"ollama_version_unsupported", "ollama_protocol_incompatible",
                   "ollama_not_running", "ollama_inventory_invalid",
                   "ollama_internal_error", "ollama_model_catalog_changed",
                   "ollama_binding_save_failed", "ollama_private_endpoint_invalid",
                   "explicit_ollama_source_confirmation_required", "ollama_model_not_ready_for_inference",
                   "interactive_submission_model_not_selected", "work_area_local_sources_forbidden",
                   "interactive_model_binding_changed", "t3_company_complete_result_invalid"}
        code = msg if (msg in allowed or re.fullmatch(
            r"(?:ADMIN06|T3)_[A-Z0-9_]{2,120}", msg)) else "UNCLASSIFIED"
        print("ADMIN06_MODEL_WITNESS_FAILURE", code, type(exc).__name__)
        raise SystemExit(1)
