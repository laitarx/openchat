"""Opt-in offline speech transcription with the existing Faster-Whisper engine."""
from __future__ import annotations
import io
import math
import os
from pathlib import Path
import re
import threading
import wave

from mcp.server.fastmcp import FastMCP

mcp = FastMCP("OpenChat Speech")
ROOT = Path(os.environ.get("OPENCHAT_AUDIO_ROOT", "openchat-audio")).expanduser().resolve()
MAX_BYTES = 32 * 1024 * 1024
MAX_DURATION = 180
MAX_TEXT = 24000
LOCK = threading.Lock()
_model = None


def audio_path(name: str) -> Path:
    if not re.fullmatch(r"[\w][\w .()-]{0,119}", name) or Path(name).suffix.lower() != ".wav":
        raise ValueError("Choose a plain WAV filename in the configured audio folder")
    if name.split(".")[0].strip().upper() in {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}:
        raise ValueError("Reserved filename")
    path = ROOT / name
    if path.is_symlink() or path.resolve().parent != ROOT or not path.is_file():
        raise ValueError("Audio file missing or outside the audio folder")
    if path.stat().st_size > MAX_BYTES:
        raise ValueError("Audio exceeds 32 MiB")
    return path


def checked_audio(name: str):
    path = audio_path(name)
    with path.open("rb") as stream:
        data = stream.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("Audio exceeds 32 MiB")
    try:
        with wave.open(io.BytesIO(data), "rb") as source:
            channels, width, rate, frames = source.getnchannels(), source.getsampwidth(), source.getframerate(), source.getnframes()
            if channels not in (1, 2) or width != 2 or not 8000 <= rate <= 48000:
                raise ValueError("Use 16-bit PCM WAV, mono/stereo, 8–48 kHz")
            duration = frames / rate
            if not 0 < duration <= MAX_DURATION:
                raise ValueError("Audio must be at most 180 seconds")
            if len(source.readframes(frames)) != frames * channels * width:
                raise ValueError("WAV data is truncated")
    except (wave.Error, EOFError) as exc:
        raise ValueError("Invalid PCM WAV") from exc
    return data, duration


def get_model():
    global _model
    if _model is not None:
        return _model
    raw = os.environ.get("OPENCHAT_WHISPER_MODEL")
    if not raw:
        raise RuntimeError("Configure OPENCHAT_WHISPER_MODEL with a trusted local converted multilingual Whisper directory")
    path = Path(raw).expanduser().resolve()
    for name in ("model.bin", "config.json", "tokenizer.json"):
        if not (path / name).is_file():
            raise ValueError("The local Faster-Whisper model directory is incomplete")
    device = os.environ.get("OPENCHAT_WHISPER_DEVICE", "cpu")
    if device not in {"cpu", "cuda"}:
        raise ValueError("Speech device must be cpu or cuda")
    # No fallback to Hugging Face downloads, and no model ID from tool input.
    os.environ["HF_HUB_OFFLINE"] = "1"
    from faster_whisper import WhisperModel
    _model = WhisperModel(str(path), device=device, compute_type="int8" if device == "cpu" else "float16",
                          local_files_only=True, cpu_threads=4, num_workers=1)
    return _model


@mcp.tool()
def list_audio() -> list[dict]:
    """List supported WAV files in the user's chosen speech input directory."""
    if not ROOT.is_dir():
        return []
    result = []
    for file in ROOT.iterdir():
        if len(result) >= 100:
            break
        try:
            path = audio_path(file.name)
            result.append({"name": path.name, "bytes": path.stat().st_size})
        except (OSError, ValueError):
            continue
    return sorted(result, key=lambda item: item["name"].casefold())


@mcp.tool()
def transcribe_audio(name: str, language: str = "auto", confirmed: bool = False) -> dict:
    """Transcribe a user-approved local WAV file with Faster-Whisper. Supports Arabic and other model languages. Tool output may be sent to the selected LLM; ask permission before calling."""
    if not confirmed:
        raise ValueError("Ask the user to approve transcription and use of the transcript as tool output first")
    if language != "auto" and not re.fullmatch(r"[a-z]{2}", language):
        raise ValueError("Use auto or a two-letter language code, e.g. ar or en")
    if not LOCK.acquire(blocking=False):
        raise RuntimeError("A transcription is already running")
    try:
        data, duration = checked_audio(name)
        segments, info = get_model().transcribe(io.BytesIO(data), language=None if language == "auto" else language,
                                                task="transcribe", beam_size=3, vad_filter=True,
                                                condition_on_previous_text=False)
        output = []
        chars = 0
        truncated = False
        for segment in segments:
            value = segment.text.strip()
            if not value:
                continue
            if len(output) >= 300 or chars + len(value) + 1 > MAX_TEXT:
                truncated = True
                break
            start, end = float(segment.start), float(segment.end)
            if not math.isfinite(start) or not math.isfinite(end) or not 0 <= start <= end <= duration + 1:
                continue
            output.append({"start": round(start, 2), "end": round(end, 2), "text": value})
            chars += len(value) + 1
        return {"file": name, "duration_seconds": round(duration, 2), "language": info.language,
                "text": " ".join(item["text"] for item in output), "segments": output,
                "truncated": truncated, "warning": "Machine transcription may contain errors; review before relying on it."}
    finally:
        LOCK.release()


if __name__ == "__main__":
    mcp.run(transport="stdio")
