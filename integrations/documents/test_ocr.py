import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server

@unittest.skipUnless(shutil.which("tesseract"), "local Tesseract not installed")
class OCRTest(unittest.TestCase):
    def test_real_image_and_scanned_pdf(self):
        from PIL import Image, ImageDraw, ImageFont
        with tempfile.TemporaryDirectory() as root:
            with patch.object(server, "ROOT", Path(root)):
                image = Image.new("RGB", (1000, 300), "white")
                draw = ImageDraw.Draw(image)
                font = ImageFont.truetype("DejaVuSans.ttf", 52)
                draw.text((40, 80), "OpenChat OCR test 123", fill="black", font=font)
                image.save(Path(root) / "scan.png")
                image.save(Path(root) / "scan.pdf", "PDF", resolution=120)
                with self.assertRaises(ValueError):
                    server.ocr_image("scan.png")
                with self.assertRaises(ValueError):
                    server.ocr_image("../scan.png", confirmed=True)
                with self.assertRaises(ValueError):
                    server.ocr_pdf("scan.pdf", pages=4, confirmed=True)
                result = server.ocr_image("scan.png", confirmed=True)
                self.assertIn("OpenChat OCR test 123", result["text"])
                pdf = server.ocr_pdf("scan.pdf", confirmed=True)
                self.assertIn("OpenChat OCR test 123", pdf["text"])
                self.assertEqual(pdf["pages"], 1)
                self.assertIsNone(pdf["next_page"])
