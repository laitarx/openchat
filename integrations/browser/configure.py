#!/usr/bin/env python3
"""Prepare a disabled OpenCode MCP entry for an explicitly installed Playwright MCP server."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import shutil
import stat


def profile_directory(destination: Path, profile: str) -> Path:
    if not re.fullmatch(r"[a-z][a-z0-9-]{0,39}", profile):
        raise ValueError("Use a profile name with lowercase letters, digits and hyphens")
    root = destination / ("openchat-profile-" + profile)
    marker = root / ".openchat-playwright-profile"
    try:
        root.mkdir(mode=0o700)
    except FileExistsError:
        attributes = root.lstat()
        if (not stat.S_ISDIR(attributes.st_mode) or
                getattr(attributes, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
            raise ValueError("The browser profile must be an ordinary directory")
        if marker.is_symlink() or not marker.is_file() or marker.stat().st_size != 3:
            raise ValueError("Choose a new profile name or one created by OpenChat")
        if marker.read_bytes() != b"v1\n":
            raise ValueError("Unrecognized OpenChat profile marker")
    else:
        with marker.open("xb") as stream:
            stream.write(b"v1\n")
    return root


def browser_config(node: str, cli: Path, output: Path, headed: bool = False, profile: str | None = None) -> dict:
    executable = Path(node).expanduser().resolve()
    package = cli.expanduser().resolve()
    if not executable.is_file() or not package.is_file() or package.name != "cli.js":
        raise ValueError("Choose the local Node executable and installed @playwright/mcp cli.js")
    metadata = json.loads((package.parent / "package.json").read_text(encoding="utf-8"))
    if metadata.get("name") != "@playwright/mcp":
        raise ValueError("CLI must be in the installed @playwright/mcp package")
    destination = output.expanduser().resolve()
    destination.mkdir(parents=True, exist_ok=True)
    command = [str(executable), str(package), "--browser", "chromium",
               "--sandbox", "--block-service-workers", "--output-dir", str(destination)]
    if profile:
        if not headed:
            raise ValueError("A persistent profile requires a visible browser window")
        command.extend(["--user-data-dir", str(profile_directory(destination, profile))])
    else:
        command.append("--isolated")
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
    parser.add_argument("--profile", help="Keep browser state in a dedicated, visible OpenChat profile")
    args = parser.parse_args()
    if not args.node:
        parser.error("Install Node.js 20+ first")
    output = args.output.expanduser()
    if output.exists() or output.is_symlink():
        parser.error("Output file already exists")
    config = browser_config(args.node, args.cli, args.media_dir, args.headed, args.profile)
    with output.open("x", encoding="utf-8") as stream:
        json.dump(config, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    print("Created disabled browser entry. Review permissions, merge into OpenChat configuration and enable manually.")


if __name__ == "__main__":
    main()
