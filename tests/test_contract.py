import json
import unittest
from pathlib import Path

from dreamwork.models import Claim, overlap


class Contract(unittest.TestCase):
    def test_two_apps_same_source(self):
        path = Path(__file__).resolve().parents[1] / "fixtures/shared-repository.json"
        events = json.loads(path.read_text())
        self.assertEqual(
            len(
                {
                    (
                        e["project_id"],
                        e["repository"],
                        e["branch"],
                        e["commit"],
                        e["pull_request"],
                        e["run_id"],
                    )
                    for e in events
                }
            ),
            1,
        )
        self.assertEqual(len({e["event_id"] for e in events}), 2)
        statuses = {
            (e["project_id"], e["app_id"], e["kind"], e["run_id"]): e["status"] for e in events
        }
        self.assertEqual(
            {k[1]: v for k, v in statuses.items()},
            {"swiftbot-mac": "succeeded", "swiftbot-helper": "failed"},
        )

    def test_paths_use_whole_segments(self):
        plan = Claim(title="Patch", paths=["./App//Auth.swift", "app/auth.swift", "Docs/"])
        self.assertEqual(plan.paths, ["App/Auth.swift", "Docs"])
        self.assertEqual(
            overlap(plan.paths, ["app/auth.swift", "Docs/intro.md"]),
            ["App/Auth.swift", "Docs/intro.md"],
        )
        self.assertFalse(overlap(plan.paths, ["Docs2", "App/Auth.swift.bak"]))
