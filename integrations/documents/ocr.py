"""Bounded opt-in local OCR using a system Tesseract installation."""
from __future__ import annotations

import io
import math
from pathlib import Path
import re
import shutil
import subprocess

MAX_PIXELS = 12_000_000
MAX_TEXT = 24_000
LANGUAGES = {"eng", "ara", "eng+ara", "ara+eng"}


def recognize(image, language: str) -> str:
    if language not in LANGUAGES:
        raise ValueError("Choose eng, ara, or eng+ara")
    executable = shutil.which("tesseract")
    if not executable:
        raise ValueError("Install Tesseract locally and add it to PATH, including the requested language data")
    if image.width < 1 or image.height < 1 or image.width * image.height > MAX_PIXELS:
        raise ValueError("OCR image exceeds 12 megapixels")
    buffer = io.BytesIO()
    image.convert("RGB").save(buffer, format="PNG")
    try:
        result = subprocess.run([executable, "stdin", "stdout", "-l", language, "--psm", "6"],
                                input=buffer.getvalue(), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                timeout=20, check=False, shell=False)
    except subprocess.TimeoutExpired as exc:
        raise ValueError("OCR exceeded the 20-second page timeout") from exc
    if result.returncode:
        raise ValueError("Tesseract failed; verify the requested language data is installed")
    return result.stdout.decode("utf-8", errors="replace").strip()


def image_text(path: Path, language: str) -> dict:
    from PIL import Image
    with Image.open(path) as image:
        if image.format not in {"PNG", "JPEG"}:
            raise ValueError("Only PNG or JPEG images are supported")
        if image.width * image.height > MAX_PIXELS:
            raise ValueError("OCR image exceeds 12 megapixels")
        text = recognize(image, language)
    return {"file": path.name, "text": text[:MAX_TEXT], "truncated": len(text) > MAX_TEXT,
            "language": language, "note": "OCR can misread text; review against the original."}


def pdf_text(path: Path, first_page: int, pages: int, language: str) -> dict:
    import pypdfium2 as pdfium
    if not 1 <= first_page <= 10000 or not 1 <= pages <= 3:
        raise ValueError("Choose a one-based first page and 1–3 pages")
    with pdfium.PdfDocument(str(path)) as document:
        if first_page > len(document):
            raise ValueError("First page is outside the document")
        count = min(pages, len(document) - first_page + 1)
        output = []
        for index in range(first_page - 1, first_page - 1 + count):
            page = document[index]
            try:
                width, height = page.get_size()
                if not all(math.isfinite(v) and 0 < v <= 10000 for v in (width, height)):
                    raise ValueError("Unsupported PDF page size")
                scale = min(2.5, math.sqrt((MAX_PIXELS - 100_000) / (width * height)))
                bitmap = page.render(scale=scale)
                try:
                    image = bitmap.to_pil()
                    output.append(f"[Page {index + 1}]\n" + recognize(image, language))
                finally:
                    bitmap.close()
            finally:
                page.close()
        text = "\n\n".join(output)
        return {"file": path.name, "text": text[:MAX_TEXT], "truncated": len(text) > MAX_TEXT,
                "pages": count, "next_page": first_page + count if first_page + count <= len(document) else None,
                "language": language, "note": "OCR can misread text; review against the original."}
