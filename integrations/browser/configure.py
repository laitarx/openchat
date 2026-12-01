#!/usr/bin/env python3
"""Prepare a disabled OpenCode MCP entry for an explicitly installed Playwright MCP server."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import shutil


def browser_config(node: str, cli: Path, output: Path, headed: bool = False) -> dict:
    executable = Path(node).expanduser().resolve()
    package = cli.expanduser().resolve()
    if not executable.is_file() or not package.is_file() or package.name != "cli.js":
        raise ValueError("Choose the local Node executable and installed @playwright/mcp cli.js")
    metadata = json.loads((package.parent / "package.json").read_text(encoding="utf-8"))
    if metadata.get("name") != "@playwright/mcp":
        raise ValueError("CLI must be in the installed @playwright/mcp package")
    destination = output.expanduser().resolve()
    destination.mkdir(parents=True, exist_ok=True)
    command = [str(executable), str(package), "--browser", "chromium", "--isolated",
               "--sandbox", "--block-service-workers", "--output-dir", str(destination)]
    if not headed:
        command.append("--headless")
    return {"mcp": {"servers": {"openchat_browser": {
        "type": "local", "protocol": "legacy", "command": command,
        "disabled": True, "codemode": False
    }}}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cli", required=True, type=Path, help="Installed @playwright/mcp/cli.js")
    parser.add_argument("--node", default=shutil.which("node"))
    parser.add_argument("--media-dir", type=Path, default=Path.home() / "OpenChatData" / "browser")
    parser.add_argument("--output", required=True, type=Path, help="New configuration snippet")
    parser.add_argument("--headed", action="store_true", help="Display a separate browser window")
    args = parser.parse_args()
    if not args.node:
        parser.error("Install Node.js 20+ first")
    output = args.output.expanduser()
    if output.exists() or output.is_symlink():
        parser.error("Output file already exists")
    config = browser_config(args.node, args.cli, args.media_dir, args.headed)
    with output.open("x", encoding="utf-8") as stream:
        json.dump(config, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print("Created disabled browser entry. Review permissions, merge into OpenChat configuration and enable manually.")


if __name__ == "__main__":
    main()
