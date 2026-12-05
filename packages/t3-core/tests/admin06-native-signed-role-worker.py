"""Source-level Windows qualification: actual original Agent IPC receives
one Task signed by an independently enrolled department manager.
Optional attachment uses the actual original Host and T2 session in a Node
platform witness. Optional real-model execution uses the original Agent Core.
No seat bypass or installed GUI claim.
All public evidence is bounded; the exact expected Task is local only.
"""
import hashlib
from contextlib import redirect_stdout
import json
import os
from pathlib import Path
import re
import sys
from runtime.t3_original_employee_port import CorporateT3Error, OriginalEmployeePort

MODEL = os.environ.get("ADMIN06_NATIVE_REAL_MODEL_NAME", "qwen3:0.6b")
ENDPOINT = "http://127.0.0.1:11434"
HEX = re.compile(r"[a-f0-9]{64}\Z")
KEYS = ("organizationId", "workspaceId", "executorId", "taskId",
        "taskRevisionId", "packageSha256")

def require(ok, code):
    if not ok:
        raise AssertionError(code)

_phase = "BOOTSTRAP"

def phase(name):
    global _phase
    _phase = name

def select_signed_task(port, expected):
    selected = port.call("select", {"context": "ORGANIZATION"})
    require(selected.get("context") == "ORGANIZATION",
            "ADMIN06_NATIVE_WORKER_SCOPE_REQUIRED")
    port.call("select_task", {"taskId": expected["taskId"]})
    actual = port.task()
    require(all(actual[k] == expected[k] for k in KEYS) and
            actual["task"] == expected["task"], "ADMIN06_NATIVE_WORKER_TASK_CHANGED")
    return actual


def open_real_core(root, agent):
    """Use exactly the existing Core-owned employee port and result reader."""
    from runtime.daily_driver_engine import DailyDriverEngine
    require(MODEL in ("qwen3:0.6b", "qwen3:1.7b"), "ADMIN06_NATIVE_REAL_MODEL_NAME_INVALID")
    root.mkdir(parents=True, exist_ok=True)
    config = root / "qualification-config.json"
    if not config.exists():
        profile = json.loads((agent / "config" / "daily-driver.example.json").read_text(encoding="utf-8"))
        profile["slots"]["model"]["active_provider"] = "OLLAMA_LOCAL_V1"
        profile["instance_root"] = str(root / "instance")
        with config.open("x", encoding="utf-8") as out:
            json.dump(profile, out, ensure_ascii=False, sort_keys=True)
    saved = json.loads(config.read_text(encoding="utf-8"))
    require(saved["slots"]["model"]["active_provider"] == "OLLAMA_LOCAL_V1" and
            saved["defaults"]["max_output_tokens"] == 4096 and
            Path(saved["instance_root"]).resolve() == (root / "instance").resolve(),
            "ADMIN06_NATIVE_REAL_CORE_CONFIG_CHANGED")
    # A source-test connection before Core construction separates a dead
    # runner-local server from a binding/state failure inside DailyDriver.
    from adapters.http_util import json_request
    phase("REAL_LOCAL_MODEL_PRE_CORE_HTTP_VERSION")
    _, _, version = json_request(ENDPOINT + "/api/version", method="GET",
                                  timeout=2.0, allow_insecure_http=True)
    require(version.get("version") == "0.34.1", "ADMIN06_NATIVE_MODEL_PRE_CORE_VERSION_CHANGED")
    phase("REAL_CORE_OPEN")
    engine = DailyDriverEngine(config)
    try:
        require(engine.ui_preferences().get("t3_enabled") is True and
                engine.corporate_t3.worker.resolve() ==
                (agent / "runtime" / "t3_original_employee_worker.mjs").resolve() and
                engine.instance.resolve() == (root / "instance").resolve(),
                "ADMIN06_NATIVE_REAL_CORE_OWNER_CHANGED")
        # Distinguish the actual HTTP transport, user source selection,
        # inventory and exact provider binding. Never log prompts, config,
        # response bodies, paths, exception arguments or environment values.
        phase("REAL_LOCAL_MODEL_HTTP_VERSION")
        _, _, version = json_request(ENDPOINT + "/api/version", method="GET",
                                      timeout=2.0, allow_insecure_http=True)
        require(version.get("version") == "0.34.1", "ADMIN06_NATIVE_MODEL_VERSION_CHANGED")
        phase("REAL_LOCAL_MODEL_HTTP_TAGS")
        _, _, tags = json_request(ENDPOINT + "/api/tags", method="GET",
                                   timeout=2.0, allow_insecure_http=True)
        digest = os.environ.get("ADMIN06_NATIVE_REAL_MODEL_DIGEST", "")
        require(HEX.fullmatch(digest) is not None and
                sum(r.get("name") == MODEL and r.get("digest") == digest
                    for r in tags.get("models", [])) == 1,
                "ADMIN06_NATIVE_MODEL_DIRECT_CATALOG_REQUIRED")
        phase("REAL_LOCAL_MODEL_CONNECT_SOURCE")
        if engine.local_ai.selection.get("source_confirmed") is not True:
            engine.local_ai_connect_source("USER_LOOPBACK_ENDPOINT", endpoint=ENDPOINT, confirmed=True)
        phase("REAL_LOCAL_MODEL_SOURCE_READBACK")
        observed = engine.local_ai.status()
        require(observed.get("runtime_endpoint") == ENDPOINT and
                observed.get("source_confirmed") is True and
                observed.get("model_source") == "USER_LOOPBACK_ENDPOINT",
                "ADMIN06_NATIVE_REAL_MODEL_SOURCE_CHANGED")
        require(HEX.fullmatch(digest) is not None and observed.get("daemon_ready") is True and
                sum(r.get("name") == MODEL and r.get("digest") == digest
                    for r in observed.get("local_models", [])) == 1,
                "ADMIN06_NATIVE_REAL_MODEL_WEIGHTS_REQUIRED")
        phase("REAL_LOCAL_MODEL_SELECT_WEIGHTS")
        if (engine.local_ai.selection.get("name") != MODEL or
                engine.local_ai.selection.get("digest") != digest):
            engine.local_ai_select_model(name=MODEL, digest=digest,
                                         mode="USER_SELECTED_LOCAL", confirmed=True)
        phase("REAL_LOCAL_MODEL_ACTIVATION_READBACK")
        ready = engine.local_ai.status()
        require(ready.get("ready_for_activation") is True and
                ready.get("selected_model") == MODEL and
                ready.get("selected_identity_matches") is True and
                engine.registry.current_binding("model")["provider_id"] == "OLLAMA_LOCAL_V1",
                "ADMIN06_NATIVE_REAL_MODEL_BINDING_REQUIRED")
        return engine, digest
    except Exception:
        engine.corporate_t3.close()
        raise

def run_records(engine):
    return {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
            for p in (engine.work_root / "daily-driver-runs").glob("*.json")}

def execute_signed_model(port, engine, expected, submission, model_digest, proof_root, ack):
    task_id = ack["task_id"]
    require(task_id == "TASK-CHAT-" + hashlib.sha256(submission.encode("ascii")).hexdigest()[:24] and
            port.recover_agent_task(engine).get("agentTaskId") == task_id,
            "ADMIN06_NATIVE_REAL_JOB_BINDING_CHANGED")
    before_runs = run_records(engine)
    require(not before_runs, "ADMIN06_NATIVE_REAL_CORE_NOT_FRESH")
    phase("REAL_SIGNED_TASK_INFERENCE")
    runs = engine.automation_run_due(limit=1)
    require(runs.get("claimed") == 1 and len(runs.get("results", [])) == 1,
            "ADMIN06_NATIVE_REAL_ONE_JOB_REQUIRED")
    run = runs["results"][0]
    if run.get("status") != "SUCCEEDED":
        stored = run.get("run") or {}
        code = stored.get("error_code") or stored.get("failure_code") or run.get("error")
        code = code if isinstance(code, str) and re.fullmatch(r"[A-Za-z0-9_]{2,100}", code) else "UNCLASSIFIED"
        raise AssertionError("ADMIN06_NATIVE_REAL_MODEL_JOB_" + code.upper())
    detail = engine.task_detail(task_id)
    require(detail.get("status") == "result_imported" and
            detail.get("provider", {}).get("id") == "OLLAMA_LOCAL_V1" and
            detail.get("provider", {}).get("model") == MODEL and
            bool(detail.get("summary", "").strip()) and
            detail.get("performed_external_actions") is False,
            "ADMIN06_NATIVE_REAL_RESULT_REQUIRED")
    record_id = run["result"]["run_record_id"]
    require(isinstance(record_id, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,120}", record_id),
            "ADMIN06_NATIVE_REAL_RUN_ID_INVALID")
    path = engine.work_root / "daily-driver-runs" / (record_id + ".json")
    record = json.loads(path.read_text(encoding="utf-8"))
    after_runs = run_records(engine)
    require(len(after_runs) == 1 and record["task_id"] == task_id and
            record["provider_id"] == "OLLAMA_LOCAL_V1" and record["model"] == MODEL and
            record.get("usage", {}).get("finish_reason") == "stop" and
            all(HEX.fullmatch(str(record[k])) for k in
                ("raw_response_digest", "context_projection_digest", "normalized_result_digest")),
            "ADMIN06_NATIVE_REAL_INFERENCE_RECORD_REQUIRED")
    phase("BEFORE_HUMAN_REVIEW")
    try:
        port.company_projection(engine, task_id)
    except CorporateT3Error as exc:
        require(str(exc) == "T3_COMPANY_ACCEPTED_RESULT_REQUIRED",
                "ADMIN06_NATIVE_REAL_PREREVIEW_WRONG_DENIAL")
    else:
        raise AssertionError("ADMIN06_NATIVE_REAL_UNREVIEWED_RESULT_ALLOWED")
    # This is an explicit source-test review decision, not a human GUI claim.
    # Check the actual full model output includes the requested numeric facts
    # before allowing the scripted review. No generated bytes are edited.
    # Only generated, Core-verified Result fields: never count the original
    # objective, signed binding or scheduler metadata as model output.
    checked = json.dumps({k: detail[k] for k in (
        "summary", "claims", "uncertainties", "draft_artifacts")},
        ensure_ascii=False).lower()
    phase("REAL_RESULT_FACT_CHECK")
    facts = {"PLAN_REMAINDER": bool(re.search(r"(?<!\d)22(?!\d)", checked)),
             "STOCK_REMAINDER": bool(re.search(r"(?<!\d)12(?!\d)", checked)),
             "SUPPLY_UNCERTAINTY": bool(re.search(r"не\s+подтверж|неизвест|уточн|неопредел", checked))}
    missing = [name for name, present in facts.items() if not present]
    require(not missing, "ADMIN06_NATIVE_REAL_FACTS_MISSING_" + "_".join(missing))
    phase("ORIGINAL_CORE_HUMAN_REVIEW")
    reviewed = engine.review(task_id, "approve")
    company = reviewed.get("companyWorkspace") or {}
    require(reviewed.get("status") == "closed" and
            reviewed.get("decision") == "approve_draft" and
            company.get("state") == "COMPANY_ORIGINAL_COMMITTED" and
            company.get("originalKernelReadback") is True and
            company.get("originalTaskKernelReadback") is True and
            company.get("deliveredToCompany") is False,
            "ADMIN06_NATIVE_REAL_REVIEW_PERSIST_REQUIRED")
    phase("ACCEPTED_RESULT_EXACT_READBACK")
    projection = port.company_projection(engine, task_id)
    accepted = engine.task_detail(task_id)
    result_id = projection["result_id"]
    text = projection["text"]
    envelope = json.loads(text)
    origin = envelope["origin"]
    readback = port.readback_company_result(engine, task_id)
    require(readback.get("state") == "COMPANY_ORIGINAL_COMMITTED" and
            readback.get("originalKernelReadback") is True and
            readback.get("deliveredToCompany") is False and
            envelope["schema"] == "IWXA_T3_COMPANY_ACCEPTED_RESULT/1" and
            origin["agent_task_id"] == task_id and origin["agent_result_id"] == result_id and
            origin["accepted_artifact_sha256"] == accepted["accepted_artifact_digest"] and
            envelope["accepted_result"]["summary"] == detail["summary"] and
            envelope["accepted_result"]["performed_external_actions"] is False and
            envelope["human_review"]["decision"] == "approve_draft" and
            envelope["accepted_artifact"]["acceptance_kind"] == "HUMAN_ACCEPTED_DRAFT" and
            company["artifactSha256"] == hashlib.sha256(text.encode("utf-8")).hexdigest(),
            "ADMIN06_NATIVE_REAL_RESULT_SOURCE_CHANGED")
    phase("ORIGINAL_SIGNED_RESULT_CARRIER")
    carrier = port.call("prepare_workspace_transfer", {
        "taskId": expected["taskId"], "taskRevisionId": expected["taskRevisionId"],
        "artifactId": result_id, "confirmed": True}, consequential=True)
    require(carrier.get("state") == "SIGNED_RESULT_READY_IN_WORKSPACE" and
            carrier.get("originalKernelReadback") is True and
            carrier.get("originalSenderTransferVerified") is True and
            carrier.get("deliveredToCompany") is False and
            carrier.get("managementDecisionReceived") is False and
            carrier.get("artifactId") == result_id and
            carrier.get("taskRevisionId") == expected["taskRevisionId"] and
            all(HEX.fullmatch(str(carrier.get(k, ""))) for k in ("packageSha256", "resultRevisionId")),
            "ADMIN06_NATIVE_REAL_SIGNED_CARRIER_REQUIRED")
    proof = {"agentTaskId": task_id, "resultId": result_id, "modelDigest": model_digest,
             "resultObjectId": company["originalObjectId"],
             "resultSha256": company["artifactSha256"],
             "acceptedDigest": accepted["accepted_artifact_digest"],
             "carrierSha256": carrier["packageSha256"],
             "resultRevisionId": carrier["resultRevisionId"], "runRecords": after_runs}
    with (proof_root / "real-core-proof.json").open("x", encoding="utf-8") as out:
        json.dump(proof, out, sort_keys=True)
    return {k: v for k, v in proof.items() if k != "runRecords"}

def cold_signed_model(port, engine, model_digest, proof_root):
    phase("REAL_CORE_COLD_READBACK")
    proof = json.loads((proof_root / "real-core-proof.json").read_text(encoding="utf-8"))
    require(model_digest == proof["modelDigest"] and run_records(engine) == proof["runRecords"],
            "ADMIN06_NATIVE_REAL_COLD_RUN_CHANGED")
    engine.workspace_select("personal")
    recovered = port.recover_agent_task(engine)
    require(recovered.get("state") == "closed" and recovered.get("agentTaskId") == proof["agentTaskId"],
            "ADMIN06_NATIVE_REAL_COLD_TASK_CHANGED")
    readback = port.readback_company_result(engine, proof["agentTaskId"])
    projection = port.company_projection(engine, proof["agentTaskId"])
    obj = port.recover_company_artifact("RESULT", proof["resultId"])["originalObject"]
    require(readback.get("originalKernelReadback") is True and
            readback.get("deliveredToCompany") is False and
            projection["result_id"] == proof["resultId"] and
            hashlib.sha256(projection["text"].encode("utf-8")).hexdigest() == proof["resultSha256"] and
            obj["object_id"] == proof["resultObjectId"] and obj["revision"] == 1 and
            obj["data"]["text"] == projection["text"] and
            engine.task_detail(proof["agentTaskId"])["accepted_artifact_digest"] == proof["acceptedDigest"] and
            run_records(engine) == proof["runRecords"],
            "ADMIN06_NATIVE_REAL_COLD_RESULT_OR_REPLAY")
    return {k: v for k, v in proof.items() if k != "runRecords"}

def binding_probe():
    """Independent Windows diagnostic, no corporate authority or Task.
    Read the same Core model binding cold; never edit its saved selection.
    """
    root = Path(os.environ["ADMIN06_NATIVE_MODEL_PROBE_ROOT"])
    agent = Path(os.environ["ADMIN06_NATIVE_ROLE_AGENT_ROOT"])
    with redirect_stdout(sys.stderr):
        engine, digest = open_real_core(root, agent)
        try:
            phase("REAL_LOCAL_MODEL_PROBE_IDENTITY")
            identity = engine.local_ai.selected_agent_model_identity()
            require(identity is not None and identity.get("model_id") == MODEL and
                    identity.get("model_digest") == digest and
                    identity.get("endpoint") == ENDPOINT,
                    "ADMIN06_NATIVE_MODEL_PROBE_IDENTITY_CHANGED")
            marker = root / "model-binding-proof.json"
            if marker.exists():
                require(json.loads(marker.read_text(encoding="utf-8")) == identity,
                        "ADMIN06_NATIVE_MODEL_PROBE_COLD_CHANGED")
                outcome = "COLD"
            else:
                with marker.open("x", encoding="utf-8") as out:
                    json.dump(identity, out, sort_keys=True)
                outcome = "FRESH"
        finally:
            engine.corporate_t3.close()
    print(json.dumps({"verified": True, "mode": "MODEL_BINDING_PROBE",
                      "outcome": outcome}, separators=(",", ":")), flush=True)


def verify_returned_decision(port, expected, mode, submission):
    """Consume the same original manager decision through the Agent IPC.
    This is the original sender ledger, not a duplicate application record.
    """
    phase("MANAGEMENT_DECISION_ORIGINAL_CONTRACT")
    require(port.status().get("originalManagementDecisionContractInstalled") is True,
            "ADMIN06_NATIVE_DECISION_CONTRACT_UNAVAILABLE")
    receipt_path = Path(os.environ["ADMIN06_NATIVE_ROLE_DECISION_PATH"])
    proof = json.loads(Path(os.environ["ADMIN06_NATIVE_ROLE_DECISION_EXPECTED"]).read_text(encoding="utf-8"))
    binding = {k: expected[k] for k in ("taskId", "taskRevisionId")}
    keys = ("organizationId", "workspaceId", "executorId", "taskId", "taskRevisionId",
            "resultRevisionId", "packageSha256", "acceptanceId", "managerPersonId", "transferId",
            "acknowledgmentDigest")
    require(all(proof[k] == expected[k] for k in keys[:5]) and
            hashlib.sha256(receipt_path.read_bytes()).hexdigest() == proof["acknowledgmentPackageSha256"],
            "ADMIN06_NATIVE_DECISION_PACKAGE_CHANGED")

    def inventory():
        p = port.call("management_decision_inventory", {**binding, "offset": 0})
        require(p.get("schema") == "IWXA_T3_MANAGEMENT_DECISION_INVENTORY/1" and
                p.get("originalReadback") is True and p.get("completeTransferInventory") is False and
                p.get("total") == 1 and p.get("nextOffset") is None and len(p.get("rows", [])) == 1,
                "ADMIN06_NATIVE_DECISION_INVENTORY_CHANGED")
        row = p["rows"][0]
        require(row.get("transferId") == proof["transferId"] and
                row.get("resultRevisionId") == proof["resultRevisionId"] and
                row.get("packageSha256") == proof["packageSha256"] and
                row.get("originalReadback") is True and
                row.get("externalContextCoreApplied") is False and
                row.get("companyWideDecisionVerified") is False,
                "ADMIN06_NATIVE_DECISION_TRANSFER_CHANGED")
        return row

    def verify(row):
        require(row.get("schema") == "IWXA_T3_MANAGEMENT_DECISION_READBACK/1" and
                row.get("decisionState") == "ACCEPTED" and
                row.get("signatureVerifiedAtImport") is True and
                row.get("originalReadback") is True and
                row.get("externalContextCoreApplied") is False and
                row.get("companyWideDecisionVerified") is False and
                all(row.get(k) == proof[k] for k in keys),
                "ADMIN06_NATIVE_DECISION_EXACT_READBACK_REQUIRED")

    phase("MANAGEMENT_DECISION_BEFORE_IMPORT")
    initial = inventory()
    if mode == "DECISION_RECEIVE":
        require(initial.get("decisionState") == "NO_DECISION" and
                initial.get("acceptanceId") is None and
                initial.get("signatureVerifiedAtImport") is False,
                "ADMIN06_NATIVE_DECISION_PREMATURE_RECEIPT")
        payload = {**binding, "path": str(receipt_path), "confirmed": True}
        phase("MANAGEMENT_DECISION_ORIGINAL_IMPORT")
        receipt = port.call("receive_management_decision", payload, consequential=True)
        verify(receipt)
        require(receipt.get("idempotent") is False,
                "ADMIN06_NATIVE_DECISION_FIRST_IMPORT_CHANGED")
        phase("MANAGEMENT_DECISION_DUPLICATE_IMPORT")
        duplicate = port.call("receive_management_decision", payload, consequential=True)
        verify(duplicate)
        require(duplicate.get("idempotent") is True,
                "ADMIN06_NATIVE_DECISION_DUPLICATE_NOT_IDEMPOTENT")
    phase("MANAGEMENT_DECISION_RETAINED_INVENTORY")
    row = inventory()
    verify(row)
    require(port.submission_id(select_signed_task(port, expected)) == submission,
            "ADMIN06_NATIVE_DECISION_TASK_CHANGED")
    return {"verified": True, "mode": mode, "submissionId": submission,
            "decisionReceived": True, "decisionState": row["decisionState"],
            "acceptanceId": row["acceptanceId"], "resultRevisionId": row["resultRevisionId"],
            "acknowledgmentDigest": row["acknowledgmentDigest"],
            "externalContextCoreApplied": False}

def main():
    mode = os.environ["ADMIN06_NATIVE_ROLE_WORKER_MODE"]
    if mode == "MODEL_BINDING_PROBE":
        return binding_probe()
    require(mode in ("RECEIVE", "COLD", "ATTACHED_WRITE", "ATTACHED_COLD",
                     "ATTACHED_EXECUTE", "ATTACHED_RESULT_COLD", "DECISION_RECEIVE",
                     "DECISION_COLD", "DOCUMENT_AUTHORITY_BEFORE",
                     "DOCUMENT_AUTHORITY_REFRESH", "DOCUMENT_AUTHORITY_COLD"),
            "ADMIN06_NATIVE_WORKER_MODE")
    attached_mode = mode.startswith("ATTACHED_")
    real_model = mode in ("ATTACHED_EXECUTE", "ATTACHED_RESULT_COLD")
    first_write = mode in ("ATTACHED_WRITE", "ATTACHED_EXECUTE")
    root = Path(os.environ["ADMIN06_NATIVE_ROLE_WORKER_ROOT"])
    expected = json.loads(Path(os.environ["ADMIN06_NATIVE_ROLE_TASK_EXPECTED"]).read_text(encoding="utf-8"))
    agent = Path(os.environ["ADMIN06_NATIVE_ROLE_AGENT_ROOT"])
    engine = None
    proof_root = Path(os.environ["ADMIN06_NATIVE_ROLE_TASK_EXPECTED"]).parent / "worker-core"
    if real_model:
        with redirect_stdout(sys.stderr):
            engine, model_digest = open_real_core(proof_root, agent)
        port = engine.corporate_t3
    else:
        port = OriginalEmployeePort(worker=agent / "runtime" / "t3_original_employee_worker.mjs",
                                    env=os.environ.copy())
    try:
        phase("CANDIDATE")
        candidate = port.employee_candidate(root)
        require(candidate["employeePersonId"] == expected["executorId"],
                "ADMIN06_NATIVE_WORKER_IDENTITY_CHANGED")
        phase("CONNECT")
        connected = port.call("connect", {"root": str(root)})
        require(connected.get("context") == "PERSONAL", "ADMIN06_NATIVE_WORKER_PERSONAL_REQUIRED")
        if mode == "RECEIVE":
            phase("SIGNED_INVITE")
            port.call("import_invite", {"path": os.environ["ADMIN06_NATIVE_ROLE_WORKER_INVITE"]},
                      consequential=True)
        refresh = None
        if mode == "DOCUMENT_AUTHORITY_REFRESH":
            phase("DOCUMENT_REGISTRY_REFRESH")
            refresh = port.call("import_invite", {
                "path": os.environ["ADMIN06_NATIVE_ROLE_DOCUMENT_REFRESH"]},
                consequential=True)
            require(refresh.get("registryRefresh") in ("VERIFIED_REFRESH", "ALREADY_CURRENT") and
                    refresh.get("originalReadback") is True and
                    refresh.get("productionActivation") is False,
                    "ADMIN06_NATIVE_WORKER_DOCUMENT_REFRESH_INVALID")
        phase("ORGANIZATION_SELECT")
        selected = port.call("select", {"context": "ORGANIZATION"})
        require(selected.get("context") == "ORGANIZATION", "ADMIN06_NATIVE_WORKER_SCOPE_REQUIRED")
        if mode == "RECEIVE":
            phase("SIGNED_TASK_RECEIVE")
            port.call("receive_task", {"path": os.environ["ADMIN06_NATIVE_ROLE_TASK_PATH"]},
                      consequential=True)
        else:
            port.call("select_task", {"taskId": expected["taskId"]})
        phase("EXACT_TASK_READBACK")
        actual = port.task()
        require(all(actual[k] == expected[k] for k in KEYS) and
                actual["task"] == expected["task"], "ADMIN06_NATIVE_WORKER_TASK_CHANGED")
        submission = port.submission_id(actual)
        require(re.fullmatch(r"[a-f0-9]{32}", submission) is not None,
                "ADMIN06_NATIVE_WORKER_SUBMISSION_INVALID")
        status = port.status()
        require(status.get("organizationId") == expected["organizationId"] and
                status.get("executorId") == expected["executorId"] and
                status.get("membershipState") == "ACTIVE",
                "ADMIN06_NATIVE_WORKER_MEMBERSHIP_REQUIRED")
        if mode.startswith("DOCUMENT_AUTHORITY_"):
            phase("DOCUMENT_GRANT_READBACK")
            binding = {k: actual[k] for k in KEYS}
            epoch = status.get("originalContextEpoch")
            require(type(epoch) is int and epoch >= 0, "ADMIN06_NATIVE_WORKER_DOCUMENT_CONTEXT_INVALID")
            observed = port.call("company_document_grant_readback", {
                "expectedTask": binding, "contextEpoch": epoch})
            require(all(observed.get(k) == binding[k] for k in KEYS if k != "packageSha256") and
                    observed.get("taskPackageSha256") == binding["packageSha256"] and
                    observed.get("originalReadback") is True and
                    observed.get("documentSigned") is False and
                    observed.get("documentDelivered") is False,
                    "ADMIN06_NATIVE_WORKER_DOCUMENT_GRANT_BINDING_CHANGED")
            if mode == "DOCUMENT_AUTHORITY_BEFORE":
                require(observed.get("recordState") == "POLICY_UNAVAILABLE" and
                        observed.get("grantId") is None,
                        "ADMIN06_NATIVE_WORKER_DOCUMENT_AUTHORITY_INFERRED")
            else:
                require(observed.get("recordState") == "SIGNED_ACTIVE" and
                        observed.get("grantId") == os.environ["ADMIN06_NATIVE_ROLE_DOCUMENT_GRANT"] and
                        observed.get("recipientId") == os.environ["ADMIN06_NATIVE_ROLE_DOCUMENT_RECIPIENT"],
                        "ADMIN06_NATIVE_WORKER_DOCUMENT_GRANT_INVALID")
            # An altered Task hash cannot be used to read the grant.
            try:
                port.call("company_document_grant_readback", {
                    "expectedTask": {**binding, "packageSha256": "0" * 64}, "contextEpoch": epoch})
            except CorporateT3Error:
                pass
            else:
                raise AssertionError("ADMIN06_NATIVE_WORKER_FOREIGN_DOCUMENT_SCOPE_ALLOWED")
            require(not port.outcome_unknown, "ADMIN06_NATIVE_WORKER_DOCUMENT_READ_FENCED")
            result = {"verified": True, "submissionId": submission, "documentGrant": observed}
            if refresh is not None:
                result["refresh"] = refresh["registryRefresh"]
            print(json.dumps(result, separators=(",", ":")), flush=True)
            return
        if mode.startswith("DECISION_"):
            evidence = verify_returned_decision(port, expected, mode, submission)
            print(json.dumps(evidence, separators=(",", ":")), flush=True)
            return
        evidence = {"verified": True, "submissionId": submission, "mode": mode}
        grant = os.environ.get("ADMIN06_NATIVE_ROLE_SEAT_GRANT")
        if grant:
            binding = {k: actual[k] for k in KEYS}
            require(status.get("originalCorporateSeatContractInstalled") is True,
                    "ADMIN06_NATIVE_WORKER_SEAT_CONTRACT_UNAVAILABLE")
            if mode == "RECEIVE":
                # The unconfigured native Consumer throws before it can
                # project a license. Only the exact original absence code
                # satisfies this gate, not an arbitrary IPC/provider error.
                phase("DENY_BEFORE_PUBLISHER_TRUST")
                try:
                    port.call("authorize_corporate_execution", binding)
                except CorporateT3Error as exc:
                    if str(exc) != "CORPORATE_RECIPIENT_NOT_ENROLLED":
                        raise
                else:
                    raise AssertionError("ADMIN06_NATIVE_WORKER_UNENROLLED_EXECUTION_ALLOWED")
                require(not port.outcome_unknown,
                        "ADMIN06_NATIVE_WORKER_READ_FENCED")
                evidence["deniedBeforeTrust"] = True
                phase("PUBLISHER_TRUST_ENROLL")
                port.call("select", {"context": "PERSONAL"})
                fingerprint = os.environ["ADMIN06_NATIVE_ROLE_PUBLISHER_FINGERPRINT"]
                trust = port.call("corporate_license_enroll",
                                  {"path": os.environ["ADMIN06_NATIVE_ROLE_PUBLISHER_TRUST"],
                                   "fingerprint": fingerprint, "confirmed": True}, consequential=True)
                require(trust.get("fingerprint") == fingerprint,
                        "ADMIN06_NATIVE_WORKER_PUBLISHER_TRUST_MISMATCH")
                # A pinned public policy alone confers no commercial right.
                phase("DENY_AFTER_TRUST_BEFORE_LICENSE")
                require(port.call("corporate_license_read").get("view", {}).get("revision") == 0,
                        "ADMIN06_NATIVE_WORKER_PRELICENSE_STORE_NOT_EMPTY")
                select_signed_task(port, expected)
                denied = port.call("authorize_corporate_execution", binding)
                require(denied.get("allowed") is False and denied.get("outcome") == "DENIED" and
                        denied.get("reason") == "CORP_SEAT_CURRENT_LICENSE_OR_CAPACITY_REQUIRED",
                        "ADMIN06_NATIVE_WORKER_UNLICENSED_EXECUTION_ALLOWED")
                observation = port.call("corporate_seat_observe", {})
                require(observation.get("state") == "ASSIGNMENT_LICENSE_UNAVAILABLE" and
                        observation.get("grantId") == grant and
                        observation.get("executionAuthorized") is False,
                        "ADMIN06_NATIVE_WORKER_UNLICENSED_ASSIGNMENT_CHANGED")
                evidence["deniedBeforeLicense"] = True
                phase("PUBLISHER_LICENSE_RECEIVE")
                port.call("select", {"context": "PERSONAL"})
                license_receipt = port.call("corporate_license_receive",
                                           {"path": os.environ["ADMIN06_NATIVE_ROLE_PUBLISHER_LICENSE"],
                                            "confirmed": True}, consequential=True)
                require(license_receipt.get("signatureVerified") is True and
                        license_receipt.get("status") == "ACTIVE",
                        "ADMIN06_NATIVE_WORKER_LICENSE_UNVERIFIED")
                select_signed_task(port, expected)
            phase("LICENSE_READBACK")
            stored = port.call("corporate_license_read")
            require(stored.get("view", {}).get("revision") == 1,
                    "ADMIN06_NATIVE_WORKER_LICENSE_COLD_MISMATCH")
            phase("SEAT_OBSERVATION")
            observation = port.call("corporate_seat_observe", {})
            require(observation.get("state") == "ASSIGNMENT_CURRENT" and
                    observation.get("grantId") == grant and
                    observation.get("subjectId") == expected["executorId"] and
                    observation.get("observationOnly") is True and
                    observation.get("executionAuthorized") is False,
                    "ADMIN06_NATIVE_WORKER_SEAT_OBSERVATION_MISMATCH")
            phase("JIT_SEAT_AUTHORIZATION")
            # Also exercise the actual Python execution-admission validator,
            # not just the low-level Node IPC receipt.
            decision = port.authorize_corporate_execution(
                port.task(), port.status().get("originalContextEpoch"))
            require(decision.get("allowed") is True and decision.get("outcome") == "PERMITTED" and
                    decision.get("grantId") == grant and decision.get("authorityClass") == "ENTITLEMENT" and
                    all(decision.get(k) == v for k, v in binding.items()) and
                    decision.get("dataAuthority") is False and decision.get("actionAuthority") is False and
                    decision.get("productionActivation") is False,
                    "ADMIN06_NATIVE_WORKER_SEAT_ENTITLEMENT_MISMATCH")
            evidence["entitlementVerified"] = True
            phase("KERNEL_ATTACHMENT_GATE")
            require(port.status().get("originalCompanyWorkspaceAuthority") !=
                    "ORIGINAL_T2_KERNEL_ATTACHED",
                    "ADMIN06_NATIVE_WORKER_UNEXPECTED_KERNEL_ATTACHMENT")
            # Existing denial-only admission before a native realm attaches.
            try:
                port.submit(None)
            except CorporateT3Error as exc:
                if str(exc) != "T3_COMPANY_ORIGINAL_T2_KERNEL_NOT_ATTACHED":
                    raise
            else:
                raise AssertionError("ADMIN06_NATIVE_WORKER_EXECUTION_WITHOUT_KERNEL")
            evidence["kernelGateVerified"] = True
            if attached_mode:
                phase("ORIGINAL_HOST_READY")
                url = port.status().get("signedWorkspaceUrl")
                require(isinstance(url, str) and url.startswith("http://127.0.0.1:"),
                        "ADMIN06_NATIVE_WORKER_ORIGINAL_HOST_UNAVAILABLE")
                # Private process pipe only. Never log this ephemeral bearer.
                print(json.dumps({"kind": "READY", "workspaceUrl": url},
                                 separators=(",", ":")), flush=True)
                phase("WAIT_FOR_ORIGINAL_RELAY")
                require(sys.stdin.readline().strip() == "ATTACHED",
                        "ADMIN06_NATIVE_WORKER_ATTACH_ACK_REQUIRED")
                state = port.status()
                require(state.get("originalCompanyWorkspaceAuthority") ==
                        "ORIGINAL_T2_KERNEL_ATTACHED",
                        "ADMIN06_NATIVE_WORKER_KERNEL_NOT_ATTACHED")
                area = port.activate_company_area(None)
                require(area.get("originalT2AuthorityGranted") is True and
                        area.get("workspaceId") == expected["workspaceId"],
                        "ADMIN06_NATIVE_WORKER_WORKSPACE_SCOPE_CHANGED")
                phase("ATTACHED_SEAT_RECHECK")
                port.authorize_corporate_execution(port.task(), state.get("originalContextEpoch"))
                phase("ORIGINAL_TASK_READ")
                before = port.call("company_read", {"kind": "TASK", "artifactId": expected["taskId"]})
                require(before.get("state") == ("NOT_FOUND" if first_write
                                              else "COMPANY_ORIGINAL_COMMITTED"),
                        "ADMIN06_NATIVE_WORKER_TASK_BEFORE_WRITE_CHANGED")
                phase("ORIGINAL_TASK_COMMIT")
                if mode == "ATTACHED_EXECUTE":
                    require(port.recover_agent_task(engine).get("state") == "TASK_RECEIVED",
                            "ADMIN06_NATIVE_REAL_TASK_ALREADY_ADMITTED")
                    phase("ORIGINAL_SIGNED_TASK_SUBMIT")
                    with redirect_stdout(sys.stderr):
                        ack = port.submit(engine)
                    require(ack.get("accepted") is True and ack.get("submission_id") == submission and
                            ack.get("originalTask") == binding and
                            ack.get("corporateSeat", {}).get("grantId") == grant and
                            ack.get("companyWorkspace", {}).get("originalKernelReadback") is True,
                            "ADMIN06_NATIVE_REAL_SIGNED_ADMISSION_REQUIRED")
                    committed = None
                else:
                    committed = port.commit_company_artifact("TASK", expected["taskId"])
                    require(committed.get("alreadyCommitted") is (not first_write),
                            "ADMIN06_NATIVE_WORKER_TASK_IDEMPOTENCY_CHANGED")
                phase("ORIGINAL_TASK_RECOVER")
                restored = port.recover_company_artifact("TASK", expected["taskId"])
                obj = restored.get("originalObject") or {}
                data = obj.get("data") or {}
                require(restored.get("state") == "COMPANY_ORIGINAL_COMMITTED" and
                        restored.get("originalKernelReadback") is True and
                        restored.get("retrySafe") is False and
                        obj.get("revision") == 1 and
                        (committed is None or obj.get("object_id") == committed["originalObjectId"]) and
                        data.get("sourceKind") == "ORIGINAL_SIGNED_TASK" and
                        data.get("taskPackageSha256") == expected["packageSha256"] and
                        all(data.get(k) == expected[k] for k in KEYS if k != "packageSha256") and
                        data.get("artifactId") == expected["taskId"] and
                        data.get("text") == expected["task"] and
                        data.get("sha256") == hashlib.sha256(expected["task"].encode("utf-8")).hexdigest(),
                        "ADMIN06_NATIVE_WORKER_ORIGINAL_TASK_READBACK_CHANGED")
                evidence.update({"originalKernelAttached": True, "originalTaskCommitted": True,
                                 "objectId": obj["object_id"],
                                 "artifactSha256": data["sha256"],
                                 "alreadyCommitted": not first_write})
                if real_model:
                    with redirect_stdout(sys.stderr):
                        model = (execute_signed_model(port, engine, expected, submission, model_digest, proof_root, ack)
                                 if first_write else cold_signed_model(port, engine, model_digest, proof_root))
                    evidence["model"] = model
        require(not attached_mode or bool(grant), "ADMIN06_NATIVE_WORKER_SEAT_REQUIRED")
        phase("COMPLETE")
        # The commercial entitlement is not Kernel attachment, model admission or Result.
        print(json.dumps(evidence, separators=(",", ":")), flush=True)
        if attached_mode:
            phase("CLOSE_ORIGINAL_HOST")
            require(sys.stdin.readline().strip() == "CLOSE", "ADMIN06_NATIVE_WORKER_CLOSE_ACK_REQUIRED")
            port.call("disconnect")
    finally:
        port.close()

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        code = str(exc)
        # Only known public diagnostic codes or exception categories are
        # allowed. Unknown exception text may contain private path/data.
        local_codes = {
            "ollama_not_running", "ollama_protocol_incompatible", "ollama_internal_error",
            "ollama_version_unsupported", "ollama_inventory_invalid", "ollama_inventory_duplicate_identity",
            "ollama_binding_save_failed", "ollama_selection_invalid", "ollama_selection_reparse_forbidden",
            "ollama_private_endpoint_invalid", "ollama_endpoint_required",
            "ollama_model_catalog_changed", "ollama_qualified_identity_required",
            "explicit_ollama_source_confirmation_required", "explicit_ollama_model_confirmation_required",
            "explorer_install_receipt_missing", "explorer_install_receipt_unreadable",
            "explorer_install_receipt_invalid", "ollama_runtime_not_selected",
            "ollama_source_invalid", "model_transfer_in_progress_source_locked",
            "invalid_timeout", "invalid_json_response", "invalid_http_url",
            "insecure_http_non_loopback_forbidden", "response_too_large",
            "network_error:TimeoutError", "network_error:ConnectionRefusedError",
            "network_error:OSError", "network_error:PermissionError",
            "network_error:ConnectionResetError", "http_400", "http_404", "http_500", "http_503",
        }
        if code in local_codes:
            safe = "LOCAL_" + code.replace(":", "_").upper()
        elif re.fullmatch(r"(?:T3|INTEROP|ADMIN06|CORPORATE_RECIPIENT|CORPORATE_CONSUMER|CORP_SEAT|CORP)_[A-Z0-9_]{2,105}", code):
            safe = code
        else:
            kind = type(exc).__name__
            safe = {"KeyError": "EXCEPTION_KEY_ERROR", "TypeError": "EXCEPTION_TYPE_ERROR",
                    "ValueError": "EXCEPTION_VALUE_ERROR", "PermissionError": "EXCEPTION_PERMISSION_ERROR",
                    "OSError": "EXCEPTION_OS_ERROR", "FileNotFoundError": "EXCEPTION_FILE_NOT_FOUND",
                    "AttributeError": "EXCEPTION_ATTRIBUTE_ERROR", "AssertionError": "EXCEPTION_ASSERTION",
                    "HTTPProviderError": "EXCEPTION_HTTP_PROVIDER", "ExplorerLocalAIError": "EXCEPTION_LOCAL_AI"}.get(kind, "UNCLASSIFIED")
        print("ADMIN06_NATIVE_ROLE_WORKER_FAILURE_PHASE", _phase, flush=True)
        print("ADMIN06_NATIVE_ROLE_WORKER_FAILURE", safe, flush=True)
        raise SystemExit(1)
