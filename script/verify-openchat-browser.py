"""Run the scoped browser tests against a real source server and isolated data."""
import base64
import importlib.util
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener

spec = importlib.util.spec_from_file_location("launcher", Path(__file__).with_name("start-openchat.py"))
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)


def main():
    bun = shutil.which("bun")
    if not bun or not launcher.APP_INDEX.is_file():
        raise RuntimeError("Install Bun and build the app first.")
    with tempfile.TemporaryDirectory(prefix="openchat-browser-") as directory:
        root = Path(directory).resolve()
        data = root / "isolated"
        project = root / "project"
        project.mkdir()
        env = launcher.isolated_environment(data, dict(os.environ))
        launcher.prepare(data, env)
        password = "openchat-preview-browser-fixture"
        env.update({"OPENCODE_PASSWORD": password, "OPENCODE_DISABLE_MODELS_FETCH": "true",
                    "OPENCODE_DISABLE_FILEWATCHER": "true", "OPENCODE_CONFIG_PROJECT_DISABLE": "true"})
        with socket.socket() as reserved:
            reserved.bind(("127.0.0.1", 0))
            port = reserved.getsockname()[1]
        origin = f"http://127.0.0.1:{port}"
        command = launcher.server_command(bun, port)
        with (root / "server.log").open("wb") as log, subprocess.Popen(
            command, cwd=launcher.REPO, env=env, stdout=log, stderr=log,
        ) as server:
            try:
                opener = build_opener(ProxyHandler({}))
                deadline = time.monotonic() + 60
                while server.poll() is None and time.monotonic() < deadline:
                    try:
                        with opener.open(origin, timeout=2) as response:
                            if b'id="root"' in response.read():
                                break
                    except (URLError, TimeoutError):
                        pass
                    time.sleep(0.25)
                else:
                    raise RuntimeError("OpenChat engine did not serve the built application:\n"
                                       + (root / "server.log").read_text(errors="replace")[-3000:])
                test_environment = {
                    **os.environ,
                    "PLAYWRIGHT_BASE_URL": origin,
                    "OPENCHAT_TEST_BROWSER_PROJECT": project.as_posix(),
                    "OPENCHAT_TEST_BROWSER_AUTH": base64.b64encode(f"opencode:{password}".encode()).decode(),
                }
                subprocess.run([bun, "run", "test:e2e", "--project", "chromium", "--grep", "OpenChat live browser",
                                "--workers", "1", "--retries", "0"],
                               cwd=launcher.REPO / "packages" / "app", env=test_environment, check=True, timeout=150)
            finally:
                if server.poll() is None:
                    if os.name == "nt":
                        subprocess.run(["taskkill", "/PID", str(server.pid), "/T", "/F"],
                                       capture_output=True, check=True, timeout=15)
                    else:
                        server.terminate()
                    server.wait(timeout=10)


if __name__ == "__main__":
    main()
