import io
import base64
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import tempfile
from threading import Thread
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit, parse_qs

from PIL import Image
import server


class Handler(BaseHTTPRequestHandler):
    def send_bytes(self, data, kind):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.path == "/queue":
            self.server.cancelled = data
            self.send_bytes(b'{}', "application/json")
        else:
            self.server.submitted = data
            self.send_bytes(b'{"prompt_id":"job-1","number":1}', "application/json")

    def do_GET(self):
        parts = urlsplit(self.path)
        if parts.path == "/history/job-1":
            self.send_bytes(json.dumps({"job-1": {"outputs": {"9": {"images": [
                {"filename": "result.png", "subfolder": "", "type": "output"},
                {"filename": "../hidden.png", "subfolder": "", "type": "output"}
            ], "videos": [{"filename": "clip.mp4", "subfolder": "", "type": "output"}]}}}}).encode(), "application/json")
        elif parts.path == "/queue":
            self.send_bytes(json.dumps({"queue_pending": self.server.pending}).encode(), "application/json")
        elif parts.path == "/view":
            self.server.selected = parse_qs(parts.query)
            self.send_bytes(self.server.media, "image/png")
        else:
            self.send_error(404)

    def log_message(self, *args):
        pass


class ComfyTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        (root / "demo.json").write_text(json.dumps({"1": {"class_type": "CLIPTextEncode", "inputs": {"text": "before"}}}))
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        buffer = io.BytesIO()
        Image.new("RGB", (40, 20), "red").save(buffer, format="PNG")
        self.http.media = buffer.getvalue()
        self.http.pending = [[1, "job-1"], [2, "foreign-job"]]
        self.addCleanup(self.http.server_close)
        thread = Thread(target=self.http.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.http.shutdown)
        for name, value in {"ROOT": root, "EXPORT_ROOT": root / "export", "BASE": f"http://127.0.0.1:{self.http.server_port}"}.items():
            ctx = patch.object(server, name, value)
            ctx.start()
            self.addCleanup(ctx.stop)
        server.JOBS.clear()
        self.addCleanup(server.JOBS.clear)

    def test_real_http_submission_preview_export(self):
        with self.assertRaises(ValueError):
            server.comfy_submit("demo.json", "1", "after")
        answer = server.comfy_submit("demo.json", "1", "after", True)
        self.assertEqual(self.http.submitted["prompt"]["1"]["inputs"]["text"], "after")
        self.assertEqual(answer["prompt_id"], "job-1")
        preview = server.comfy_preview("job-1", "9")
        self.assertEqual(preview.to_image_content().mimeType, "image/jpeg")
        self.assertEqual(self.http.selected["filename"], ["result.png"])
        with self.assertRaises(ValueError):
            server.comfy_export("job-1", "9")
        result = server.comfy_export("job-1", "9", confirmed=True)
        self.assertEqual(Path(result["path"]).read_bytes(), self.http.media)
        with self.assertRaises(FileExistsError):
            server.comfy_export("job-1", "9", confirmed=True)

    def test_download_resource_preserves_image_and_video_bytes(self):
        with self.assertRaises(ValueError):
            server.comfy_download("job-1", "9", confirmed=True)
        server.comfy_submit("demo.json", "1", "after", True)
        with self.assertRaises(ValueError):
            server.comfy_download("job-1", "9")
        resource = server.comfy_download("job-1", "9", confirmed=True)[0].resource
        self.assertEqual(resource.mimeType, "image/png")
        self.assertTrue(str(resource.uri).startswith("openchat-download://media/"))
        self.assertEqual(base64.b64decode(resource.blob), self.http.media)
        self.assertFalse(server.EXPORT_ROOT.exists())
        self.http.media = b"\x00\x00\x00\x18ftypmp42" + b"\0" * 32
        video = server.comfy_download("job-1", "9", kind="videos", confirmed=True)[0].resource
        self.assertEqual(video.mimeType, "video/mp4")
        self.assertEqual(base64.b64decode(video.blob), self.http.media)
        with self.assertRaises(ValueError):
            server.comfy_download("job-1", "9", 1, confirmed=True)

    def test_bounded_denoise_change_and_workflow_inspection(self):
        path = server.ROOT / "edit.json"
        graph = {
            "1": {"class_type": "CLIPTextEncode", "inputs": {"text": "before"}},
            "2": {"class_type": "KSampler", "inputs": {"denoise": 0.9, "steps": 20}},
            "3": {"class_type": "KSampler", "inputs": {"denoise": ["linked", 0]}},
        }
        path.write_text(json.dumps(graph))
        self.assertEqual(server.comfy_workflow_info("edit.json")["samplers"], [{"node_id": "2", "denoise": 0.9}])
        for node, value in (("2", -0.1), ("2", 1.1), ("2", float("nan")), ("3", 0.3), ("1", 0.3), (None, 0.3), ("2", None)):
            with self.assertRaises(ValueError):
                server.comfy_submit("edit.json", "1", "after", True, node, value)
        with self.assertRaises(ValueError):
            server.comfy_submit("edit.json", "1", "after", False, "2", 0.3)
        self.assertFalse(hasattr(self.http, "submitted"))
        server.comfy_submit("edit.json", "1", "after", True, "2", 0.3)
        self.assertEqual(self.http.submitted["prompt"]["2"]["inputs"], {"denoise": 0.3, "steps": 20})
        self.assertEqual(json.loads(path.read_text()), graph)

    def test_only_owned_pending_job_can_be_cancelled_or_inspected(self):
        with self.assertRaises(ValueError):
            server.comfy_result("job-1")
        with self.assertRaises(ValueError):
            server.comfy_cancel_queued("job-1", True)
        server.comfy_submit("demo.json", "1", "after", True)
        self.assertIn("outputs", server.comfy_result("job-1"))
        with self.assertRaises(ValueError):
            server.comfy_cancel_queued("job-1")
        with self.assertRaises(ValueError):
            server.comfy_cancel_queued("foreign-job", True)
        self.http.pending = [[2, "foreign-job"]]
        self.assertEqual(server.comfy_cancel_queued("job-1", True)["state"], "not_pending")
        self.assertFalse(hasattr(self.http, "cancelled"))
        self.http.pending = [[1, "job-1"], [2, "foreign-job"]]
        self.assertEqual(server.comfy_cancel_queued("job-1", True)["state"], "removal_requested")
        self.assertEqual(self.http.cancelled, {"delete": ["job-1"]})

    def test_unowned_and_traversal_rejected(self):
        with self.assertRaises(ValueError):
            server.comfy_preview("job-1", "9")
        server.comfy_submit("demo.json", "1", "after", True)
        with self.assertRaises(ValueError):
            server.comfy_preview("job-1", "9", 1)
        self.http.media = b"not an image"
        with self.assertRaises(Exception):
            server.comfy_preview("job-1", "9")


if __name__ == "__main__":
    unittest.main()
