"""Exercise installed OpenChat using a disposable account data directory."""
import base64
import hashlib
from contextlib import closing, contextmanager
import json
import os
from pathlib import Path
import re
import shutil
import socket
import sqlite3
import subprocess
import tempfile
import time
import unittest
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import ProxyHandler, Request, build_opener

OPENER = build_opener(ProxyHandler({}))


def setup(executable, *args, cwd):
    subprocess.run(
        [str(executable), "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", *args],
        cwd=cwd, check=True, timeout=120,
    )


@contextmanager
def serve(app, data):
    with socket.socket() as reserved:
        reserved.bind(("127.0.0.1", 0))
        port = reserved.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    with tempfile.TemporaryFile() as log:
        process = subprocess.Popen(
            [str(app), "-DataRoot", str(data), "-Port", str(port)],
            cwd=app.parent, stdout=log, stderr=log,
        )
        try:
            deadline = time.monotonic() + 60
            while process.poll() is None and time.monotonic() < deadline:
                try:
                    with OPENER.open(origin + "/", timeout=2) as response:
                        if b'id="root"' in response.read():
                            break
                except (URLError, TimeoutError):
                    pass
                time.sleep(0.25)
            else:
                raise RuntimeError(f"Installed OpenChat did not serve its app (exit {process.poll()}).")
            log.seek(0)
            match = re.search(rb"Server password: ([A-Za-z0-9_-]{32})", log.read())
            if not match:
                raise RuntimeError("Installed OpenChat did not set a session password.")
            authorization = "Basic " + base64.b64encode(b"opencode:" + match[1]).decode("ascii")

            def request(path, body=None, authenticate=True):
                headers = {"Content-Type": "application/json"}
                if authenticate:
                    headers["Authorization"] = authorization
                payload = json.dumps(body).encode() if body is not None else None
                with OPENER.open(Request(origin + path, payload, headers), timeout=10) as response:
                    return json.load(response)

            yield request
        finally:
            if process.poll() is None:
                subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"],
                               check=True, capture_output=True, timeout=15)
                process.wait(timeout=10)


class WindowsInstallerTest(unittest.TestCase):
    def test_install_upgrade_restore_uninstall(self):
        previous = Path(os.environ["OPENCHAT_OLDER_SETUP"]).resolve()
        current = Path(os.environ["OPENCHAT_CURRENT_SETUP"]).resolve()
        with tempfile.TemporaryDirectory(prefix="OpenChat installer ") as directory:
            root = Path(directory)
            app_dir = root / "program files"
            data = root / "user data"
            project = data / "workspace"
            project.mkdir(parents=True)
            settings = data / "config" / "opencode.json"
            settings.parent.mkdir()
            settings.write_text(json.dumps({"providers": {
                "fixture-local": {
                    "name": "Installer test model",
                    "package": "@opencode/ai/providers/openai-compatible",
                    "settings": {"baseURL": "http://127.0.0.1:1/v1", "apiKey": "fixture"},
                    "models": {"fixture": {"name": "Installer test model", "type": "chat",
                                           "limit": {"context": 8192, "output": 128}}},
                },
            }}), encoding="utf-8")
            config = settings.read_bytes()
            app = app_dir / "OpenChat.exe"
            engine = app_dir / "openchat-engine.exe"
            query = "?" + urlencode({"location[directory]": str(project)})

            setup(previous, f"/DIR={app_dir}", cwd=root)
            try:
                self.assertTrue(app.is_file())
                with engine.open("rb") as source:
                    old_digest = hashlib.file_digest(source, "sha256").hexdigest()
                with serve(app, data) as request:
                    with self.assertRaises(HTTPError) as denied:
                        request("/api/info", authenticate=False)
                    self.assertEqual(denied.exception.code, 401)
                    self.assertIn("pid", request("/api/info"))
                    session = request("/api/session" + query, {
                        "title": "OpenChat installer preservation check",
                        "location": {"directory": str(project)},
                        "model": {"providerID": "fixture-local", "id": "fixture"},
                        "agent": "build",
                    })["data"]
                    route = "/api/session/" + session["id"] + query
                db = data / "data" / "openchat.db"
                self.assertTrue(db.is_file())
                with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as connection:
                    self.assertEqual(connection.execute("PRAGMA quick_check").fetchall(), [("ok",)])
                backup = root / "data backup"
                shutil.copytree(data, backup)

                setup(current, f"/DIR={app_dir}", cwd=root)
                with engine.open("rb") as source:
                    new_digest = hashlib.file_digest(source, "sha256").hexdigest()
                if os.environ.get("OPENCHAT_REQUIRE_DIFFERENT_ENGINE") == "1":
                    self.assertNotEqual(old_digest, new_digest, "Upgrade did not replace the engine")
                self.assertEqual(settings.read_bytes(), config)
                with serve(app, data) as request:
                    self.assertEqual(request(route)["data"]["title"], session["title"])
                with closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as connection:
                    self.assertEqual(connection.execute("PRAGMA quick_check").fetchall(), [("ok",)])

                data.rename(root / "data before restore")
                shutil.copytree(backup, data)
                self.assertEqual(settings.read_bytes(), config)
                with serve(app, data) as request:
                    self.assertEqual(request(route)["data"]["id"], session["id"])
            finally:
                uninstaller, = app_dir.glob("unins*.exe")
                setup(uninstaller, cwd=root)

            self.assertFalse(app.exists())
            self.assertFalse((app_dir / "openchat-engine.exe").exists())
            self.assertTrue(db.is_file())
            self.assertEqual(settings.read_bytes(), config)


if __name__ == "__main__":
    unittest.main()
