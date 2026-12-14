"""Exercise the agent handoff without a paired computer or any private state."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

source = Path(__file__).resolve().parents[1] / "skills/myness/scripts/status.py"
spec = importlib.util.spec_from_file_location("handoff", source)
status = importlib.util.module_from_spec(spec)
spec.loader.exec_module(status)

SIMULATOR = "com.apple.iphonesimulator"


class StatusTests(unittest.TestCase):
    def context(self, respond, active=True):
        with tempfile.TemporaryDirectory() as folder:
            home = Path(folder)
            with patch.object(status, "lookup", return_value=source), patch.object(
                status, "api", side_effect=respond
            ):
                return status.context(home, active)

    def test_scoped_and_legacy_snapshots(self):
        for old in [True, False]:
            with self.subTest(old=old):
                seen = []
                index = {"hosts": [
                    {"id": "local", "name": "This Mac"},
                    {"id": "private-selector", "name": "Iris"},
                ]}
                local = {"host": "local", "devices": []}
                window = {"visible": True, "title": "Phone\n", "width": 390, "height": 844}
                remote = {"host": "private-selector", "devices": [
                    window, {**window, "title": "Hidden", "visible": False}
                ]}

                def request(_tool, op, **args):
                    seen.append(op)
                    if op == "hosts":
                        return index
                    self.assertEqual(op, "live")
                    if old:
                        return {"macs": [local, remote]}
                    return {"macs": [local if args["host"] == "local" else remote]}

                output = self.context(request)
                self.assertEqual(output["active"], [
                    {"mac": "Iris", "position": 1, "window": "Phone", "size": "390 × 844"}
                ])
                self.assertEqual(output["unavailable"], [])
                self.assertNotIn("private-selector", json.dumps(output))
                self.assertEqual(seen, ["hosts", "live"] if old else ["hosts", "live", "live"])

    def test_missing_peer_uses_only_read_operations_on_that_peer(self):
        def request(_tool, op, **args):
            if op == "hosts":
                return {"hosts": [{"id": "peer", "name": "Iris"}]}
            self.assertEqual(args["host"], "peer")
            if op == "live":
                return {"macs": [{"host": "local", "devices": []}]}
            if op == "catalog":
                return {"apps": [
                    {"count": 1, "id": "example.appearance"},
                    {"count": 0, "id": "org.android.emulator.window"},
                    {"count": 1, "id": SIMULATOR},
                ]}
            self.assertEqual(op, "windows")
            self.assertEqual(args["app"], SIMULATOR)
            return {"simulator": True, "windows": [
                {"visible": True, "title": "Device", "width": 390, "height": 844}
            ]}

        output = self.context(request)
        self.assertEqual(output["active"][0]["mac"], "Iris")
        self.assertEqual(len(output["active"]), 1)

    def test_missing_local_and_unavailable_peers_do_not_redirect(self):
        def request(_tool, op, **args):
            if op == "hosts":
                return {"hosts": [{"id": "local", "name": "This Mac"}, {"id": "peer", "name": "Iris"}]}
            self.assertEqual(op, "live")
            return {"macs": []} if args["host"] == "local" else {}

        output = self.context(request)
        self.assertEqual(output["active"], [])
        self.assertEqual(output["unavailable"], ["This Mac", "Iris"])

    def test_without_active_flag_only_host_list_is_requested(self):
        def request(_tool, op):
            self.assertEqual(op, "hosts")
            return {"hosts": []}

        self.assertNotIn("active", self.context(request, False))


if __name__ == "__main__":
    unittest.main()
