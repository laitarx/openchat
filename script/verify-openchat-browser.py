"""Run the scoped browser tests against a real source server and isolated data."""
import base64
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.error import URLError
from urllib.parse import urlsplit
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
        model_origin = os.environ.get("OPENCHAT_TEST_MODEL_ORIGIN")
        if model_origin:
            model_url = urlsplit(model_origin)
            if model_url.scheme != "http" or model_url.hostname != "127.0.0.1" or not model_url.port:
                raise ValueError("The optional test model must listen on HTTP loopback.")
            (data / "config" / "opencode.json").write_text(json.dumps({
                "model": "openchat-field/smollm2",
                "providers": {
                    "openchat-field": {
                        "name": "Field llama.cpp",
                        "package": "@opencode/ai/providers/openai-compatible",
                        "settings": {"baseURL": model_origin + "/v1", "apiKey": "openchat-loopback-fixture"},
                        "models": {"smollm2": {"name": "SmolLM2 field fixture", "type": "chat",
                                                "limit": {"context": 8192, "output": 64}}},
                    },
                },
                "agents": {"build": {
                    "system": "Answer the prompt using the supplied memory. Reply with one word when requested.",
                    "model": "openchat-field/smollm2",
                    "permissions": [{"action": "*", "resource": "*", "effect": "deny"}],
                }},
            }), encoding="utf-8")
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
                            shell = response.read()
                            if b'id="root"' in shell:
                                break
                    except (URLError, TimeoutError):
                        pass
                    time.sleep(0.25)
                else:
                    raise RuntimeError("OpenChat engine did not serve the built application:\n"
                                       + (root / "server.log").read_text(errors="replace")[-3000:])
                entry = re.search(rb'<script[^>]+src="(/_assets/[^"]+\.js)"', shell)
                if not entry:
                    raise RuntimeError("The served application is missing its JavaScript entry point.")
                with opener.open(origin + entry[1].decode("ascii"), timeout=5) as asset:
                    content_type = asset.headers.get_content_type()
                    if content_type not in {"application/javascript", "text/javascript"}:
                        raise RuntimeError(f"Application entry point returned {content_type} instead of JavaScript.")
                    if asset.read(1) == b"":
                        raise RuntimeError("Application entry point returned an empty response.")
                test_environment = {
                    **os.environ,
                    "PLAYWRIGHT_BASE_URL": origin,
                    "PLAYWRIGHT_BUILD": "1",
                    # Location-scoped catalog entries are keyed by the engine's native directory spelling.
                    "OPENCHAT_TEST_BROWSER_PROJECT": str(project),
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
