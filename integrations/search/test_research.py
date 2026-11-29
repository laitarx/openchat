import unittest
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


if __name__ == "__main__":
    unittest.main()
