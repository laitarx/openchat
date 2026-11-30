import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlsplit, parse_qs
import unittest
from unittest.mock import patch

import server


class SearchHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.server.paths.append(self.path)
        if self.server.redirect:
            self.send_response(302)
            self.send_header("Location", "http://127.0.0.1:9/private")
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"results": [
            {"url": "https://example.org/a", "title": "<b>Title</b>", "content": "Snippet"},
            {"url": "https://example.org/a", "title": "Duplicate"},
            {"url": "javascript:alert(1)"},
            {"url": "https://user:pass@example.org/secret"},
            {"url": "https://example.net/b", "title": "Second"},
        ]}).encode())

    def log_message(self, *args):
        pass


class SearchTest(unittest.TestCase):
    def setUp(self):
        self.http = ThreadingHTTPServer(("127.0.0.1", 0), SearchHandler)
        self.http.paths = []
        self.http.redirect = False
        self.addCleanup(self.http.server_close)
        thread = Thread(target=self.http.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(self.http.shutdown)
        self.patch = patch.object(server, "BASE", f"http://127.0.0.1:{self.http.server_port}")
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def test_real_http_encoding_and_result_filter(self):
        answer = server.search_web("اختبار & test", language="ar", category="news", time_range="week")
        query = parse_qs(urlsplit(self.http.paths[0]).query)
        self.assertEqual(query["q"], ["اختبار & test"])
        self.assertEqual(query["format"], ["json"])
        self.assertEqual(query["safesearch"], ["2"])
        self.assertEqual(query["time_range"], ["week"])
        self.assertEqual([item["url"] for item in answer["results"]], ["https://example.org/a", "https://example.net/b"])
        self.assertEqual(answer["results"][0]["title"], "Title")

    def test_arxiv_legacy_identifiers_use_the_same_https_abstract(self):
        hits = server.results({"results": [
            {"url": "http://arxiv.org/abs/1206.1706v1"},
            {"url": "https://arxiv.org/abs/1206.1706v1"},
            {"url": "http://example.org/abs/1206.1706v1"},
        ]}, 5)
        self.assertEqual([hit["url"] for hit in hits], [
            "https://arxiv.org/abs/1206.1706v1",
            "http://example.org/abs/1206.1706v1",
        ])

    def test_source_requires_recent_id_and_confirmation(self):
        hit = server.search_web("test")["results"][0]
        with self.assertRaises(ValueError):
            server.read_search_source(hit["source_id"])
        with self.assertRaises(ValueError):
            server.read_search_source("unknown", True)
        with patch.object(server, "read_source", return_value={"text": "Source evidence"}) as read:
            result = server.read_search_source(hit["source_id"], True)
            read.assert_called_once_with("https://example.org/a")
            self.assertEqual(result["text"], "Source evidence")

    def test_redirect_is_not_followed(self):
        self.http.redirect = True
        with self.assertRaises(RuntimeError):
            server.search_web("test")
        self.assertEqual(len(self.http.paths), 1)

    def test_invalid_query_never_requests(self):
        with self.assertRaises(ValueError):
            server.search_web("")
        self.assertEqual(self.http.paths, [])


if __name__ == "__main__":
    unittest.main()
