"""Source-level Windows qualification: actual original Agent IPC receives
one Task signed by an independently enrolled department manager.
No model admission, seat bypass, Kernel attachment or installed GUI claim.
All public evidence is bounded; the exact expected Task is local only.
"""
import json
import os
from pathlib import Path
import re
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
    require(mode in ("RECEIVE", "COLD"), "ADMIN06_NATIVE_WORKER_MODE")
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
            # No execution engine is needed for this denial-only preflight:
            # it must stop before accessing an engine or creating a job.
            try:
                port.submit(None)
            except CorporateT3Error as exc:
                if str(exc) != "T3_COMPANY_ORIGINAL_T2_KERNEL_NOT_ATTACHED":
                    raise
            else:
                raise AssertionError("ADMIN06_NATIVE_WORKER_EXECUTION_WITHOUT_KERNEL")
            evidence["kernelGateVerified"] = True
        phase("COMPLETE")
        # The commercial entitlement is not Kernel attachment, model admission or Result.
        print(json.dumps(evidence, separators=(",", ":")))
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
