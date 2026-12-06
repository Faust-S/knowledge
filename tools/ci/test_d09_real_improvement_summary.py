import hashlib
import json
import tempfile
import struct
import zlib
import unittest
from pathlib import Path

from d09_real_improvement_summary import check_pair, geometry_summary, GEOMETRY_KEYS, report_failure_location, check_construction, check_foundation

A, B, G = "a"*64, "b"*64, "c"*64

class PairTests(unittest.TestCase):
    def test_absent_or_keep_is_not_artistic_success(self):
        with tempfile.TemporaryDirectory() as tmp:
            case = {"blindReview": {"status": "not-eligible"}}
            self.assertEqual(check_pair(case, Path(tmp)), ("unavailable", False, False))
            case["improvement"] = {"status": "keep", "originUnchanged": True, "replayVerified": False,
                                   "commonRasterSha256": A, "resultRasterSha256": A}
            self.assertEqual(check_pair(case, Path(tmp)), ("keep", False, True))
            case["blindReview"]["status"] = "awaiting-independent-review"
            with self.assertRaises(ValueError):
                check_pair(case, Path(tmp))

    def test_refined_requires_real_pair_and_matching_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = root / "blind-review"
            folder.mkdir()
            pid = hashlib.sha256(("hop-painting-pair/1\n"+G+"\n"+B+"\n"+A).encode()).hexdigest()
            key = {"schema":"hop.painting-blind-key/1","pairId":pid,"goalSha256":G,
                   "A":{"branch":"improved","sha256":B},"B":{"branch":"common","sha256":A}}
            response = {"schema":"hop.painting-blind-response/1","pairId":pid,"overall":None,"reason":"",
                        "criteria":dict.fromkeys(["intent","composition","color","finish","coherence"])}
            (root/"review-key.json").write_text(json.dumps(key))
            (folder/"review-response.json").write_text(json.dumps(response))
            (folder/"review.html").write_text("synthetic test only")
            for name in ["before-refinement.png","improved.png"]:
                (root/name).write_bytes(b"\x89PNG\r\n\x1a\n")
            case = {"improvement":{"status":"refined","originUnchanged":True,"replayVerified":True,
                    "commonRasterSha256":A,"resultRasterSha256":B,"changed":1,"operations":1},
                    "blindReview":{"status":"awaiting-independent-review","pairId":pid}}
            self.assertEqual(check_pair(case, root), ("refined", True, True))
            key["A"]["sha256"]=A
            (root/"review-key.json").write_text(json.dumps(key))
            with self.assertRaises(ValueError):
                check_pair(case, root)
            case["blindReview"]["status"]="not-eligible"
            with self.assertRaises(ValueError):
                check_pair(case, root)

class GeometryTests(unittest.TestCase):
    def test_geometry_counts_are_bounded_and_match_reported_commands(self):
        safe = {"step":"stage-1","replyVerified":True,"structure":{"operationCount":3}}
        value = dict.fromkeys(GEOMETRY_KEYS, 0)
        value.update(operations=3, boxOverflow=1)
        self.assertEqual(geometry_summary({"geometry":value}, safe), value)
        for bad in [{**value,"boxOverflow":4},{**value,"operations":2},{**value,"unknown":0},
                    {**value,"axisOutside":True},{**value,"polygonRepeated":-1}]:
            with self.assertRaises(ValueError):
                geometry_summary({"geometry":bad}, safe)
        with self.assertRaises(ValueError):
            geometry_summary({}, safe)
        self.assertIsNone(geometry_summary({}, {"step":"plan","replyVerified":True,"structure":{"operationCount":None}}))

class DiagnosticLocationTests(unittest.TestCase):
    def test_location_is_public_and_contains_no_exception_or_report_text(self):
        try:
            geometry_summary({}, {"step":"stage-1","replyVerified":True,"structure":{"operationCount":3}})
        except ValueError as error:
            self.assertRegex(report_failure_location(error),r"^IMPROVEMENT:[0-9]+$")
        else:
            self.fail("Missing expected rejection")
        try:
            raise RuntimeError("PRIVATE_TEST_SENTINEL")
        except RuntimeError as error:
            self.assertEqual(report_failure_location(error),"UNKNOWN")

class ConstructionTests(unittest.TestCase):
    def candidate(self, directory):
        # An authored synthetic PNG, not a model result.
        rgba=bytes((11,22,33,255, 44,55,66,255, 0,0,0,0))*8192
        stride=192*4
        rows=b"".join(b"\0"+rgba[y*stride:(y+1)*stride] for y in range(128))
        def chunk(kind, payload):
            body=kind+payload
            return struct.pack(">I",len(payload))+body+struct.pack(">I",zlib.crc32(body))
        png=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",192,128,8,6,0,0,0))+chunk(b"IDAT",zlib.compress(rows))+chunk(b"IEND",b"")
        (directory/"before-refinement.png").write_bytes(png)
        case={"passed":False,"construction":{"stages":5,"undoVerified":True,
              "metrics":{"total":24576,"painted":16384,"colors":2,"layers":2,"strongEdges":100}},
              "improvement":{"commonRasterSha256":hashlib.sha256(rgba).hexdigest()}}
        rows=[{"step":step,"nativeAccepted":True,"replyVerified":True,"schemaConformant":True}
              for step in ["plan"]+["stage-"+str(i) for i in range(1,6)]]
        rows.append({"step":"refine","nativeAccepted":False})
        return case,rows,png

    def test_five_native_stages_are_measured_without_passing_failed_refinement(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory=Path(tmp)
            case,rows,_=self.candidate(directory)
            evidence=check_construction(case,directory,rows)
            self.assertEqual(evidence["nativeStages"],5)
            self.assertEqual((evidence["painted"],evidence["colors"]),(16384,2))
            self.assertTrue(evidence["rasterVerified"])
            self.assertFalse(case["passed"])
            rows[1]["replyVerified"]=False
            self.assertFalse(check_construction(case,directory,rows)["modelRepliesVerified"])

    def test_incomplete_construction_does_not_report_a_candidate(self):
        with tempfile.TemporaryDirectory() as tmp:
            rows=[{"step":"plan","nativeAccepted":True},{"step":"stage-1","nativeAccepted":False}]
            self.assertEqual(check_construction({},Path(tmp),rows),
                             {"nativeStages":0,"candidate":False,"rasterVerified":False})

    def test_rejects_false_metrics_corrupt_png_and_inconsistent_attempts(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory=Path(tmp)
            case,rows,png=self.candidate(directory)
            for key,bad in (("painted",16385),("colors",3),("total",24575)):
                old=case["construction"]["metrics"][key]
                case["construction"]["metrics"][key]=bad
                with self.assertRaises(ValueError):
                    check_construction(case,directory,rows)
                case["construction"]["metrics"][key]=old
            with self.assertRaises(ValueError):
                check_construction(case,directory,rows[:-2])
            path=directory/"before-refinement.png"
            corrupt=bytearray(png)
            corrupt[-1]^=1
            path.write_bytes(corrupt)
            with self.assertRaises(ValueError):
                check_construction(case,directory,rows)
            path.write_bytes(png)
            case["improvement"]["commonRasterSha256"]="a"*64
            with self.assertRaises(ValueError):
                check_construction(case,directory,rows)

class FoundationTests(unittest.TestCase):
    def test_calm_profile_is_distinct_and_requires_complete_coverage(self):
        full={"stage":1,"painted":24576,"total":24576}
        self.assertEqual(check_foundation("canvas-calm",[full],"canvas-calm")["mode"],"canvas-calm")
        for mode,stages in (("canvas",[full]),("canvas-calm",[{**full,"painted":24575}])):
            with self.assertRaises(ValueError):
                check_foundation(mode,stages,"canvas-calm")

    def test_explicit_opaque_exercise_never_accepts_a_partial_first_stage(self):
        full={"stage":1,"painted":24576,"total":24576}
        partial={**full,"painted":1344}
        self.assertEqual(check_foundation("canvas",[full],"canvas"),
                         {"mode":"canvas","accepted":True,"painted":24576,"total":24576})
        self.assertFalse(check_foundation("canvas",[],"canvas")["accepted"])
        self.assertEqual(check_foundation("free",[partial])["painted"],1344)
        for mode,stages,expected in (("canvas",[partial],"canvas"),("free",[full],"canvas"),
                                      ("other",[full],None),("canvas",[{**full,"stage":2}],"canvas")):
            with self.assertRaises(ValueError):
                check_foundation(mode,stages,expected)

if __name__ == "__main__":
    unittest.main()
