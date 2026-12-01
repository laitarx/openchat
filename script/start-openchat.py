#!/usr/bin/env python3
"""Serve the built OpenChat app and API on one loopback origin with separate user data."""
from __future__ import annotations

import argparse
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys

REPO = Path(__file__).resolve().parent.parent
DEFAULT_PORT = 44180
APP_INDEX = REPO / "packages" / "app" / "dist" / "index.html"


def port_number(raw: str) -> int:
    port = int(raw)
    if not 1024 <= port <= 65535:
        raise argparse.ArgumentTypeError("Choose an unprivileged port between 1024 and 65535")
    return port


def isolated_environment(root: Path, inherited: dict[str, str]) -> dict[str, str]:
    # The source fork must not use another installation's DB, service registration,
    # provider config or build-time telemetry/auth configuration by accident.
    env = {key: value for key, value in inherited.items()
           if not key.upper().startswith(("OPENCODE_", "VITE_", "SENTRY_"))}
    env.update({
        "XDG_CONFIG_HOME": str(root / "xdg-config"),
        "XDG_DATA_HOME": str(root / "data"),
        "XDG_CACHE_HOME": str(root / "cache"),
        "XDG_STATE_HOME": str(root / "state"),
        "OPENCODE_CONFIG_DIR": str(root / "config"),
        "OPENCODE_DB": str(root / "data" / "openchat.db"),
        "VITE_OPENCHAT_CHAT_HOME": "1",
    })
    return env


def prepare(root: Path, env: dict[str, str]) -> None:
    root.mkdir(parents=True, exist_ok=True)
    for key in ("XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME", "OPENCODE_CONFIG_DIR"):
        target = Path(env[key])
        if target.resolve().parent != root or target.is_symlink():
            raise ValueError("The OpenChat data subdirectories must be directly inside its selected data root")
        target.mkdir(parents=True, exist_ok=True)
    database = Path(env["OPENCODE_DB"])
    if database.is_symlink() or database.resolve().parent != (root / "data").resolve():
        raise ValueError("OpenChat database must not point outside its data directory")


def ensure_free(port: int) -> None:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", port))


def server_command(bun: str, port: int) -> list[str]:
    return [bun, "run", "--cwd", "packages/cli", "src/index.ts", "serve",
            "--hostname", "127.0.0.1", "--port", str(port)]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-root", type=Path, default=Path.home() / "OpenChatData")
    parser.add_argument("--port", type=port_number, default=DEFAULT_PORT)
    parser.add_argument("--skip-build", action="store_true", help="Reuse your previously built, trusted app assets")
    args = parser.parse_args()
    bun = shutil.which("bun")
    if not bun:
        parser.error("Install the Bun version pinned in the root package.json")
    if not (REPO / "node_modules").is_dir():
        parser.error("Run bun install --frozen-lockfile in the repository first")
    root = args.data_root.expanduser().resolve()
    if root == REPO or REPO in root.parents:
        parser.error("Choose a data directory outside the Git checkout")
    env = isolated_environment(root, dict(os.environ))
    try:
        prepare(root, env)
        ensure_free(args.port)
    except (ValueError, OSError) as exc:
        parser.error(f"Cannot prepare OpenChat data or bind the chosen port: {exc}")
    if not args.skip_build:
        subprocess.run([bun, "run", "--cwd", "packages/app", "build"], cwd=REPO, env=env, check=True)
    if not APP_INDEX.is_file():
        parser.error("No built app found; run without --skip-build")
    # A port may become occupied during the build. The server itself also checks its bind.
    ensure_free(args.port)
    print(f"OpenChat: http://127.0.0.1:{args.port}", flush=True)
    print(f"Separate local data: {root}", flush=True)
    print(f"Config directory: {env['OPENCODE_CONFIG_DIR']}", flush=True)
    print("Wait for 'server listening' in this terminal, then open the URL. Use the server password printed by the engine when asked; keep it private.", flush=True)
    print("Only this computer can connect. Press Ctrl+C to stop the foreground server.", flush=True)
    try:
        result = subprocess.run(server_command(bun, args.port), cwd=REPO, env=env, check=False)
        raise SystemExit(result.returncode)
    except KeyboardInterrupt:
        raise SystemExit(130)


if __name__ == "__main__":
    main()
