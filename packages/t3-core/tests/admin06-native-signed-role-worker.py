"""Source-level Windows qualification: actual original Agent IPC receives
one Task signed by an independently enrolled department manager.
Optional attachment uses the actual original Host and T2 session in a Node
platform witness. No model execution, seat bypass or installed GUI claim.
All public evidence is bounded; the exact expected Task is local only.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from runtime.t3_original_employee_port import CorporateT3Error, OriginalEmployeePort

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

def main():
    mode = os.environ["ADMIN06_NATIVE_ROLE_WORKER_MODE"]
    require(mode in ("RECEIVE", "COLD", "ATTACHED_WRITE", "ATTACHED_COLD"), "ADMIN06_NATIVE_WORKER_MODE")
    attached_mode = mode.startswith("ATTACHED_")
    root = Path(os.environ["ADMIN06_NATIVE_ROLE_WORKER_ROOT"])
    expected = json.loads(Path(os.environ["ADMIN06_NATIVE_ROLE_TASK_EXPECTED"]).read_text(encoding="utf-8"))
    agent = Path(os.environ["ADMIN06_NATIVE_ROLE_AGENT_ROOT"])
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
                require(before.get("state") == ("NOT_FOUND" if mode == "ATTACHED_WRITE"
                                              else "COMPANY_ORIGINAL_COMMITTED"),
                        "ADMIN06_NATIVE_WORKER_TASK_BEFORE_WRITE_CHANGED")
                phase("ORIGINAL_TASK_COMMIT")
                committed = port.commit_company_artifact("TASK", expected["taskId"])
                require(committed.get("alreadyCommitted") is (mode == "ATTACHED_COLD"),
                        "ADMIN06_NATIVE_WORKER_TASK_IDEMPOTENCY_CHANGED")
                phase("ORIGINAL_TASK_RECOVER")
                restored = port.recover_company_artifact("TASK", expected["taskId"])
                obj = restored.get("originalObject") or {}
                data = obj.get("data") or {}
                require(restored.get("state") == "COMPANY_ORIGINAL_COMMITTED" and
                        restored.get("originalKernelReadback") is True and
                        restored.get("retrySafe") is False and
                        obj.get("revision") == 1 and obj.get("object_id") == committed["originalObjectId"] and
                        data.get("sourceKind") == "ORIGINAL_SIGNED_TASK" and
                        data.get("taskPackageSha256") == expected["packageSha256"] and
                        all(data.get(k) == expected[k] for k in KEYS if k != "packageSha256") and
                        data.get("artifactId") == expected["taskId"] and
                        data.get("text") == expected["task"] and
                        data.get("sha256") == hashlib.sha256(expected["task"].encode("utf-8")).hexdigest(),
                        "ADMIN06_NATIVE_WORKER_ORIGINAL_TASK_READBACK_CHANGED")
                evidence.update({"originalKernelAttached": True, "originalTaskCommitted": True,
                                 "objectId": committed["originalObjectId"],
                                 "artifactSha256": committed["artifactSha256"],
                                 "alreadyCommitted": committed["alreadyCommitted"]})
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
        print("ADMIN06_NATIVE_ROLE_WORKER_FAILURE_PHASE", _phase)
        print("ADMIN06_NATIVE_ROLE_WORKER_FAILURE",
              code if re.fullmatch(r"(?:T3|INTEROP|ADMIN06|CORPORATE_RECIPIENT|CORPORATE_CONSUMER|CORP_SEAT|CORP)_[A-Z0-9_]{2,105}", code)
              else "UNCLASSIFIED")
        raise SystemExit(1)
