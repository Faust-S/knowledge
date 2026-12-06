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
            **({"canvasBound": True} if step in gate.drawing_steps else {}),
            "responseModel": MODEL, "responseSchemaSha256": HASH,
            "responseFormatSha256": HASH, "schemaConformant": True,
            "finishReason": "stop"}


def report(mode, cases):
    return {"model": MODEL, "assistantVersion": "1.1.78", "mode": mode, "drawingBounds": "canvas",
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
    return {**report("compare", [{"caseId": "station-night", "passed": True,
        "attempts": [{"step": step, "contextId": "station-"+step, "accepted": True} for step in main],
        "comparison": {"directAccepted": True, "commonRasterSha256": HASH,
                       "guided": {"status": "refined", "attempts": [
                           {"step": step, "contextId": "station-"+step, "accepted": True} for step in guided]}},
        "metrics": {"painted": 24576, "total": 24576, "colors": 8, "layers": 3, "strongEdges": 10},
        "checks": dict.fromkeys(gate.painting_checks, True),
        "exchanges": [{**exchange(step), "contextId": "station-"+step, **({"techniqueId": "sky-ramp"} if step=="stage-1" else {})} for step in main + guided]}]), "stageRetries": 1, "stageRecovery": "simplify", "techniqueGuidance": "library"}


def scenes():
    cases=[]
    for cid,(total,params) in gate.scene_expected.items():
        cases.append({"caseId":cid,"nativeAccepted":True,"passed":True,"checks":dict.fromkeys(gate.scene_checks,True),
            "parameters":copy.deepcopy(params),"operations":110,"objects":2*params["lampsPerSide"],
            "metrics":{"painted":total,"total":total,"colors":32,"layers":2+int(params["shadows"])+int(params["reflections"]),"strongEdges":100},
            "exchanges":[exchange("scene-design")]})
    return report("scene-design",cases)


def spatial():
    cases=[]
    for cid,(base,params) in gate.spatial_expected.items():
        cases.append({"caseId":cid,"nativeAccepted":True,"passed":True,"checks":dict.fromkeys(gate.spatial_checks,True),
            "parameters":copy.deepcopy(params),"operations":62,"objects":len(params["items"]),"baseLayers":base,"createdLayers":1,"visibleChanged":5000,
            "paletteMode":"atmosphere" if cid=="spatial-city-accent" else "catalogue","paletteAdaptedObjects":len(params["items"]) if cid=="spatial-city-accent" else 0,
            "metrics":{"painted":76800 if base==3 else 5000,"total":76800,"colors":32,"layers":base+1,"strongEdges":100},
            "exchanges":[exchange("spatial-design")]})
    return report("spatial-design",cases)


def lighting():
    cases=[]
    for cid,(choice,objects) in gate.lighting_expected.items():
        reflection=29 if choice.endswith("-wet") else 0
        cases.append({"caseId":cid,"nativeAccepted":True,"passed":True,"checks":dict.fromkeys(gate.lighting_checks,True),
            "available":sorted(gate.lighting_ids),"choice":choice,"operations":objects*29+objects+reflection,"objects":objects,
            "objectLayers":1,"shadowLayers":1,"reflectionLayers":int(bool(reflection)),"shadowCommands":objects,"reflectionCommands":reflection,"effectPixels":1500,
            "metrics":{"painted":76800,"total":76800,"colors":32,"layers":3+int(bool(reflection)),"strongEdges":100},
            "exchanges":[exchange("lighting-design")]})
    return {**report("lighting-design",cases),"scope":"NATIVE_LIGHTING_WITH_MODEL_SELECTED_PRESET"}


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

    def test_all_six_report_modes(self):
        for data in [commands(), critiques(), painting(), scenes(), spatial(), lighting()]:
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

    def retry_report(self):
        data=painting()
        case=data["cases"][0]
        row=case["attempts"][2]
        ex=case["exchanges"][2]
        case["attempts"].insert(2,{**row,"accepted":False,"rejectionCode":"no_change"})
        row.update(retryIndex=1,contextId=row["contextId"]+"-retry-1")
        case["exchanges"].insert(2,dict(ex))
        ex.update(retryIndex=1,contextId=row["contextId"])
        return data

    def test_recovery_keeps_first_rejected_attempt(self):
        data=self.retry_report()
        out=self.check_report(data)
        self.assertIn('"retries":1,"recoveredStages":1',out)
        self.assertIn('"rejectionCode":"no_change"',out)

    def test_retry_of_other_failure_rejected(self):
        data=self.retry_report()
        data["cases"][0]["attempts"][2]["rejectionCode"]="layer_revision"
        self.check_report(data,False)

    def test_native_recovery_allows_only_correctable_rejection_codes(self):
        for code in sorted(gate.native_recovery_codes):
            data=self.retry_report()
            data["cases"][0]["attempts"][2]["rejectionCode"]=code
            if code in gate.primitive_recovery_codes:
                data["cases"][0]["exchanges"][3]["primitiveOnly"]=True
            self.assertIn('"recoveredStages":1',self.check_report(data))
        for code in ("other","layer_revision","context_or_envelope","focus_violation","missing_reply","command_fields"):
            data=self.retry_report()
            data["cases"][0]["attempts"][2]["rejectionCode"]=code
            self.check_report(data,False)

    def test_native_recovery_requires_explicit_mode(self):
        data=self.retry_report()
        data["cases"][0]["attempts"][2]["rejectionCode"]="object_geometry"
        for mode in ("no-change","native","invalid",None):
            data["stageRecovery"]=mode
            self.check_report(data,False)

    def test_simplified_retry_is_required_after_compound_failure(self):
        for code in gate.primitive_recovery_codes:
            data=self.retry_report()
            case=data["cases"][0]
            case["attempts"][2]["rejectionCode"]=code
            self.check_report(data,False)
            case["exchanges"][3]["primitiveOnly"]=True
            self.assertIn('"simplifiedRetries":1,"simplifiedRecoveredStages":1',self.check_report(data))
            case["exchanges"][3]["primitiveOnly"]=False
            self.check_report(data,False)

    def test_unrelated_attempt_cannot_claim_simplification(self):
        data=self.retry_report()
        data["cases"][0]["exchanges"][3]["primitiveOnly"]=True
        self.check_report(data,False)
        data=painting()
        data["cases"][0]["exchanges"][1]["primitiveOnly"]=True
        self.check_report(data,False)

    def test_retry_without_first_attempt_rejected(self):
        data=self.retry_report()
        case=data["cases"][0]
        case["attempts"].pop(2)
        case["exchanges"].pop(2)
        self.check_report(data,False)

    def test_retry_context_mismatch_rejected(self):
        data=self.retry_report()
        data["cases"][0]["exchanges"][3]["contextId"]="wrong"
        self.check_report(data,False)

    def test_duplicate_retry_rejected(self):
        data=self.retry_report()
        case=data["cases"][0]
        case["attempts"].insert(4,copy.deepcopy(case["attempts"][3]))
        case["exchanges"].insert(4,copy.deepcopy(case["exchanges"][3]))
        self.check_report(data,False)

    def test_unrecovered_stage_cannot_pass(self):
        data=self.retry_report()
        data["cases"][0]["attempts"][3].update(accepted=False,rejectionCode="no_change")
        self.check_report(data,False)

    def test_technique_delivery_and_known_source(self):
        data=painting()
        self.assertIn('"delivered":1',self.check_report(data))
        del data["cases"][0]["exchanges"][1]["techniqueId"]
        self.check_report(data,False)
        data=painting()
        data["cases"][0]["exchanges"][1]["techniqueId"]="unknown"
        self.check_report(data,False)
        data=painting()
        data["cases"][0]["exchanges"][0]["techniqueId"]="sky-ramp"
        self.check_report(data,False)

    def test_canvas_binding_is_required_for_actual_drawing(self):
        for make in (commands,painting):
            data=make()
            self.assertIn('"canvasBound":true',self.check_report(data))
            row=next(r for r in data["cases"][0]["exchanges"] if r["step"] in gate.drawing_steps)
            row["canvasBound"]=False
            self.check_report(data,False)
            del row["canvasBound"]
            self.check_report(data,False)

    def test_canvas_mode_and_non_drawing_binding(self):
        data=painting()
        data["drawingBounds"]="generic"
        self.check_report(data,False)
        data=critiques()
        data["cases"][0]["exchanges"][0]["canvasBound"]=True
        self.check_report(data,False)

    def test_native_scene_reports_do_not_claim_autonomous_artwork(self):
        data=scenes()
        output=self.check_report(data)
        self.assertIn('"renderedBy":"EXISTING_NATIVE_SCENE_TOOL"',output)
        self.assertIn('"allPassed":true',output)
        data["autonomousArtwork"]=True
        self.check_report(data,False)

    def test_valid_but_wrong_scene_parameters_not_accepted(self):
        data=scenes()
        case=data["cases"][0]
        case["parameters"]["mood"]="rose"
        self.check_report(data,False)
        case["checks"]["authorParameters"]=False
        case["passed"]=False
        self.assertIn('"allPassed":false',self.check_report(data,False))

    def test_scene_rejects_extra_parameters_in_report(self):
        data=scenes()
        data["cases"][0]["parameters"]["private"]="not allowed"
        self.check_report(data,False)

    def test_scene_checks_full_coverage_and_native_object_count(self):
        data=scenes()
        data["cases"][0]["metrics"]["painted"]-=1
        self.check_report(data,False)
        data=scenes()
        data["cases"][0]["objects"]+=1
        self.check_report(data,False)

    def test_spatial_report_separates_native_geometry_from_author_intent(self):
        data=spatial()
        self.assertIn('"renderedBy":"EXISTING_NATIVE_SPATIAL_TOOLS"',self.check_report(data))
        case=data["cases"][0]
        case["parameters"]["items"][0]["side"]="right"
        self.check_report(data,False)
        case["checks"]["authorParameters"]=False
        case["passed"]=False
        self.assertIn('"allPassed":false',self.check_report(data,False))

    def test_spatial_report_requires_preserved_origin_and_visible_change(self):
        data=spatial()
        case=data["cases"][1]
        case["baseLayers"]=1
        self.check_report(data,False)
        data=spatial()
        data["cases"][1]["visibleChanged"]=0
        self.check_report(data,False)

    def test_spatial_palette_mode_is_explicit_and_consistent(self):
        data=spatial()
        self.assertIn('"paletteAdaptedObjects":3',self.check_report(data))
        data["cases"][1]["paletteAdaptedObjects"]=0
        self.check_report(data,False)
        data=spatial()
        data["cases"][0]["paletteMode"]="atmosphere"
        self.check_report(data,False)
        data=spatial()
        data["cases"][1]["checks"]["paletteApplied"]=False
        self.check_report(data,False)

    def test_spatial_report_rejects_extra_item_fields(self):
        data=spatial()
        data["cases"][0]["parameters"]["items"][0]["private"]="not allowed"
        self.check_report(data,False)

    def test_lighting_is_a_native_tool_result_not_autonomous_art(self):
        data=lighting()
        self.assertIn('"renderedBy":"EXISTING_NATIVE_GROUND_EFFECTS"',self.check_report(data))
        data["scope"]="AUTONOMOUS_PAINTING"
        self.check_report(data,False)
        data=lighting()
        data["autonomousArtwork"]=True
        self.check_report(data,False)

    def test_lighting_rejects_invented_or_unavailable_variants(self):
        data=lighting()
        data["cases"][0]["choice"]="invented"
        self.check_report(data,False)
        data=lighting()
        data["cases"][0]["available"].remove(data["cases"][0]["choice"])
        self.check_report(data,False)
        data=lighting()
        data["cases"][0]["available"].append("private")
        self.check_report(data,False)

    def test_lighting_requires_visible_effects_and_consistent_layers(self):
        data=lighting()
        data["cases"][0]["effectPixels"]=0
        self.check_report(data,False)
        data=lighting()
        data["cases"][0]["reflectionLayers"]=0
        self.check_report(data,False)
        data=lighting()
        data["cases"][1]["shadowCommands"]=0
        self.check_report(data,False)

    def test_incomplete_painting_not_counted_as_success(self):
        data = painting()
        case = data["cases"][0]
        case["passed"] = False
        case["checks"]["fullSequence"] = False
        self.assertIn('"allPassed":false', self.check_report(data, False))


class ContinuityTraceTests(unittest.TestCase):
    def test_repair_scope_is_a_known_terminal_rejection(self):
        row={"step":"stage-3","accepted":False,"retryIndex":1,"rejectionCode":"repair_scope"}
        self.assertEqual(gate.attempt(row)["rejectionCode"],"repair_scope")

    def test_incomplete_foundation_is_known_and_cannot_be_retried_as_native_geometry(self):
        row={"step":"stage-1","accepted":False,"rejectionCode":"foundation_coverage"}
        self.assertEqual(gate.attempt(row)["rejectionCode"],"foundation_coverage")
        with self.assertRaises(AssertionError):
            self.trace(step="stage-1",code="foundation_coverage",primitive=True)

    def trace(self, step="stage-3", code="continuity_occlusion", mode="simplify", primitive=False):
        rows=[{"step":step,"contextId":"ctx","accepted":False,"rejectionCode":code},
              {"step":step,"contextId":"ctx-retry-1","accepted":True,"retryIndex":1}]
        exchanges=[{"step":step,"contextId":"ctx","sent":True},
                   {"step":step,"contextId":"ctx-retry-1","sent":True,"retryIndex":1}]
        if primitive:
            exchanges[1]["primitiveOnly"]=True
        return gate.validate_attempt_trace(rows,exchanges,1,False,mode,allow_focus_retry=True)

    def test_measured_continuity_retry_is_allowed_only_on_late_drawing(self):
        for step in ("stage-3","stage-4","stage-5"):
            for mode in ("native","simplify"):
                result=self.trace(step,mode=mode,primitive=(mode=="simplify"))
                self.assertEqual((result["retries"],result["recoveredStages"],result["simplifiedRetries"]),(1,1,int(mode=="simplify")))
        for step in ("plan","stage-1","stage-2","refine"):
            with self.assertRaises(AssertionError):
                self.trace(step)
        for code in ("other","layer_revision","context_or_envelope","repair_scope"):
            with self.assertRaises(AssertionError):
                self.trace(code=code)
        with self.assertRaises(AssertionError):
            self.trace(mode="no-change")
        with self.assertRaises(AssertionError):
            self.trace(mode="simplify",primitive=False)
        with self.assertRaises(AssertionError):
            self.trace(mode="native",primitive=True)

if __name__ == "__main__":
    unittest.main()
