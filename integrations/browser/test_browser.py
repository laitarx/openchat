import importlib.util
import json
import os
from pathlib import Path
import shutil
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import unittest

spec = importlib.util.spec_from_file_location("configure_browser", Path(__file__).with_name("configure.py"))
configure = importlib.util.module_from_spec(spec)
spec.loader.exec_module(configure)


class BrowserConfigTest(unittest.TestCase):
    def test_requires_trusted_local_package_and_disabled_config(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            node = root / "node"
            node.touch()
            cli = root / "cli.js"
            cli.touch()
            (root / "package.json").write_text('{"name":"@playwright/mcp"}')
            entry = configure.browser_config(str(node), cli, root / "output")["mcp"]["servers"]["openchat_browser"]
            self.assertTrue(entry["disabled"])
            self.assertFalse(entry["codemode"])
            self.assertIn("--isolated", entry["command"])
            self.assertIn("--sandbox", entry["command"])
            self.assertIn("--headless", entry["command"])
            for value in ("--extension", "--no-sandbox", "--storage-state", "--user-data-dir"):
                self.assertNotIn(value, entry["command"])
            (root / "package.json").write_text('{"name":"other"}')
            with self.assertRaises(ValueError):
                configure.browser_config(str(node), cli, root / "output")


class Page(BaseHTTPRequestHandler):
    def do_GET(self):
        body = b"""<!doctype html><html><head><title>OpenChat browser fixture</title></head><body>
        <button onclick="document.getElementById('result').textContent='Clicked successfully'">Test button</button>
        <p id="result">Waiting</p></body></html>"""
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


@unittest.skipUnless(os.environ.get("OPENCHAT_PLAYWRIGHT_CLI"), "requires explicitly installed Playwright MCP")
class BrowserTransportTest(unittest.IsolatedAsyncioTestCase):
    async def test_real_navigation_and_snapshot_over_mcp(self):
        from mcp import ClientSession, StdioServerParameters
        from mcp.client.stdio import stdio_client
        http = ThreadingHTTPServer(("127.0.0.1", 0), Page)
        self.addCleanup(http.server_close)
        thread = Thread(target=http.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(http.shutdown)
        with tempfile.TemporaryDirectory() as tmp:
            cli = Path(os.environ["OPENCHAT_PLAYWRIGHT_CLI"])
            entry = configure.browser_config(shutil.which("node"), cli, Path(tmp))["mcp"]["servers"]["openchat_browser"]
            command = entry["command"]
            params = StdioServerParameters(command=command[0], args=command[1:], env=dict(os.environ))
            async with stdio_client(params) as (reader, writer):
                async with ClientSession(reader, writer) as session:
                    await session.initialize()
                    tools = await session.list_tools()
                    self.assertIn("browser_navigate", {tool.name for tool in tools.tools})
                    result = await session.call_tool("browser_navigate", {"url": f"http://127.0.0.1:{http.server_port}/"})
                    self.assertFalse(result.isError, result.content)
                    snapshot = await session.call_tool("browser_snapshot", {})
                    self.assertFalse(snapshot.isError, snapshot.content)
                    self.assertIn("Test button", str(snapshot.content))
                    self.assertIn("Waiting", str(snapshot.content))
                    await session.call_tool("browser_close", {})


if __name__ == "__main__":
    unittest.main()
