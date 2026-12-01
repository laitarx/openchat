#!/usr/bin/env python3
"""Prepare optional local MCP integrations without modifying any active OpenCode configuration."""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
import subprocess
import sys
import venv

REPO = Path(__file__).resolve().parent.parent
DEFAULT_INTEGRATIONS = ("documents", "search", "comfyui")
INTEGRATIONS = (*DEFAULT_INTEGRATIONS, "python", "speech", "device")


def python_in(env: Path) -> Path:
    return env / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")


def port(value: str) -> int:
    result = int(value)
    if not 1 <= result <= 65535:
        raise argparse.ArgumentTypeError("port must be 1–65535")
    return result


def config_for(root: Path, selected: list[str], *, comfy_port: int, search_port: int,
               font: Path | None, enable: bool, whisper_model: Path | None = None, device_region: str | None = None) -> dict:
    interpreter = python_in(root / "venv")
    servers = {}
    environments = {
        "python": {},
        "device": {"OPENCHAT_DEVICE_REGION": device_region or ""},
        "speech": {"OPENCHAT_AUDIO_ROOT": str(root / "audio"), "OPENCHAT_WHISPER_DEVICE": "cpu"},
        "documents": {"OPENCHAT_DOCUMENT_ROOT": str(root / "documents")},
        "search": {"OPENCHAT_SEARCH_PORT": str(search_port)},
        "comfyui": {"OPENCHAT_COMFY_PORT": str(comfy_port),
                    "OPENCHAT_COMFY_WORKFLOWS": str(root / "workflows"),
                    "OPENCHAT_COMFY_EXPORTS": str(root / "media")},
    }
    if whisper_model is not None:
        environments["speech"]["OPENCHAT_WHISPER_MODEL"] = str(whisper_model)
    if font is not None:
        environments["documents"]["OPENCHAT_PDF_FONT"] = str(font)
    for name in dict.fromkeys(selected):
        if name not in INTEGRATIONS:
            raise ValueError("Unknown integration")
        if name == "device":
            if not device_region or not re.fullmatch(r"[0-9]{1,5},[0-9]{1,5},[0-9]{1,4},[0-9]{1,4}", device_region):
                raise ValueError("Device setup requires explicit x,y,width,height region")
            _, _, width, height = map(int, device_region.split(","))
            if not 1 <= width <= 1920 or not 1 <= height <= 1080:
                raise ValueError("Device region must be at most 1920 by 1080")
        script = REPO / "integrations" / name / "server.py"
        if not script.is_file():
            raise FileNotFoundError(script)
        servers["openchat_" + name] = {
            "type": "local",
            "protocol": "legacy",
            "command": [str(interpreter), str(script)],
            "environment": environments[name],
            "disabled": name == "device" or not enable,
            **({"codemode": False} if name in ("documents", "speech", "device") else {}),
        }
    return {"mcp": {"servers": servers}}


def write_config(output: Path, config: dict) -> None:
    # Never overwrite an existing file or follow a final-component symlink.
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("x", encoding="utf-8") as stream:
        json.dump(config, stream, ensure_ascii=False, indent=2)
        stream.write("\n")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-root", type=Path, default=Path.home() / "OpenChatData")
    parser.add_argument("--only", choices=INTEGRATIONS, nargs="+", default=list(DEFAULT_INTEGRATIONS))
    parser.add_argument("--comfy-port", type=port, default=8188)
    parser.add_argument("--search-port", type=port, default=8080)
    parser.add_argument("--pdf-font", type=Path, help="Optional existing Unicode TTF/OTF file")
    parser.add_argument("--whisper-model", type=Path, help="Existing converted local Faster-Whisper model directory")
    parser.add_argument("--device-region", help="Explicit primary monitor x,y,width,height pixels for device tools")
    parser.add_argument("--output", type=Path, help="New configuration snippet (never overwritten)")
    parser.add_argument("--install", action="store_true", help="Explicitly create venv and install dependencies from PyPI")
    parser.add_argument("--enable", action="store_true", help="Mark entries enabled in the snippet only; does not apply them")
    args = parser.parse_args()
    if sys.version_info < (3, 10):
        parser.error("Python 3.10 or newer is required")
    root = args.data_root.expanduser().resolve()
    font = args.pdf_font.expanduser().resolve() if args.pdf_font else None
    if font and (font.suffix.lower() not in {".ttf", ".otf"} or not font.is_file()):
        parser.error("PDF font must be an existing TTF/OTF file")
    whisper = args.whisper_model.expanduser().resolve() if args.whisper_model else None
    if whisper and not all((whisper / file).is_file() for file in ("model.bin", "config.json", "tokenizer.json")):
        parser.error("Whisper model directory is incomplete")
    output = args.output.expanduser().absolute() if args.output else root / "opencode-integrations.json"
    if output.exists() or output.is_symlink():
        parser.error("Output exists; choose a new filename")
    config = config_for(root, args.only, comfy_port=args.comfy_port, search_port=args.search_port, font=font, enable=args.enable, whisper_model=whisper, device_region=args.device_region)
    root.mkdir(parents=True, exist_ok=True)
    for directory in ("documents", "workflows", "media", "audio"):
        (root / directory).mkdir(exist_ok=True)
    env = root / "venv"
    executable = python_in(env)
    if args.install:
        if not executable.is_file():
            venv.EnvBuilder(with_pip=True).create(env)
        command = [str(executable), "-m", "pip", "install"]
        for integration in dict.fromkeys(args.only):
            command.extend(["-r", str(REPO / "integrations" / integration / "requirements.txt")])
        subprocess.run(command, check=True)
    elif not executable.is_file():
        print("Virtual environment is not installed. Run again with --install and a different output filename before using these entries.", file=sys.stderr)
    write_config(output, config)
    print(f"Config snippet created: {output}")
    print(f"Local data: {root}")
    print("Review and merge only the openchat_* entries into your existing OpenCode configuration.")
    print("Nothing has been enabled in the running application. Keep tool permissions on.")
    print("SearXNG, ComfyUI and Docker are separate services; this script does not install or launch them.")


if __name__ == "__main__":
    main()
