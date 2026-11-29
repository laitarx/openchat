import base64
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
import unittest
from urllib.error import HTTPError, URLError
from urllib.request import Request, ProxyHandler, build_opener

spec = importlib.util.spec_from_file_location("launcher", Path(__file__).with_name("start-openchat.py"))
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)


class LauncherTest(unittest.TestCase):
    def test_isolated_paths_and_no_inherited_opencode_settings(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve() / "space and عربي"
            env = launcher.isolated_environment(root, {
                "PATH": "bin", "OPENCODE_DB": "/other.db", "OPENCODE_PASSWORD": "other password",
                "OPENCODE_CONFIG": "existing.json", "VITE_SECRET": "secret", "SENTRY_AUTH_TOKEN": "secret",
                "XDG_DATA_HOME": "/original-data",
            })
            launcher.prepare(root, env)
            self.assertEqual(env["PATH"], "bin")
            self.assertEqual(env["OPENCODE_DB"], str(root / "data" / "openchat.db"))
            self.assertEqual(env["OPENCODE_CONFIG_DIR"], str(root / "config"))
            self.assertTrue((root / "config").is_dir())
            for name in ("OPENCODE_PASSWORD", "OPENCODE_CONFIG", "VITE_SECRET", "SENTRY_AUTH_TOKEN"):
                self.assertNotIn(name, env)
            self.assertEqual(launcher.server_command("bun", 44180)[-4:], ["--hostname", "127.0.0.1", "--port", "44180"])

    def test_port_conflict_is_detected(self):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1", 0))
            sock.listen()
            with self.assertRaises(OSError):
                launcher.ensure_free(sock.getsockname()[1])

    @unittest.skipUnless(os.environ.get("OPENCHAT_TEST_LAUNCH") == "1", "requires built source app")
    def test_real_engine_serves_built_web_app_with_auth(self):
        portable = os.environ.get("OPENCHAT_TEST_PORTABLE_EXE")
        if portable:
            self.assertTrue(Path(portable).is_file())
        else:
            self.assertTrue(launcher.APP_INDEX.is_file())
            self.assertIsNotNone(shutil.which("bun"))
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve() / "isolated"
            env = launcher.isolated_environment(root, dict(os.environ))
            launcher.prepare(root, env)
            env.update({"OPENCODE_PASSWORD": "fixture-password-only", "OPENCODE_DISABLE_MODELS_FETCH": "true",
                        "OPENCODE_DISABLE_FILEWATCHER": "true", "OPENCODE_CONFIG_PROJECT_DISABLE": "true"})
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]
            origin = f"http://127.0.0.1:{port}"
            opener = build_opener(ProxyHandler({}))
            with tempfile.TemporaryFile() as log:
                command = [portable, "serve", "--hostname", "127.0.0.1", "--port", str(port)] if portable else launcher.server_command(shutil.which("bun"), port)
                process = subprocess.Popen(command, cwd=root if portable else launcher.REPO, env=env,
                                           stdout=log, stderr=log, stdin=subprocess.DEVNULL)
                try:
                    deadline = time.monotonic() + 45
                    shell = None
                    while time.monotonic() < deadline and process.poll() is None:
                        try:
                            with opener.open(origin + "/", timeout=2) as response:
                                shell = response.read().decode("utf-8")
                            break
                        except (URLError, TimeoutError):
                            time.sleep(0.25)
                    if shell is None:
                        log.seek(0)
                        self.fail("Source server did not serve the built UI:\n" + log.read()[-3000:].decode(errors="replace"))
                    self.assertIn('id="root"', shell)
                    with self.assertRaises(HTTPError) as error:
                        opener.open(origin + "/api/info", timeout=5)
                    self.assertEqual(error.exception.code, 401)
                    authorization = "Basic " + base64.b64encode(b"opencode:fixture-password-only").decode()
                    with opener.open(Request(origin + "/api/info", headers={"Authorization": authorization}), timeout=5) as response:
                        self.assertEqual(response.status, 200)
                        self.assertIn("pid", json.load(response))
                    self.assertTrue((root / "data" / "openchat.db").is_file())
                finally:
                    if process.poll() is None:
                        process.terminate()
                        try:
                            process.wait(timeout=10)
                        except subprocess.TimeoutExpired:
                            process.kill()
                            process.wait(timeout=5)


if __name__ == "__main__":
    unittest.main()
