"""Bounded read-only queries for explicitly selected local SQLite files."""
from __future__ import annotations

from contextlib import closing
import math
from pathlib import Path
import re
import sqlite3
from time import monotonic

FUNCTIONS = frozenset("""
abs avg coalesce count date datetime floor ceil ifnull instr length lower ltrim max min nullif
replace round rtrim strftime substr sum time total trim typeof upper
""".split())
ROW_LIMIT = 200


def connect(path: Path) -> sqlite3.Connection:
    database = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=1)
    try:
        database.execute("PRAGMA query_only=ON")
        database.execute("PRAGMA trusted_schema=OFF")
        return database
    except BaseException:
        database.close()
        raise


def table_names(database: sqlite3.Connection) -> list[str]:
    rows = database.execute(
        "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT GLOB 'sqlite_*' "
        "AND sql LIKE 'CREATE TABLE %' ORDER BY name LIMIT 201"
    ).fetchall()
    return [row[0] for row in rows]


def inspect(path: Path) -> dict:
    with closing(connect(path)) as database:
        names = table_names(database)
        return {
            "file": path.name,
            "tables": [
                {"name": name, "columns": [
                    {"name": column, "type": kind}
                    for column, kind in database.execute(
                        "SELECT name, type FROM pragma_table_info(?) LIMIT 100", (name,)
                    )
                ]}
                for name in names[:200]
            ],
            "truncated": len(names) > 200,
        }


def run(path: Path, sql: str, max_rows: int) -> dict:
    if not 1 <= max_rows <= ROW_LIMIT or not 1 <= len(sql) <= 8000:
        raise ValueError("Invalid query or row limit")
    if not re.match(r"\s*(?:SELECT|WITH)\b", sql, re.IGNORECASE):
        raise ValueError("Use a single SELECT or WITH query")
    with closing(connect(path)) as database:
        tables = set(table_names(database)[:200])
        if hasattr(database, "setlimit"):
            database.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 1_000_000)
            database.setlimit(sqlite3.SQLITE_LIMIT_COLUMN, 100)

        def authorize(action, first, second, schema, source):
            if action in {sqlite3.SQLITE_SELECT, sqlite3.SQLITE_RECURSIVE}:
                return sqlite3.SQLITE_OK
            if action == sqlite3.SQLITE_READ and schema == "main" and first in tables:
                return sqlite3.SQLITE_OK
            if action == sqlite3.SQLITE_FUNCTION and (second or "").lower() in FUNCTIONS:
                return sqlite3.SQLITE_OK
            return sqlite3.SQLITE_DENY

        deadline = monotonic() + 2
        database.set_authorizer(authorize)
        database.set_progress_handler(lambda: int(monotonic() >= deadline), 1000)
        try:
            cursor = database.execute(sql)
            columns = [column[0] for column in cursor.description or ()]
            if not 1 <= len(columns) <= 30 or any(len(column) > 150 for column in columns):
                raise ValueError("Use one to 30 bounded result columns")
            rows = []
            budget = 24000
            truncated = False
            for row in cursor:
                if len(rows) >= max_rows or budget <= 0:
                    truncated = True
                    break
                values = []
                for value in row:
                    length = len(value) if isinstance(value, str) else 0
                    if isinstance(value, bytes) or isinstance(value, float) and not math.isfinite(value):
                        values.append(None)
                    elif length:
                        cap = min(500, budget)
                        values.append(value[:cap])
                        budget -= min(cap, length)
                        if length > cap:
                            truncated = True
                    else:
                        values.append(value)
                rows.append(values)
        except sqlite3.DatabaseError as exc:
            raise ValueError("Invalid, unauthorized or over-budget read-only query") from exc
    return {"file": path.name, "columns": columns, "rows": rows, "truncated": truncated}
