"""Exercise the search MCP subprocess against a live loopback SearXNG server."""
import json
import os
from pathlib import Path
import sys
import unittest
from urllib.parse import urlsplit

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

PORT = os.environ.get("OPENCHAT_TEST_SEARXNG_PORT")


@unittest.skipUnless(PORT, "requires a running SearXNG instance with JSON enabled")
class LiveSearchTest(unittest.IsolatedAsyncioTestCase):
    async def test_search_and_read_public_sources_with_provenance(self):
        params = StdioServerParameters(
            command=sys.executable,
            args=[str(Path(__file__).with_name("server.py"))],
            env={**os.environ, "OPENCHAT_SEARCH_PORT": str(PORT)},
        )
        progress = []

        async def track(current, total, message):
            progress.append((current, total, message))

        async with stdio_client(params) as (reader, writer):
            async with ClientSession(reader, writer) as session:
                await session.initialize()
                result = await session.call_tool("research_collect", {
                    "queries": ["Alan Turing", "Turing machine"],
                    "language": "en",
                    "max_sources": 2,
                    "max_attempts": 4,
                    "confirmed": True,
                }, progress_callback=track)
                self.assertFalse(result.isError, result.content)
                data = result.structuredContent or json.loads(result.content[0].text)
                self.assertIsInstance(data, dict)
                self.assertEqual(len(data["searches"]), 2, data["errors"])
                self.assertTrue(all(search["results"] for search in data["searches"]), data["errors"])
                self.assertTrue(data["target_met"], {
                    "results": [[hit["url"] for hit in item["results"]] for item in data["searches"]],
                    "source_status": [(item["url"], item["source"]["status"]) for item in data["evidence"]],
                    "errors": data["errors"],
                })
                fetched = [item for item in data["evidence"] if item["source"]["status"] == "fetched_text"]
                self.assertEqual(len({item["url"] for item in fetched}), 2)
                for item in fetched:
                    self.assertEqual(urlsplit(item["url"]).scheme, "https")
                    matched = [search["query"] for search in data["searches"]
                               if any(hit["url"] == item["url"] for hit in search["results"])]
                    self.assertEqual(item["matched_queries"], matched)
                    self.assertIn("turing", item["source"]["text"].lower())
                    print(f"{item['url']} from {item['matched_queries']}")
                self.assertGreaterEqual(len(progress), 5)
                self.assertEqual(progress[-1][:2], (6, 6))


if __name__ == "__main__":
    unittest.main()
