import tempfile
import unittest
from pathlib import Path

import release


class ReleaseTest(unittest.TestCase):
    def test_snapshot_retry_and_checksum(self):
        tables = {
            "state-totals": [{"state": "VA", "amount": "20.01", "rows": 2, "loaded_member_votes": 0}],
            "payer-audit": [{"family": "Example", "amount": "20", "rows": 2, "states": "VA"}],
        }
        totals = release.calculate(tables, "state_aggregate")
        scope = {"read_at": "2026-11-26T00:00:00Z"}
        with tempfile.TemporaryDirectory() as tmp:
            root = release.write_release(Path(tmp), scope, "state_aggregate", tables, totals)
            self.assertEqual(root, release.write_release(Path(tmp), scope, "state_aggregate", tables, totals))
            self.assertEqual(totals, release.verify_release(root))
            (root / "state-totals.csv").write_text("modified")
            with self.assertRaisesRegex(ValueError, "Checksum mismatch"):
                release.verify_release(root)

    def test_roll_numbers_are_scoped_to_session_and_partial_coverage(self):
        votes = [
            {"outcome_id": "1", "chamber": "house", "congress": 119, "session": session,
             "roll_number": 10, "vote_date": "2026-11-26", "question": "Cloture", "source_url": "fixture"}
            for session in [1, 2, 2]
        ]
        rolls = release.get_rolls(votes)
        self.assertEqual([1, 2], [roll["loaded_rows"] for roll in rolls])
        self.assertTrue(all(roll["scope"] == "loaded_members" for roll in rolls))


if __name__ == "__main__":
    unittest.main()
