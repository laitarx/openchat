import os
import unittest
from unittest.mock import patch
import server


class PythonTest(unittest.TestCase):
    def test_consent_and_bounds(self):
        with patch.object(server, "bounded_execute") as execute:
            for args in [("print(1)", False, 10), ("", True, 10), ("x" * 24001, True, 10), ("print(1)", True, 21)]:
                with self.assertRaises(ValueError):
                    server.run_python(*args)
            execute.assert_not_called()

    def test_command_is_fixed_and_has_no_host_mounts(self):
        args = server.run_command("openchat-python-test")
        for required in ("--network=none", "--read-only", "--cap-drop=ALL",
                         "--security-opt=no-new-privileges=true", "--pull=never",
                         "--memory=128m", "--pids-limit=32", "--user=65534:65534"):
            self.assertIn(required, args)
        self.assertNotIn("--privileged", args)
        self.assertNotIn("-v", args)
        self.assertNotIn("--mount", args)
        self.assertEqual(args[-6:], [server.IMAGE, "python", "-I", "-B", "-u", "-"])

    def test_cleanup_race_requires_verified_absence(self):
        import subprocess
        busy = subprocess.CompletedProcess([], 1, b"", b"removal is already in progress")
        missing = subprocess.CompletedProcess([], 1, b"", b"Error: No such object: test")
        with patch.object(server.subprocess, "run", side_effect=[busy, missing]) as call:
            self.assertTrue(server.cleanup_container("openchat-python-test", {}))
            self.assertEqual(call.call_count, 2)
        with patch.object(server.subprocess, "run", return_value=subprocess.CompletedProcess([], 1, b"", b"Cannot connect to Docker daemon")), patch.object(server.time, "sleep"):
            self.assertFalse(server.cleanup_container("openchat-python-test", {}))

    @unittest.skipUnless(os.environ.get("OPENCHAT_TEST_DOCKER") == "1", "requires prepared local Docker")
    def test_real_container_exec_and_isolation(self):
        result = server.run_python("import os, statistics\nprint(statistics.mean([2,4,6]))\nprint(os.getuid())\nprint(os.path.exists('/var/run/docker.sock'))\nprint(os.listdir('/sys/class/net'))", True)
        self.assertEqual(result["status"], "completed", result)
        self.assertIn("4\n65534\nFalse\n", result["stdout"])
        self.assertIn("['lo']", result["stdout"])
        self.assertTrue(result["container_cleanup_confirmed"])

    @unittest.skipUnless(os.environ.get("OPENCHAT_TEST_DOCKER") == "1", "requires prepared local Docker")
    def test_real_container_timeout_and_output_cap(self):
        timeout = server.run_python("import time\ntime.sleep(10)", True, 2)
        self.assertEqual(timeout["status"], "timeout", timeout)
        self.assertTrue(timeout["container_cleanup_confirmed"])
        result = server.run_python("print('x'*100000)", True)
        self.assertEqual(result["status"], "output_limit", result)
        self.assertLessEqual(len(result["stdout"].encode()) + len(result["stderr"].encode()), server.MAX_OUTPUT)
        self.assertTrue(result["container_cleanup_confirmed"])


if __name__ == "__main__":
    unittest.main()
