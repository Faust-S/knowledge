"""Synthetic reports test the public gate, not the model or private artwork."""
import contextlib
import copy
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import d09_real_schema_summary as gate

MODEL = "synthetic-test-only"
HASH = "a" * 64
PROBE = {"passed": True, "responseFormatSha256": HASH, "replySha256": HASH}


def exchange(step):
    return {"step": step, "sent": True, "replySha256": HASH,
            "responseModel": MODEL, "responseSchemaSha256": HASH,
            "responseFormatSha256": HASH, "schemaConformant": True,
            "finishReason": "stop"}


def report(mode, cases):
    return {"model": MODEL, "assistantVersion": "1.1.73", "mode": mode,
            "responseFormat": "json_schema", "browserExecuted": False,
            "seed": 42, "temperature": 0.2, "maxTokens": 4096,
            "autonomousArtwork": False, "schemaProbe": copy.deepcopy(PROBE),
            "cases": cases}


def commands():
    cases = []
    for cid, changed in gate.command_expected.items():
        creating = cid == "command-new-layer"
        cases.append({"caseId": cid, "nativeAccepted": True, "passed": True,
                      "checks": dict.fromkeys(gate.command_checks, True),
                      "expectedChanged": changed, "visibleChanged": changed,
                      "wrongVisiblePixels": 0, "wrongTargetLayerPixels": 0,
                      "layerAudit": {"finalLayers": 2 if creating else 1,
                                     "createdLayers": int(creating), "editedLayers": int(not creating),
                                     "targetPresent": True, "targetIdentityMatches": True,
                                     "targetVisible": True, "targetAligned": True,
                                     "wrongInside": 0, "wrongOutside": 0, "opaqueOutside": 0},
                      "exchanges": [exchange("stage-1")]})
    return report("command-diagnostic", cases)


def critiques():
    return report("diagnostic", [
        {"caseId": cid, "passed": True, "schemaValid": True,
         "expected": statuses, "actual": statuses,
         "changed": {"inside": gate.counts[cid][0], "outside": gate.counts[cid][1],
                     "total": sum(gate.counts[cid])},
         "checks": dict.fromkeys(gate.critique_checks, True), "exchanges": [exchange("critique")]}
        for cid, statuses in gate.expected.items()])


def painting():
    main = ["plan", "stage-1", "stage-2", "stage-3", "stage-4", "stage-5", "refine"]
    guided = ["critique", "guided-refine", "recritique"]
    return report("compare", [{"caseId": "station-night", "passed": True,
        "attempts": [{"step": step, "accepted": True} for step in main],
        "comparison": {"directAccepted": True, "commonRasterSha256": HASH,
                       "guided": {"status": "refined", "attempts": [
                           {"step": step, "accepted": True} for step in guided]}},
        "metrics": {"painted": 24576, "total": 24576, "colors": 8, "layers": 3, "strongEdges": 10},
        "checks": dict.fromkeys(gate.painting_checks, True),
        "exchanges": [exchange(step) for step in main + guided]}])


class SummaryTests(unittest.TestCase):
    def check_report(self, data, passed=True):
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, {"MODEL_ALIAS": MODEL}):
            path = Path(temp) / "report.json"
            path.write_text(json.dumps(data), encoding="utf-8")
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                if passed:
                    gate.summary(path, data["mode"])
                else:
                    with self.assertRaises(AssertionError):
                        gate.summary(path, data["mode"])
            return output.getvalue()

    def test_all_three_report_modes(self):
        for data in [commands(), critiques(), painting()]:
            with self.subTest(mode=data["mode"]):
                self.assertIn('"allPassed":true', self.check_report(data))

    def test_probe_requires_both_hashes(self):
        self.assertTrue(gate.probe_ok(PROBE))
        for field in ("responseFormatSha256", "replySha256"):
            invalid = dict(PROBE)
            del invalid[field]
            self.assertFalse(gate.probe_ok(invalid))
        self.assertFalse(gate.probe_ok({**PROBE, "passed": False}))

    def test_missing_report_rejected(self):
        with tempfile.TemporaryDirectory() as temp, contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaises(AssertionError):
                gate.probe_report(Path(temp) / "absent.json")

    def test_missing_or_duplicate_case_rejected(self):
        for duplicate in (False, True):
            data = commands()
            data["cases"].pop()
            if duplicate:
                data["cases"].append(copy.deepcopy(data["cases"][0]))
            self.check_report(data, False)

    def test_missing_layer_audit_rejected(self):
        data = commands()
        del data["cases"][-1]["layerAudit"]
        self.check_report(data, False)

    def test_inconsistent_layer_audit_rejected(self):
        data = commands()
        data["cases"][-1]["layerAudit"]["wrongOutside"] = 1
        self.check_report(data, False)

    def test_extra_opaque_pixels_are_reported_as_failure(self):
        data = commands()
        case = data["cases"][-1]
        case.update(passed=False, wrongTargetLayerPixels=1)
        case["checks"]["exactLayer"] = False
        case["layerAudit"].update(wrongOutside=1, opaqueOutside=1)
        output = self.check_report(data, False)
        self.assertIn('"opaqueOutside":1', output)
        self.assertIn('"allPassed":false', output)

    def test_rejected_native_packet_has_no_layer_audit(self):
        data = commands()
        case = data["cases"][-1]
        case.update(nativeAccepted=False, passed=False, visibleChanged=0,
                    wrongVisiblePixels=20, wrongTargetLayerPixels=20)
        case["checks"].update(exactRaster=False, exactLayer=False, basePreserved=False, undo=False)
        del case["layerAudit"]
        output = self.check_report(data, False)
        self.assertIn('"layerAudit":null', output)
        self.assertIn('"allPassed":false', output)
        case["layerAudit"] = commands()["cases"][-1]["layerAudit"]
        self.check_report(data, False)

    def test_nonconformant_or_unverified_reply_rejected(self):
        for change in ({"schemaConformant": False}, {"replySha256": "bad"}, {"responseModel": "other"}):
            data = commands()
            data["cases"][0]["exchanges"][0].update(change)
            output = self.check_report(data, False)
            self.assertIn('"allVerified":false', output)

    def test_failed_critique_not_counted_as_success(self):
        data = critiques()
        data["cases"][0]["checks"]["goal"] = False
        data["cases"][0]["passed"] = False
        self.assertIn('"allPassed":false', self.check_report(data, False))

    def test_inconsistent_painting_attempts_rejected(self):
        data = painting()
        data["cases"][0]["exchanges"].pop()
        self.check_report(data, False)

    def test_incomplete_painting_not_counted_as_success(self):
        data = painting()
        case = data["cases"][0]
        case["passed"] = False
        case["checks"]["fullSequence"] = False
        self.assertIn('"allPassed":false', self.check_report(data, False))


if __name__ == "__main__":
    unittest.main()
