import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

import server


class DocumentsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.patch = patch.object(server, "ROOT", self.root)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def test_consent_and_no_overwrite(self):
        with self.assertRaises(ValueError):
            server.create_document("test.md", "Title", ["One"])
        self.assertFalse((self.root / "test.md").exists())
        server.create_document("test.md", "Title", ["One"], True)
        with self.assertRaises(FileExistsError):
            server.create_document("test.md", "Title", ["Two"], True)
        self.assertIn("One", server.read_document("test.md")["text"])

    def test_traversal_and_symlinks(self):
        for name in ("../test.md", "C:/test.md", "CON.txt", "folder/a.txt"):
            with self.assertRaises(ValueError):
                server.file_path(name, output=True)
        target = self.root / "target.txt"
        target.write_text("test")
        (self.root / "alias.txt").symlink_to(target)
        with self.assertRaises(ValueError):
            server.read_document("alias.txt")

    def test_csv_summary_and_formula_protection(self):
        server.create_spreadsheet("table.csv", ["Amount", "Text"],
                                  [[10, "=HYPERLINK(\"https://example.org\")"], [20, "ok"], [None, "x"]], True)
        summary = server.analyze_csv("table.csv", "Amount")
        self.assertEqual(summary["numeric"], 2)
        self.assertEqual(summary["skipped"], 1)
        self.assertEqual(summary["summary"]["mean"], 15)
        self.assertIn("'=HYPERLINK", (self.root / "table.csv").read_text(encoding="utf-8-sig"))

    def test_office_round_trips(self):
        server.create_document("report.docx", "Report", ["Content"], True)
        self.assertIn("Content", server.read_document("report.docx")["text"])
        server.create_spreadsheet("data.xlsx", ["Total"], [[42]], True)
        self.assertIn("42", server.read_document("data.xlsx")["text"])
        server.create_presentation("slides.pptx", "Deck", [{"title": "Topic", "body": "Details"}], True)
        self.assertIn("Details", server.read_document("slides.pptx")["text"])

    def test_pdf_generation_round_trip(self):
        with self.assertRaises(ValueError):
            server.create_pdf("report.pdf", "Report", ["Hello PDF"])
        with patch.dict("os.environ", {"OPENCHAT_PDF_FONT": ""}):
            with self.assertRaises(ValueError):
                server.create_pdf("arabic.pdf", "تقرير", ["مرحبا"], True)
            result = server.create_pdf("report.pdf", "Report", ["Hello PDF"], True)
            self.assertTrue(result["created"])
            self.assertTrue((self.root / "report.pdf").read_bytes().startswith(b"%PDF"))
            self.assertIn("Hello PDF", server.read_document("report.pdf")["text"])
            with self.assertRaises(FileExistsError):
                server.create_pdf("report.pdf", "Report", ["Overwrite"], True)

    def test_grouped_tables_csv_and_xlsx(self):
        for ext in ("csv", "xlsx"):
            name = "table." + ext
            server.create_spreadsheet(name, ["Group", "Amount"], [["A", 10], ["B", 4], ["A", 5], ["B", None]], True)
            info = server.inspect_table(name)
            self.assertEqual(info["columns"], ["Group", "Amount"])
            result = server.group_table(name, "Group", "Amount", "sum")
            self.assertEqual(result["skipped"], 1)
            self.assertEqual(result["chart"]["data"], [{"label": "A", "value": 15}, {"label": "B", "value": 4}])
            self.assertEqual(server.group_table(name, "Group", "Amount", "mean", limit=1)["omitted_groups"], 1)
            with self.assertRaises(ValueError):
                server.group_table(name, "Group", "Amount", "eval")

    def test_pagination(self):
        (self.root / "a.txt").write_text("abcdef")
        self.assertEqual(server.read_document("a.txt", 0, 3)["next_offset"], 3)
        self.assertEqual(server.read_document("a.txt", 3, 3)["text"], "def")


if __name__ == "__main__":
    unittest.main()
