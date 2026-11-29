#!/usr/bin/env python3
"""Read local Ollama / LM Studio model catalogs; prepare native OpenCode configuration snippets."""
from __future__ import annotations
import argparse
import json
import os
from pathlib import Path
import re
import sys
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, ProxyHandler, HTTPRedirectHandler, Request

DEFAULTS = {"ollama": 11434, "lmstudio": 1234}
PATHS = {"ollama": "/api/tags", "lmstudio": "/v1/models"}
MAX_BODY = 2 * 1024 * 1024


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def catalog(provider: str, port: int, token: str | None = None) -> dict:
    if provider not in DEFAULTS or not 1 <= port <= 65535:
        raise ValueError("Invalid provider or port")
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = Request(f"http://127.0.0.1:{port}{PATHS[provider]}", headers=headers)
    with build_opener(ProxyHandler({}), NoRedirect()).open(req, timeout=5) as response:
        data = response.read(MAX_BODY + 1)
    if len(data) > MAX_BODY:
        raise ValueError("Model catalog too large")
    value = json.loads(data)
    if not isinstance(value, dict):
        raise ValueError("Invalid catalog")
    return value


def models(provider: str, payload: dict) -> list[dict]:
    entries = payload.get("models" if provider == "ollama" else "data")
    if not isinstance(entries, list):
        raise ValueError("Invalid model list")
    result = {}
    for entry in entries[:500]:
        if not isinstance(entry, dict):
            continue
        name = entry.get("name" if provider == "ollama" else "id")
        if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,199}", name):
            continue
        if provider == "ollama" and (entry.get("remote_host") or entry.get("remote_model") or name.lower().endswith(":cloud") or name.lower().endswith("-cloud")):
            continue
        details = entry.get("details") if isinstance(entry.get("details"), dict) else {}
        result[name] = {"id": name, "size_bytes": entry.get("size") if isinstance(entry.get("size"), int) else None,
                        "family": details.get("family") if isinstance(details.get("family"), str) else None}
    return [result[name] for name in sorted(result)]


def snippet(provider: str, port: int, available: list[dict], selected: list[str]) -> dict:
    if provider not in DEFAULTS or not 1 <= port <= 65535:
        raise ValueError("Invalid provider or port")
    known = {item["id"] for item in available}
    if not selected or len(selected) > 30 or not set(selected) <= known:
        raise ValueError("Choose 1–30 exact model IDs from the discovered list")
    # Use the native provider package in this fork, not an external SDK dependency.
    # A model listing does not establish context size, vision, or tool calling.
    settings = {"baseURL": f"http://127.0.0.1:{port}/v1", "apiKey": "openchat-local"}
    return {"providers": {"openchat-" + provider: {
        "name": "OpenChat " + ("Ollama" if provider == "ollama" else "LM Studio"),
        "package": "@opencode/ai/providers/openai-compatible",
        "settings": settings,
        "models": {name: {"name": name, "type": "chat",
                          "capabilities": {"input": ["text"], "output": ["text"], "tools": False}}
                   for name in dict.fromkeys(selected)}
    }}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("provider", choices=DEFAULTS)
    parser.add_argument("--port", type=int)
    parser.add_argument("--model", action="append", default=[], help="Exact chat model ID; repeat to choose multiple")
    parser.add_argument("--output", type=Path, help="Create a new configuration snippet; never modifies existing configuration")
    parser.add_argument("--token-env", help="Read a local server authentication token from this environment variable for discovery only")
    args = parser.parse_args()
    port = args.port if args.port is not None else DEFAULTS[args.provider]
    token = os.environ.get(args.token_env) if args.token_env else None
    if args.token_env and not token:
        parser.error("Token environment variable is missing")
    try:
        discovered = models(args.provider, catalog(args.provider, port, token))
        if args.output:
            if token:
                parser.error("Authenticated catalogs are discovery-only. Configure server authentication separately using the native provider.")
            config = snippet(args.provider, port, discovered, args.model)
            with args.output.expanduser().open("x", encoding="utf-8") as out:
                json.dump(config, out, ensure_ascii=False, indent=2)
                out.write("\n")
            print("Created a separate configuration snippet. Review and merge it into your OpenChat config.")
        else:
            print(json.dumps(discovered, ensure_ascii=False, indent=2))
            print("Only choose actual local chat models. Catalog visibility does not guarantee local inference, tool calling, model availability or absence of cost.", file=sys.stderr)
    except (ValueError, OSError, URLError) as exc:
        parser.exit(1, f"Local model discovery failed: {exc}\n")


if __name__ == "__main__":
    main()
