import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from d09_real_improvement_summary import check_pair, geometry_summary, GEOMETRY_KEYS, report_failure_location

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

if __name__ == "__main__":
    unittest.main()
