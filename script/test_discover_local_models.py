import importlib.util
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import unittest
from urllib.error import HTTPError

spec = importlib.util.spec_from_file_location("discover", Path(__file__).with_name("discover-local-models.py"))
discover = importlib.util.module_from_spec(spec)
spec.loader.exec_module(discover)


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.server.paths.append(self.path)
        if self.server.redirect:
            self.send_response(302)
            self.send_header("Location", "http://127.0.0.1:9/")
            self.end_headers()
            return
        data = {"models": [{"name": "qwen:7b", "size": 10}, {"name": "model:cloud"}, {"name": "remote", "remote_host": "https://example.org"}]} if self.path == "/api/tags" else {"data": [{"id": "local/model"}, {"id": "local/model"}]}
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())

    def log_message(self, *args):
        pass


class DiscoveryTest(unittest.TestCase):
    def setUp(self):
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.http.paths = []
        self.http.redirect = False
        self.addCleanup(self.http.server_close)
        worker = Thread(target=self.http.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(worker.join)
        self.addCleanup(self.http.shutdown)

    def test_ollama_filters_known_remote_models_and_builds_native_config(self):
        port = self.http.server_port
        found = discover.models("ollama", discover.catalog("ollama", port))
        self.assertEqual([item["id"] for item in found], ["qwen:7b"])
        config = discover.snippet("ollama", port, found, ["qwen:7b"])
        entry = config["providers"]["openchat-ollama"]
        self.assertEqual(entry["package"], "@opencode/ai/providers/openai-compatible")
        self.assertEqual(entry["settings"]["baseURL"], f"http://127.0.0.1:{port}/v1")
        self.assertEqual(entry["settings"]["apiKey"], "openchat-local")
        self.assertFalse(entry["models"]["qwen:7b"]["capabilities"]["tools"])
        with self.assertRaises(ValueError):
            discover.snippet("ollama", port, found, ["remote"])

    def test_lmstudio_deduplication_and_no_redirect(self):
        port = self.http.server_port
        found = discover.models("lmstudio", discover.catalog("lmstudio", port))
        self.assertEqual([item["id"] for item in found], ["local/model"])
        self.http.redirect = True
        with self.assertRaises(HTTPError):
            discover.catalog("lmstudio", port)
        self.assertEqual(self.http.paths, ["/v1/models", "/v1/models"])


if __name__ == "__main__":
    unittest.main()
