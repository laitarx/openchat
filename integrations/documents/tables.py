"""Bounded read-only CSV/XLSX aggregation, without arbitrary code or formulas."""
from __future__ import annotations
from collections import defaultdict
from contextlib import contextmanager
import csv
import math
from pathlib import Path
import statistics

MAX_ROWS = 5000
MAX_COLS = 100
MAX_CELL = 10000


@contextmanager
def open_rows(path: Path, sheet: str | None):
    if path.suffix.lower() == ".csv":
        if sheet is not None:
            raise ValueError("CSV has no named sheets")
        with path.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.reader(stream)
            yield next(reader, []), reader, None
    elif path.suffix.lower() == ".xlsx":
        from openpyxl import load_workbook
        book = load_workbook(path, read_only=True, data_only=True, keep_links=False)
        try:
            names = book.sheetnames
            if not names or (sheet is not None and sheet not in names):
                raise ValueError("Sheet not found")
            selected = book[sheet or names[0]]
            if selected.max_column and selected.max_column > MAX_COLS:
                raise ValueError("Table has more than 100 columns")
            rows = selected.iter_rows(values_only=True, max_col=MAX_COLS + 1 if not selected.max_column else selected.max_column)
            header = list(next(rows, []))
            while header and header[-1] is None:
                header.pop()
            yield header, rows, selected.title
        finally:
            book.close()
    else:
        raise ValueError("Choose a CSV or XLSX file")


def headers_of(raw):
    if not raw or len(raw) > MAX_COLS:
        raise ValueError("Table requires 1–100 columns")
    names = [str(cell).strip() if cell is not None else "" for cell in raw]
    if any(not name or len(name) > 200 for name in names) or len(set(names)) != len(names):
        raise ValueError("Table requires nonempty unique column names up to 200 characters")
    return names


def inspect(path: Path, sheet: str | None, sample: int = 5):
    if not 0 <= sample <= 10:
        raise ValueError("Sample must be between 0 and 10")
    with open_rows(path, sheet) as (raw, rows, selected):
        names = headers_of(raw)
        preview = []
        for i, row in enumerate(rows):
            if i >= sample:
                break
            preview.append([None if x is None else str(x)[:200] for x in row[:len(names)]])
        return {"sheet": selected, "columns": names, "sample": preview,
                "note": "First rows only. XLSX values are cached, not recalculated."}


def group_stats(path: Path, sheet: str | None, group: str, value: str, operation: str, limit: int):
    if operation not in {"sum", "mean", "count", "min", "max", "median"}:
        raise ValueError("Unsupported operation")
    if not 1 <= limit <= 30:
        raise ValueError("Return limit must be 1–30 groups")
    groups = defaultdict(list)
    skipped = rows_read = 0
    truncated = False
    with open_rows(path, sheet) as (raw, rows, selected):
        names = headers_of(raw)
        if group not in names or value not in names:
            raise ValueError("Unknown column")
        gi, vi = names.index(group), names.index(value)
        for row in rows:
            if rows_read >= MAX_ROWS:
                truncated = True
                break
            rows_read += 1
            if len(row) > MAX_COLS or any(x is not None for x in row[len(names):]):
                skipped += 1
                continue
            if len(row) <= max(gi, vi) or row[gi] is None:
                skipped += 1
                continue
            label = str(row[gi]).strip()
            if not label or len(label) > 120:
                skipped += 1
                continue
            try:
                if isinstance(row[vi], bool) or row[vi] is None:
                    raise ValueError()
                number = float(row[vi])
                if not math.isfinite(number) or abs(number) > 1e12:
                    raise ValueError()
            except (TypeError, ValueError, OverflowError):
                skipped += 1
                continue
            if label not in groups and len(groups) >= 1000:
                raise ValueError("More than 1000 distinct groups; filter the input first")
            groups[label].append(number)
    funcs = {"sum": math.fsum, "mean": statistics.mean, "count": len, "min": min, "max": max, "median": statistics.median}
    data = [{"label": label, "value": funcs[operation](values), "numeric_rows": len(values)}
            for label, values in groups.items()]
    data.sort(key=lambda item: (-item["value"], item["label"]))
    top = data[:limit]
    return {"sheet": selected, "rows_read": rows_read, "skipped": skipped,
            "truncated_rows": truncated, "total_groups": len(data), "omitted_groups": max(0, len(data) - limit),
            "groups": top, "chart": {"title": f"{operation}({value}) by {group}"[:150],
                                     "data": [{"label": item["label"], "value": item["value"]} for item in top]},
            "note": "Count counts numeric values only; blank, nonnumeric and out-of-bound rows are skipped. XLSX uses cached values."}
