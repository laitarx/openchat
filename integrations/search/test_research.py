import asyncio
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import threading
import unittest
from urllib.parse import parse_qs, urlsplit
from unittest.mock import patch
import server


class Progress:
    def __init__(self):
        self.events = []
    async def report_progress(self, progress, total, message):
        self.events.append((progress, total, message))


def hit(url, identifier):
    return {"url": url, "source_id": identifier, "title": identifier, "snippet": "unverified"}


class ResearchTest(unittest.IsolatedAsyncioTestCase):
    async def test_deduplication_domain_diversity_and_progress(self):
        progress = Progress()
        results = [
            {"results": [hit("https://example.org/a", "one"), hit("https://example.org/b", "two")]},
            {"results": [hit("https://example.org/a", "three"), hit("https://example.net/c", "four")]},
        ]
        with patch.object(server, "search_web", side_effect=results), patch.object(
            server, "read_search_source", side_effect=lambda source_id, _: {"status": "fetched_text", "text": source_id}
        ) as read:
            data = await server.research_collect(["query A", "query B"], progress, max_sources=2, confirmed=True)
        self.assertEqual([item["url"] for item in data["evidence"]], ["https://example.org/a", "https://example.net/c"])
        self.assertEqual(data["fetched_source_count"], 2)
        self.assertEqual(read.call_count, 2)
        self.assertEqual(progress.events[-1][:2], (4, 4))

    async def test_partial_errors_and_consent(self):
        progress = Progress()
        with patch.object(server, "search_web") as search:
            with self.assertRaises(ValueError):
                await server.research_collect(["a", "b"], progress)
            search.assert_not_called()
        with patch.object(server, "search_web", side_effect=[RuntimeError("offline"), {"results": [hit("https://example.org/a", "a")]}]), patch.object(
            server, "read_search_source", side_effect=RuntimeError("blocked")
        ):
            result = await server.research_collect(["a", "b"], progress, confirmed=True)
        self.assertEqual(result["fetched_source_count"], 0)
        self.assertEqual([item["stage"] for item in result["errors"]], ["search", "read"])

    async def test_approved_fallback_and_query_provenance(self):
        progress = Progress()
        hits = [
            {"results": [hit("https://example.org/a", "a"), hit("https://example.org/b", "b")]},
            {"results": [hit("https://example.org/a", "duplicate"), hit("https://example.net/c", "c"), hit("https://example.com/d", "d")]},
        ]
        with patch.object(server, "search_web", side_effect=hits), patch.object(
            server, "read_search_source", side_effect=[
                RuntimeError("blocked"),
                {"status": "no_extractable_text", "text": ""},
                {"status": "fetched_text", "text": "first"},
                {"status": "fetched_text", "text": "second"},
            ]
        ) as read:
            data = await server.research_collect(["one", "two"], progress, max_sources=2, confirmed=True, max_attempts=4)
        self.assertEqual(read.call_count, 4)
        self.assertEqual(data["attempted_source_count"], 4)
        self.assertEqual(data["fetched_source_count"], 2)
        self.assertEqual(data["fetched_domain_count"], 2)
        self.assertTrue(data["target_met"])
        self.assertEqual(data["evidence"][0]["matched_queries"], ["two"])
        self.assertEqual(progress.events[-1][:2], (6, 6))

    async def test_budget_validation_and_stop_after_target(self):
        progress = Progress()
        with patch.object(server, "search_web") as search:
            for budget in (0, 11):
                with self.assertRaises(ValueError):
                    await server.research_collect(["a", "b"], progress, max_sources=2, confirmed=True, max_attempts=budget)
            search.assert_not_called()
        hits = {"results": [hit("https://example.org/a", "a"), hit("https://example.net/b", "b")]}
        with patch.object(server, "search_web", return_value=hits), patch.object(
            server, "read_search_source", return_value={"status": "fetched_text", "text": "content"}
        ) as read:
            data = await server.research_collect(["a", "b"], progress, max_sources=1, confirmed=True, max_attempts=2)
        self.assertEqual(read.call_count, 1)
        self.assertEqual(data["source_attempt_budget"], 2)
        self.assertEqual(data["evidence"][0]["matched_queries"], ["a", "b"])
        self.assertTrue(data["target_met"])


    async def test_strict_domain_target_reports_partial_without_reusing_successful_host(self):
        progress = Progress()
        hits = {"results": [hit("https://example.org/a", "a"), hit("https://example.org/b", "b")]}
        with patch.object(server, "search_web", return_value=hits), patch.object(
            server, "read_search_source", return_value={"status": "fetched_text", "text": "content"}
        ) as read:
            data = await server.research_collect(["a", "b"], progress, max_sources=2, confirmed=True,
                                                 max_attempts=4, distinct_domains=True)
        self.assertEqual(read.call_count, 1)
        self.assertEqual(data["fetched_source_count"], 1)
        self.assertEqual(data["fetched_domain_count"], 1)
        self.assertTrue(data["distinct_domains_required"])
        self.assertFalse(data["target_met"])
        self.assertEqual(progress.events[-1][:2], (6, 6))

    async def test_strict_domain_target_can_retry_failed_host(self):
        progress = Progress()
        hits = {"results": [hit("https://example.org/a", "a"), hit("https://example.org/b", "b"),
                            hit("https://example.net/c", "c")]}
        with patch.object(server, "search_web", return_value=hits), patch.object(
            server, "read_search_source", side_effect=[RuntimeError("blocked"),
                {"status": "fetched_text", "text": "net"}, {"status": "fetched_text", "text": "org"}]
        ) as read:
            data = await server.research_collect(["a", "b"], progress, max_sources=2, confirmed=True,
                                                 max_attempts=3, distinct_domains=True)
        self.assertEqual([call.args[0] for call in read.call_args_list], ["a", "c", "b"])
        self.assertEqual(data["fetched_domain_count"], 2)
        self.assertTrue(data["target_met"])

    async def test_cancellation_during_search_stops_subsequent_stages(self):
        progress = Progress()
        started = asyncio.Event()
        finished = asyncio.Event()
        release = threading.Event()
        loop = asyncio.get_running_loop()

        def blocked_search(*args, **kwargs):
            loop.call_soon_threadsafe(started.set)
            try:
                release.wait(5)
                return {"results": [hit("https://example.org/a", "a")]}
            finally:
                loop.call_soon_threadsafe(finished.set)

        with patch.object(server, "search_web", side_effect=blocked_search) as search, patch.object(
            server, "read_search_source"
        ) as read:
            task = asyncio.create_task(server.research_collect(["a", "b"], progress, confirmed=True))
            try:
                await asyncio.wait_for(started.wait(), 3)
                task.cancel()
                with self.assertRaises(asyncio.CancelledError):
                    await asyncio.wait_for(task, 3)
            finally:
                release.set()
                await asyncio.wait_for(finished.wait(), 3)
            self.assertEqual(search.call_count, 1)
            read.assert_not_called()
            self.assertEqual(len(progress.events), 1)


    async def test_mcp_transport_cancellation_stops_followup_query(self):
        first_started = threading.Event()
        first_finished = threading.Event()
        release = threading.Event()
        unexpected = threading.Event()

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                query = parse_qs(urlsplit(self.path).query).get("q", [""])[0]
                if query == "first":
                    first_started.set()
                    release.wait(10)
                elif query == "second":
                    unexpected.set()
                body = b'{"results":[]}'
                try:
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                finally:
                    if query == "first":
                        first_finished.set()

            def log_message(self, *args):
                pass

        http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        process = None
        try:
            process = await asyncio.create_subprocess_exec(
                sys.executable, str(Path(__file__).with_name("server.py")),
                env={**os.environ, "OPENCHAT_SEARCH_PORT": str(http.server_port)},
                stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
            )

            async def send(message):
                process.stdin.write((json.dumps({"jsonrpc": "2.0", **message}) + "\n").encode())
                await process.stdin.drain()

            async def response(request_id):
                while True:
                    line = await asyncio.wait_for(process.stdout.readline(), 8)
                    self.assertTrue(line, "MCP server exited without a response")
                    message = json.loads(line)
                    if message.get("id") == request_id:
                        self.assertNotIn("error", message)
                        return message["result"]

            await send({"id": 1, "method": "initialize", "params": {
                "protocolVersion": "2025-03-26", "capabilities": {},
                "clientInfo": {"name": "openchat-cancellation-test", "version": "1"},
            }})
            await response(1)
            await send({"method": "notifications/initialized"})
            await send({"id": 2, "method": "tools/call", "params": {
                "name": "research_collect", "arguments": {
                    "queries": ["first", "second"], "max_sources": 1, "confirmed": True,
                },
            }})
            self.assertTrue(await asyncio.to_thread(first_started.wait, 5))
            await send({"method": "notifications/cancelled", "params": {
                "requestId": 2, "reason": "User cancelled the research",
            }})
            # A separate request must still be served while the old HTTP worker is blocked.
            await send({"id": 3, "method": "tools/list", "params": {}})
            self.assertTrue((await response(3))["tools"])
            release.set()
            self.assertTrue(await asyncio.to_thread(first_finished.wait, 5))
            await send({"id": 4, "method": "tools/call", "params": {
                "name": "search_web", "arguments": {"query": "sentinel"},
            }})
            self.assertFalse((await response(4)).get("isError", False))
            self.assertFalse(await asyncio.to_thread(unexpected.wait, 0.5),
                             "Cancelled research started another search")
        finally:
            release.set()
            if process is not None and process.returncode is None:
                process.terminate()
                try:
                    await asyncio.wait_for(process.wait(), 5)
                except asyncio.TimeoutError:
                    process.kill()
                    await process.wait()
            await asyncio.to_thread(http.shutdown)
            http.server_close()
            thread.join(timeout=2)


if __name__ == "__main__":
    unittest.main()
