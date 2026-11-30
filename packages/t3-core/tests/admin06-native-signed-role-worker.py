"""Source-level Windows qualification: actual original Agent IPC receives
one Task signed by an independently enrolled department manager.
No model admission, seat bypass, Kernel attachment or installed GUI claim.
All public evidence is bounded; the exact expected Task is local only.
"""
import json
import os
from pathlib import Path
import re
from runtime.t3_original_employee_port import OriginalEmployeePort

KEYS = ("organizationId", "workspaceId", "executorId", "taskId",
        "taskRevisionId", "packageSha256")

def require(ok, code):
    if not ok:
        raise AssertionError(code)

def main():
    mode = os.environ["ADMIN06_NATIVE_ROLE_WORKER_MODE"]
    require(mode in ("RECEIVE", "COLD"), "ADMIN06_NATIVE_WORKER_MODE")
    root = Path(os.environ["ADMIN06_NATIVE_ROLE_WORKER_ROOT"])
    expected = json.loads(Path(os.environ["ADMIN06_NATIVE_ROLE_TASK_EXPECTED"]).read_text(encoding="utf-8"))
    agent = Path(os.environ["ADMIN06_NATIVE_ROLE_AGENT_ROOT"])
    port = OriginalEmployeePort(worker=agent / "runtime" / "t3_original_employee_worker.mjs",
                                env=os.environ.copy())
    try:
        candidate = port.employee_candidate(root)
        require(candidate["employeePersonId"] == expected["executorId"],
                "ADMIN06_NATIVE_WORKER_IDENTITY_CHANGED")
        connected = port.call("connect", {"root": str(root)})
        require(connected.get("context") == "PERSONAL", "ADMIN06_NATIVE_WORKER_PERSONAL_REQUIRED")
        if mode == "RECEIVE":
            port.call("import_invite", {"path": os.environ["ADMIN06_NATIVE_ROLE_WORKER_INVITE"]},
                      consequential=True)
        selected = port.call("select", {"context": "ORGANIZATION"})
        require(selected.get("context") == "ORGANIZATION", "ADMIN06_NATIVE_WORKER_SCOPE_REQUIRED")
        if mode == "RECEIVE":
            port.call("receive_task", {"path": os.environ["ADMIN06_NATIVE_ROLE_TASK_PATH"]},
                      consequential=True)
        else:
            port.call("select_task", {"taskId": expected["taskId"]})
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
        # Readback alone must not claim model admission, execution or Result.
        print(json.dumps({"verified": True, "submissionId": submission,
                          "mode": mode}, separators=(",", ":")))
    finally:
        port.close()

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        code = str(exc)
        print("ADMIN06_NATIVE_ROLE_WORKER_FAILURE",
              code if re.fullmatch(r"(?:T3|INTEROP|ADMIN06)_[A-Z0-9_]{2,115}", code)
              else "UNCLASSIFIED")
        raise SystemExit(1)
