"""Real MCP handshake and tool calls over subprocess stdio, independent of OpenCode UI."""
import base64
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


class TransportTest(unittest.IsolatedAsyncioTestCase):
    async def test_document_workflow_over_stdio(self):
        with tempfile.TemporaryDirectory() as tmp:
            args = StdioServerParameters(command=sys.executable, args=[str(Path(__file__).with_name("server.py"))],
                                         env={**os.environ, "OPENCHAT_DOCUMENT_ROOT": tmp, "OPENCHAT_PDF_FONT": ""})
            async with stdio_client(args) as (reader, writer):
                async with ClientSession(reader, writer) as session:
                    await session.initialize()
                    catalog = await session.list_tools()
                    self.assertTrue({"create_pdf", "create_spreadsheet", "group_table", "read_document"} <= {tool.name for tool in catalog.tools})
                    denied = await session.call_tool("create_pdf", {"name": "denied.pdf", "title": "Test", "paragraphs": ["No write"]})
                    self.assertTrue(denied.isError)
                    self.assertFalse((Path(tmp) / "denied.pdf").exists())
                    created = await session.call_tool("create_pdf", {"name": "report.pdf", "title": "Report", "paragraphs": ["MCP transport works"], "confirmed": True})
                    self.assertFalse(created.isError, created.content)
                    self.assertTrue((Path(tmp) / "report.pdf").is_file())
                    export = await session.call_tool("export_document", {"name": "report.pdf", "confirmed": True})
                    self.assertFalse(export.isError, export.content)
                    self.assertEqual(base64.b64decode(export.content[0].resource.blob), (Path(tmp) / "report.pdf").read_bytes())
                    content = await session.call_tool("read_document", {"name": "report.pdf"})
                    self.assertFalse(content.isError, content.content)
                    self.assertIn("MCP transport works", str(content.content))
                    table = await session.call_tool("create_spreadsheet", {"name": "sales.xlsx", "headers": ["Group", "Amount"], "rows": [["A", 10], ["A", 5]], "confirmed": True})
                    self.assertFalse(table.isError, table.content)
                    result = await session.call_tool("group_table", {"name": "sales.xlsx", "group": "Group", "value": "Amount"})
                    self.assertFalse(result.isError, result.content)
                    self.assertIn("15", str(result.content))


if __name__ == "__main__":
    unittest.main()
