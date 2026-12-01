"""Local, opt-in OpenChat document tools. No shell execution or arbitrary network access."""
from __future__ import annotations

import base64
import csv
import io
import json
import math
import os
from pathlib import Path
import re
import statistics
import zipfile

from mcp.server.fastmcp import FastMCP
from mcp.types import EmbeddedResource, BlobResourceContents
from urllib.parse import quote
from typing_extensions import TypedDict

mcp = FastMCP("OpenChat Documents")
ROOT = Path(os.environ.get("OPENCHAT_DOCUMENT_ROOT", "openchat-documents")).expanduser().resolve()
MAX_BYTES = 10 * 1024 * 1024
MAX_TEXT = 100_000
MAX_ROWS = 5000
MAX_COLS = 100
ALLOWED = {".txt", ".md", ".json", ".csv", ".pdf", ".docx", ".xlsx", ".pptx"}
NAME = re.compile(r"[\w][\w .()-]{0,119}", re.UNICODE)


def file_path(name: str, *, output: bool = False, allowed: set[str] = ALLOWED) -> Path:
    """Only direct files in the user-chosen directory. No paths, symlinks or device names."""
    if not NAME.fullmatch(name) or name.endswith((".", " ")) or Path(name).suffix.lower() not in allowed:
        raise ValueError("Use a supported plain filename, without a directory")
    if name.split(".")[0].strip().upper() in {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}:
        raise ValueError("Reserved filename")
    path = ROOT / name
    if path.is_symlink() or path.resolve().parent != ROOT:
        raise ValueError("Links and paths outside the document folder are not supported")
    if not output and (not path.is_file() or path.stat().st_size > MAX_BYTES):
        raise ValueError("File missing or exceeds 10 MiB")
    return path


def safe_office(path: Path) -> None:
    """Check expanded size and member count before handing Office ZIPs to parsers."""
    with zipfile.ZipFile(path) as archive:
        entries = archive.infolist()
        if len(entries) > 2000 or sum(entry.file_size for entry in entries) > 64 * 1024 * 1024:
            raise ValueError("Office archive exceeds expansion limit")
        if any(entry.flag_bits & 1 for entry in entries):
            raise ValueError("Encrypted Office archives are not supported")


def bounded(text: str, offset: int, limit: int) -> dict:
    if offset < 0 or not 1 <= limit <= 24_000:
        raise ValueError("Invalid offset or character limit")
    return {"text": text[offset:offset + limit], "offset": offset,
            "next_offset": offset + limit if offset + limit < len(text) else None,
            "extracted_chars": len(text)}


@mcp.tool()
def list_documents() -> list[dict]:
    """List supported files in the chosen local document folder (not all computer files)."""
    if not ROOT.is_dir():
        return []
    results = []
    for path in sorted(ROOT.iterdir(), key=lambda p: p.name.casefold()):
        if len(results) >= 200:
            break
        if path.is_symlink() or not path.is_file() or path.suffix.lower() not in ALLOWED:
            continue
        size = path.stat().st_size
        if size <= MAX_BYTES:
            results.append({"name": path.name, "bytes": size})
    return results


def extract_document(name: str) -> str:
    path = file_path(name)
    ext = path.suffix.lower()
    sections: list[str] = []
    if ext in {".txt", ".md", ".json", ".csv"}:
        sections.append(path.read_text(encoding="utf-8-sig")[:MAX_TEXT + 1])
    elif ext == ".pdf":
        from pypdf import PdfReader
        reader = PdfReader(path)
        if reader.is_encrypted:
            raise ValueError("Encrypted PDFs are not supported")
        if len(reader.pages) > 100:
            raise ValueError("PDF exceeds 100 pages; split it first")
        for i, page in enumerate(reader.pages, 1):
            contents = page.get_contents()
            if contents and len(contents.get_data()) > MAX_BYTES:
                raise ValueError("PDF page stream exceeds limit")
            sections.append(f"[Page {i}]\n" + (page.extract_text() or "[No extractable text]"))
            if sum(map(len, sections)) > MAX_TEXT:
                break
    elif ext == ".docx":
        from docx import Document
        safe_office(path)
        doc = Document(path)
        sections.extend(p.text for p in doc.paragraphs)
        for i, table in enumerate(doc.tables, 1):
            sections.append(f"[Table {i}]")
            sections.extend("\t".join(c.text for c in row.cells) for row in table.rows)
    elif ext == ".xlsx":
        from openpyxl import load_workbook
        safe_office(path)
        book = load_workbook(path, read_only=True, data_only=True, keep_links=False)
        try:
            for sheet in book.worksheets[:20]:
                sections.append(f"[Sheet {sheet.title}]")
                for row in sheet.iter_rows(max_row=min(sheet.max_row or MAX_ROWS, MAX_ROWS),
                                           max_col=min(sheet.max_column or MAX_COLS, MAX_COLS), values_only=True):
                    sections.append("\t".join("" if x is None else str(x) for x in row))
                    if len(sections) >= MAX_ROWS:
                        break
                if len(sections) >= MAX_ROWS:
                    break
        finally:
            book.close()
    elif ext == ".pptx":
        from pptx import Presentation
        safe_office(path)
        deck = Presentation(path)
        for i, slide in enumerate(deck.slides, 1):
            sections.append(f"[Slide {i}]")
            for shape in slide.shapes:
                if shape.has_text_frame:
                    sections.append(shape.text)
                if shape.has_table:
                    sections.extend("\t".join(c.text for c in row.cells) for row in shape.table.rows)
    return "\n".join(sections)


@mcp.tool()
def read_document(name: str, offset: int = 0, limit: int = 12000) -> dict:
    """Extract text from a local file. PDF/PPTX excerpts identify pages/slides. No OCR."""
    text = extract_document(name)
    result = bounded(text[:MAX_TEXT], offset, limit)
    result.update({"file": name, "truncated_at_extraction_cap": len(text) > MAX_TEXT,
                   "notes": "Text only; layout, charts, images, formulas and scanned pages may not be represented. XLSX uses cached values and bounded rows/sheets."})
    return result


@mcp.tool()
def search_documents(names: list[str], query: str, limit: int = 20, confirmed: bool = False) -> dict:
    """Find literal text in explicitly selected files. Results carry a filename and extraction offsets for read_document."""
    if not confirmed:
        raise ValueError("Ask the user to approve searching the selected documents first")
    query = query.strip()
    if not 1 <= len(names) <= 8 or len(set(names)) != len(names) or not 2 <= len(query) <= 120 or not 1 <= limit <= 40:
        raise ValueError("Choose one to eight files and a bounded search term")
    for name in names:
        file_path(name)
    pattern = re.compile(re.escape(query), re.IGNORECASE)
    results = []
    skipped = []
    for name in names:
        try:
            text = extract_document(name)[:MAX_TEXT]
        except (ValueError, OSError, zipfile.BadZipFile):
            skipped.append(name)
            continue
        for match in pattern.finditer(text):
            if len(results) >= limit:
                return {"matches": results, "skipped": skipped, "limited": True}
            start = max(0, match.start() - 100)
            end = min(len(text), match.end() + 100)
            results.append({"file": name, "offset": start, "end": end,
                            "match_offset": match.start(), "excerpt": text[start:end]})
    return {"matches": results, "skipped": skipped, "limited": False}


@mcp.tool()
def inspect_sqlite(name: str, confirmed: bool = False) -> dict:
    """Inspect table and column names in one approved local SQLite database."""
    if not confirmed:
        raise ValueError("Ask the user to approve inspecting the selected database first")
    from sqlite_read import inspect
    return inspect(file_path(name, allowed={".db", ".sqlite", ".sqlite3"}))


@mcp.tool()
def query_sqlite(name: str, sql: str, max_rows: int = 30, confirmed: bool = False) -> dict:
    """Run one reviewed read-only SELECT on an approved local SQLite database. Show the exact SQL and ask approval first."""
    if not confirmed:
        raise ValueError("Ask the user to approve the database and exact SQL first")
    from sqlite_read import run
    return run(file_path(name, allowed={".db", ".sqlite", ".sqlite3"}), sql, max_rows)


@mcp.tool()
def query_sqlite_chart(name: str, sql: str, title: str, confirmed: bool = False) -> dict:
    """Run approved read-only SQL returning label and value columns, then build openchat-chart data."""
    if not confirmed:
        raise ValueError("Ask the user to approve the database and exact SQL first")
    if not title.strip() or len(title) > 150:
        raise ValueError("Choose a chart title up to 150 characters")
    from sqlite_read import run
    values = run(file_path(name, allowed={".db", ".sqlite", ".sqlite3"}), sql, 30)
    if values["columns"] != ["label", "value"] or not values["rows"] or values["truncated"]:
        raise ValueError("Return one to 30 complete rows with columns named label and value")
    chart = []
    seen = set()
    for label, value in values["rows"]:
        if not isinstance(label, str) or not label.strip() or len(label) > 120 or label in seen:
            raise ValueError("Use unique nonempty chart labels up to 120 characters")
        if type(value) not in {int, float} or not -1e15 <= value <= 1e15:
            raise ValueError("Every chart value must be a bounded number")
        seen.add(label)
        chart.append({"label": label, "value": value})
    return {"file": name, "chart": {"title": title.strip(), "data": chart}}


@mcp.tool()
def analyze_csv(name: str, column: str) -> dict:
    """Numeric summary of up to 5000 CSV rows. Explicitly reports skipped and truncated rows."""
    path = file_path(name)
    if path.suffix.lower() != ".csv":
        raise ValueError("Choose a CSV file")
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not reader.fieldnames or len(reader.fieldnames) > MAX_COLS or len(set(reader.fieldnames)) != len(reader.fieldnames):
            raise ValueError("CSV requires unique headers and no more than 100 columns")
        if column not in reader.fieldnames:
            raise ValueError("Unknown column")
        values = []
        rows = skipped = 0
        truncated = False
        for row in reader:
            if rows >= MAX_ROWS:
                truncated = True
                break
            rows += 1
            try:
                value = float(row[column] or "")
                if not math.isfinite(value):
                    raise ValueError()
                values.append(value)
            except (TypeError, ValueError):
                skipped += 1
    summary = None
    if values:
        summary = {"min": min(values), "max": max(values), "mean": statistics.mean(values),
                   "median": statistics.median(values)}
    return {"file": name, "column": column, "rows_read": rows, "numeric": len(values),
            "skipped": skipped, "truncated": truncated, "summary": summary}


def write_new(name: str, payload: bytes, confirmed: bool) -> dict:
    if not confirmed:
        raise ValueError("Ask the user to approve writing this new document first")
    if len(payload) > MAX_BYTES:
        raise ValueError("Output exceeds 10 MiB")
    ROOT.mkdir(parents=True, exist_ok=True)
    path = file_path(name, output=True)
    with path.open("xb") as stream:
        stream.write(payload)
    return {"file": path.name, "path": str(path), "bytes": len(payload), "created": True}


@mcp.tool()
def create_document(name: str, title: str, paragraphs: list[str], confirmed: bool = False) -> dict:
    """Create a new DOCX, TXT, or Markdown file. Does not overwrite existing files."""
    if not confirmed:
        raise ValueError("Ask the user to approve writing this new document first")
    if len(title) > 200 or len(paragraphs) > 200 or sum(map(len, paragraphs)) > MAX_TEXT:
        raise ValueError("Document content exceeds limit")
    ext = file_path(name, output=True).suffix.lower()
    if ext in {".txt", ".md"}:
        heading = ("# " if ext == ".md" else "") + title
        return write_new(name, (heading + "\n\n" + "\n\n".join(paragraphs)).encode("utf-8"), confirmed)
    if ext != ".docx":
        raise ValueError("Choose .docx, .txt, or .md")
    from docx import Document
    doc = Document()
    doc.add_heading(title, 0)
    for paragraph in paragraphs:
        doc.add_paragraph(paragraph)
    buffer = io.BytesIO()
    doc.save(buffer)
    return write_new(name, buffer.getvalue(), confirmed)


def spreadsheet_value(value: str | int | float | bool | None):
    if isinstance(value, str):
        if len(value) > 10000:
            raise ValueError("Cell text exceeds 10000 characters")
        # Do not generate spreadsheet formulas or executable CSV expressions.
        if value.lstrip().startswith(("=", "+", "-", "@")):
            return "'" + value
    elif isinstance(value, float) and not math.isfinite(value):
        raise ValueError("Non-finite numbers are not supported")
    return value


@mcp.tool()
def create_spreadsheet(name: str, headers: list[str], rows: list[list[str | int | float | bool | None]],
                       confirmed: bool = False) -> dict:
    """Create a new XLSX or CSV table with plain values (no formulas)."""
    if not confirmed:
        raise ValueError("Ask the user to approve writing this new document first")
    if not headers or len(headers) > MAX_COLS or len(rows) > MAX_ROWS or len(rows) * len(headers) > 50_000:
        raise ValueError("Table exceeds row or column limits")
    if any(len(row) != len(headers) for row in rows):
        raise ValueError("All rows must match the header width")
    ext = file_path(name, output=True).suffix.lower()
    values = [[spreadsheet_value(cell) for cell in row] for row in [headers, *rows]]
    if ext == ".csv":
        out = io.StringIO(newline="")
        csv.writer(out).writerows(values)
        return write_new(name, out.getvalue().encode("utf-8-sig"), confirmed)
    if ext != ".xlsx":
        raise ValueError("Choose .xlsx or .csv")
    from openpyxl import Workbook
    from openpyxl.styles import Font
    book = Workbook()
    sheet = book.active
    sheet.title = "Data"
    for row in values:
        sheet.append(row)
    for cell in sheet[1]:
        cell.font = Font(bold=True)
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = sheet.dimensions
    buffer = io.BytesIO()
    book.save(buffer)
    return write_new(name, buffer.getvalue(), confirmed)


@mcp.tool()
def create_presentation(name: str, title: str, slides: list[dict[str, str]],
                        confirmed: bool = False) -> dict:
    """Create a simple editable PPTX. Each slide has title and body text."""
    if not confirmed:
        raise ValueError("Ask the user to approve writing this new document first")
    if file_path(name, output=True).suffix.lower() != ".pptx":
        raise ValueError("Choose a .pptx filename")
    if not 1 <= len(slides) <= 30 or len(title) > 200:
        raise ValueError("Choose 1–30 slides")
    from pptx import Presentation
    deck = Presentation()
    cover = deck.slides.add_slide(deck.slide_layouts[0])
    cover.shapes.title.text = title
    for item in slides:
        heading, body = item.get("title", ""), item.get("body", "")
        if len(heading) > 200 or len(body) > 2000:
            raise ValueError("Slide content exceeds limit")
        slide = deck.slides.add_slide(deck.slide_layouts[1])
        slide.shapes.title.text = heading
        slide.placeholders[1].text = body
    buffer = io.BytesIO()
    deck.save(buffer)
    return write_new(name, buffer.getvalue(), confirmed)


class WordChange(TypedDict):
    paragraph: int
    run: int
    expected: str
    replacement: str


class SlideChange(WordChange):
    slide: int
    shape: int


CellValue = str | int | float | bool | None


class CellChange(TypedDict):
    sheet: str
    cell: str
    expected: CellValue
    replacement: CellValue


def edit_paths(source: str, output: str, extension: str, count: int, confirmed: bool) -> Path:
    if not confirmed:
        raise ValueError("Ask the user to approve the exact changes and new output first")
    if not 1 <= count <= 50:
        raise ValueError("Choose between one and 50 changes")
    src = file_path(source, allowed={extension})
    file_path(output, output=True, allowed={extension})
    safe_office(src)
    return src


def check_run(paragraph, run: int, expected: str, replacement: str, *, word: bool = False):
    if run < 0 or run >= len(paragraph.runs) or max(len(expected), len(replacement)) > 10000:
        raise ValueError("Invalid run edit")
    target = paragraph.runs[run]
    if word and any(child.tag.rsplit("}", 1)[-1] not in {"rPr", "t"} for child in target._r):
        raise ValueError("Only plain text runs can be edited safely")
    if target.text != expected:
        raise ValueError("Original text differs; inspect again")
    return target


def save_office_copy(document, output: str, confirmed: bool) -> dict:
    buffer = io.BytesIO()
    document.save(buffer)
    return write_new(output, buffer.getvalue(), confirmed)


@mcp.tool()
def inspect_office_runs(name: str, index: int, offset: int = 0, limit: int = 15) -> dict:
    """Inspect indexed Word paragraph or PowerPoint slide text runs before proposing an edit. Indices are zero-based."""
    if index < 0 or not 0 <= offset <= 10000 or not 1 <= limit <= 25:
        raise ValueError("Invalid index or page size")
    src = file_path(name, allowed={".docx", ".pptx"})
    safe_office(src)
    if src.suffix.lower() == ".docx":
        from docx import Document
        document = Document(src)
        if index >= len(document.paragraphs):
            raise ValueError("Unknown Word paragraph")
        runs = (
            ({"paragraph": index, "run": run}, target, all(child.tag.rsplit("}", 1)[-1] in {"rPr", "t"} for child in target._r))
            for run, target in enumerate(document.paragraphs[index].runs)
        )
    else:
        from pptx import Presentation
        deck = Presentation(src)
        if index >= len(deck.slides):
            raise ValueError("Unknown PowerPoint slide")
        runs = (
            ({"slide": index, "shape": shape, "paragraph": paragraph, "run": run}, target, True)
            for shape, item in enumerate(deck.slides[index].shapes) if item.has_text_frame
            for paragraph, block in enumerate(item.text_frame.paragraphs)
            for run, target in enumerate(block.runs)
        )
    results = []
    budget = 24000
    for position, (location, target, editable) in enumerate(runs):
        if position < offset:
            continue
        if len(results) >= limit or budget <= 0:
            return {"file": name, "runs": results, "next_offset": position}
        text = target.text
        visible = text[:min(10000, budget)]
        budget -= len(visible)
        results.append({**location, "text": visible, "editable": editable and len(visible) == len(text)})
    return {"file": name, "runs": results, "next_offset": None}


@mcp.tool()
def inspect_xlsx_cells(name: str, sheet: str | None = None, row: int = 1, column: int = 1,
                       rows: int = 10, columns: int = 5) -> dict:
    """List workbook sheets, or read a bounded rectangle with A1 addresses and editable scalar values."""
    if not (1 <= rows <= 25 and 1 <= columns <= 10 and 1 <= row <= MAX_ROWS - rows + 1 and
            1 <= column <= MAX_COLS - columns + 1):
        raise ValueError("Cell rectangle outside supported bounds")
    src = file_path(name, allowed={".xlsx"})
    safe_office(src)
    from openpyxl import load_workbook
    from openpyxl.utils.cell import get_column_letter
    book = load_workbook(src, read_only=True, keep_links=False)
    try:
        if sheet is None:
            return {"file": name, "sheets": book.sheetnames[:200]}
        if sheet not in book.sheetnames:
            raise ValueError("Unknown sheet")
        cells = []
        budget = 24000
        contents = book[sheet].iter_rows(min_row=row, max_row=row + rows - 1, min_col=column, max_col=column + columns - 1)
        for row_number, values in enumerate(contents, row):
            for column_number, cell in enumerate(values, column):
                value = cell.value
                text = value if isinstance(value, (str, int, float, bool)) or value is None else str(value)
                editable = cell.data_type != "f" and (isinstance(value, (str, int, float, bool)) or value is None)
                if isinstance(text, str):
                    visible = text[:min(10000, budget)]
                    budget -= len(visible)
                    editable = editable and len(visible) == len(text)
                    text = visible
                cells.append({"cell": f"{get_column_letter(column_number)}{row_number}", "value": text, "editable": editable})
        return {"file": name, "sheet": sheet, "cells": cells}
    finally:
        book.close()


def apply_word_changes(source: str, output: str, changes: list[WordChange], confirmed: bool) -> dict:
    src = edit_paths(source, output, ".docx", len(changes), confirmed)
    from docx import Document
    document = Document(src)
    seen = set()
    for change in changes:
        paragraph, run = change["paragraph"], change["run"]
        if not 0 <= paragraph < len(document.paragraphs) or (paragraph, run) in seen:
            raise ValueError("Unknown or repeated Word paragraph/run")
        seen.add((paragraph, run))
        target = check_run(document.paragraphs[paragraph], run, change["expected"], change["replacement"], word=True)
        target.text = change["replacement"]
    return save_office_copy(document, output, confirmed)


def apply_cell_changes(source: str, output: str, changes: list[CellChange], confirmed: bool) -> dict:
    src = edit_paths(source, output, ".xlsx", len(changes), confirmed)
    from openpyxl import load_workbook
    from openpyxl.utils.cell import coordinate_to_tuple
    book = load_workbook(src, keep_links=False)
    try:
        seen = set()
        for change in changes:
            sheet, cell = change["sheet"], change["cell"]
            if sheet not in book.sheetnames or not re.fullmatch(r"[A-Z]{1,3}[1-9][0-9]{0,6}", cell):
                raise ValueError("Choose an existing sheet and a single A1-style cell")
            row, col = coordinate_to_tuple(cell)
            if row > MAX_ROWS or col > MAX_COLS or (sheet, cell) in seen:
                raise ValueError("Cell outside supported edit bounds or repeated")
            seen.add((sheet, cell))
            target = book[sheet][cell]
            expected = change["expected"]
            if target.data_type == "f" or isinstance(target.value, bool) != isinstance(expected, bool) or target.value != expected:
                raise ValueError("Original value differs or is a formula")
            target.value = spreadsheet_value(change["replacement"])
        return save_office_copy(book, output, confirmed)
    finally:
        book.close()


def apply_slide_changes(source: str, output: str, changes: list[SlideChange], confirmed: bool) -> dict:
    src = edit_paths(source, output, ".pptx", len(changes), confirmed)
    from pptx import Presentation
    deck = Presentation(src)
    seen = set()
    for change in changes:
        slide, shape, paragraph, run = (change[key] for key in ("slide", "shape", "paragraph", "run"))
        key = (slide, shape, paragraph, run)
        if key in seen or not 0 <= slide < len(deck.slides) or not 0 <= shape < len(deck.slides[slide].shapes):
            raise ValueError("Unknown or repeated slide/shape/run")
        seen.add(key)
        target_shape = deck.slides[slide].shapes[shape]
        if not target_shape.has_text_frame or not 0 <= paragraph < len(target_shape.text_frame.paragraphs):
            raise ValueError("Unknown slide paragraph")
        target = check_run(target_shape.text_frame.paragraphs[paragraph], run, change["expected"], change["replacement"])
        target.text = change["replacement"]
    return save_office_copy(deck, output, confirmed)


@mcp.tool()
def edit_docx_run(source: str, output: str, paragraph: int, run: int, expected: str,
                  replacement: str, confirmed: bool = False) -> dict:
    """Edit one existing Word text run by zero-based paragraph/run index into a new DOCX."""
    return apply_word_changes(source, output, [WordChange(paragraph=paragraph, run=run, expected=expected, replacement=replacement)], confirmed)


@mcp.tool()
def edit_xlsx_cell(source: str, output: str, sheet: str, cell: str,
                   expected: CellValue, replacement: CellValue, confirmed: bool = False) -> dict:
    """Edit one existing Excel cell into a new XLSX. Only plain values are editable."""
    return apply_cell_changes(source, output, [CellChange(sheet=sheet, cell=cell, expected=expected, replacement=replacement)], confirmed)


@mcp.tool()
def edit_pptx_run(source: str, output: str, slide: int, shape: int, paragraph: int, run: int,
                  expected: str, replacement: str, confirmed: bool = False) -> dict:
    """Edit one existing PowerPoint text run into a new PPTX. Indices are zero-based."""
    change = SlideChange(slide=slide, shape=shape, paragraph=paragraph, run=run, expected=expected, replacement=replacement)
    return apply_slide_changes(source, output, [change], confirmed)


@mcp.tool()
def edit_docx_runs(source: str, output: str, changes: list[WordChange], confirmed: bool = False) -> dict:
    """Apply up to 50 reviewed Word run edits to one new DOCX. Indices are zero-based. Every expected value must match."""
    return apply_word_changes(source, output, changes, confirmed)


@mcp.tool()
def edit_xlsx_cells(source: str, output: str, changes: list[CellChange], confirmed: bool = False) -> dict:
    """Apply up to 50 reviewed Excel cell edits to one new XLSX. Every expected value must match. Formulas cannot be edited."""
    return apply_cell_changes(source, output, changes, confirmed)


@mcp.tool()
def edit_pptx_runs(source: str, output: str, changes: list[SlideChange], confirmed: bool = False) -> dict:
    """Apply up to 50 reviewed PowerPoint run edits to one new PPTX. Indices are zero-based. Every expected value must match."""
    return apply_slide_changes(source, output, changes, confirmed)


@mcp.tool()
def create_pdf(name: str, title: str, paragraphs: list[str], confirmed: bool = False) -> dict:
    """Create a paginated PDF. Unicode text requires a user-configured TrueType/OpenType font."""
    if not confirmed:
        raise ValueError("Ask the user to approve writing this new document first")
    if file_path(name, output=True).suffix.lower() != ".pdf":
        raise ValueError("Choose a .pdf filename")
    if len(title) > 200 or len(paragraphs) > 200 or sum(map(len, paragraphs)) > 40000:
        raise ValueError("PDF content exceeds limit")
    from fpdf import FPDF
    from fpdf.enums import XPos, YPos

    font = os.environ.get("OPENCHAT_PDF_FONT")
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.set_margins(18, 18, 18)
    pdf.add_page()
    if font:
        font_path = Path(font).expanduser()
        if not font_path.is_file() or font_path.suffix.lower() not in {".ttf", ".otf"}:
            raise ValueError("Configure OPENCHAT_PDF_FONT with a valid local TTF or OTF file")
        family = "OpenChatDocument"
        pdf.add_font(family, fname=str(font_path))
        pdf.set_text_shaping(True)
    else:
        family = "Helvetica"
        try:
            "\n".join([title, *paragraphs]).encode("latin-1")
        except UnicodeEncodeError as exc:
            raise ValueError("Configure OPENCHAT_PDF_FONT to render Unicode, including Arabic") from exc
    pdf.set_title(title)
    pdf.set_creator("OpenChat")
    pdf.set_font(family, size=19)
    pdf.multi_cell(0, 10, title, new_x=XPos.LMARGIN, new_y=YPos.NEXT, align="R" if any("\u0600" <= c <= "\u06ff" for c in title) else "L")
    pdf.ln(4)
    pdf.set_font(family, size=12)
    for paragraph in paragraphs:
        pdf.multi_cell(0, 6, paragraph, new_x=XPos.LMARGIN, new_y=YPos.NEXT, align="R" if any("\u0600" <= c <= "\u06ff" for c in paragraph) else "L")
        pdf.ln(2)
    return write_new(name, bytes(pdf.output()), confirmed)


@mcp.tool()
def inspect_table(name: str, sheet: str | None = None, sample: int = 5) -> dict:
    """Inspect headers and a small sample from CSV/XLSX without loading the entire table."""
    from tables import inspect
    path = file_path(name)
    if path.suffix.lower() == ".xlsx":
        safe_office(path)
    return {"file": name, **inspect(path, sheet, sample)}


@mcp.tool()
def group_table(name: str, group: str, value: str, operation: str = "sum",
                sheet: str | None = None, limit: int = 20) -> dict:
    """Calculate grouped numeric statistics on CSV/XLSX and return data for an openchat-chart block. No arbitrary code."""
    from tables import group_stats
    path = file_path(name)
    if path.suffix.lower() == ".xlsx":
        safe_office(path)
    return {"file": name, **group_stats(path, sheet, group, value, operation, limit)}


@mcp.tool()
def ocr_image(name: str, language: str = "eng", confirmed: bool = False) -> dict:
    """Extract text from a user-approved PNG/JPEG inside the document directory using local Tesseract."""
    if not confirmed:
        raise ValueError("Ask the user to approve OCR first")
    from ocr import image_text
    return image_text(file_path(name, allowed={".png", ".jpg", ".jpeg"}), language)


@mcp.tool()
def ocr_pdf(name: str, first_page: int = 1, pages: int = 1, language: str = "eng",
            confirmed: bool = False) -> dict:
    """OCR up to three scanned PDF pages locally; page numbers start at one."""
    if not confirmed:
        raise ValueError("Ask the user to approve OCR first")
    from ocr import pdf_text
    return pdf_text(file_path(name, allowed={".pdf"}), first_page, pages, language)


DOWNLOAD_MIMES = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".txt": "text/plain", ".md": "text/markdown", ".csv": "text/csv", ".json": "application/json",
}


@mcp.tool(structured_output=False)
def export_document(name: str, confirmed: bool = False) -> list[EmbeddedResource]:
    """After user approval, attach one existing document from the configured directory for download in OpenChat. Does not modify the original."""
    if not confirmed:
        raise ValueError("Ask the user to approve attaching this file to the conversation first")
    path = file_path(name)
    with path.open("rb") as stream:
        data = stream.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("File exceeds 10 MiB")
    return [EmbeddedResource(type="resource", resource=BlobResourceContents(
        uri="openchat-download://document/" + quote(path.name, safe=""),
        mimeType=DOWNLOAD_MIMES[path.suffix.lower()],
        blob=base64.b64encode(data).decode("ascii"),
    ))]


if __name__ == "__main__":
    mcp.run(transport="stdio")
