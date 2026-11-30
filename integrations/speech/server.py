"""Opt-in offline speech transcription with the existing Faster-Whisper engine."""
from __future__ import annotations
import base64
import io
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import wave

from mcp.server.fastmcp import FastMCP
from mcp.types import BlobResourceContents, EmbeddedResource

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
    cuda_dll_dir = os.environ.get("OPENCHAT_WHISPER_CUDA_DLL_DIR")
    if device == "cuda" and sys.platform == "win32" and cuda_dll_dir:
        from ctypes import WinDLL

        dll_dir = Path(cuda_dll_dir).expanduser()
        if not dll_dir.is_absolute() or not dll_dir.is_dir():
            raise ValueError("OPENCHAT_WHISPER_CUDA_DLL_DIR must be an existing absolute Windows directory")
        libraries = [dll_dir / name for name in ("cublasLt64_12.dll", "cublas64_12.dll")]
        if not all(dll.is_file() for dll in libraries):
            raise ValueError("The configured CUDA directory must contain the two cuBLAS CUDA 12 DLLs")
        # CTranslate2 loads cuBLAS by name later. Preload the configured files in dependency order.
        try:
            for dll in libraries:
                WinDLL(str(dll))
        except OSError as exc:
            raise RuntimeError("Could not load CUDA 12 cuBLAS from the configured directory") from exc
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


@mcp.tool()
def speak_local(text: str, language: str = "ar", confirmed: bool = False) -> list[EmbeddedResource]:
    """After explicit user approval, synthesize short Arabic or English text offline using installed eSpeak NG. Returns an audio download, not a model audio attachment. The voice is synthetic and not a clone."""
    if not confirmed:
        raise ValueError("Ask the user to approve local speech synthesis first")
    if language not in ("ar", "en"):
        raise ValueError("Choose ar or en")
    if not text.strip() or len(text) > 1200 or "\x00" in text:
        raise ValueError("Choose nonempty text of at most 1200 characters")
    binary = shutil.which("espeak-ng")
    if not binary:
        raise RuntimeError("Install eSpeak NG locally to enable speech synthesis")
    # No shell, custom command arguments, arbitrary output paths or network service.
    with tempfile.TemporaryDirectory(prefix="openchat-tts-") as folder:
        output = Path(folder) / "speech.wav"
        try:
            subprocess.run([binary, "-v", language, "-s", "155", "-w", str(output), "--stdin"],
                           input=text.encode("utf-8"), stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=20, check=True)
        except (subprocess.SubprocessError, OSError) as exc:
            raise RuntimeError("Local speech synthesis failed or timed out") from exc
        if not output.is_file() or output.stat().st_size > 10 * 1024 * 1024:
            raise ValueError("Generated audio is missing or too large")
        data = output.read_bytes()
        with wave.open(io.BytesIO(data), "rb") as audio:
            if audio.getnchannels() not in (1, 2) or audio.getsampwidth() != 2 or not 8000 <= audio.getframerate() <= 48000:
                raise ValueError("Unsupported synthesized WAV")
            frames = audio.getnframes()
            if not 0 < frames / audio.getframerate() <= 180:
                raise ValueError("Generated audio exceeds duration limit")
            if len(audio.readframes(frames)) != frames * audio.getnchannels() * audio.getsampwidth():
                raise ValueError("Truncated synthesized audio")
        return [EmbeddedResource(type="resource", resource=BlobResourceContents(
            uri="openchat-download://media/openchat-speech.wav", mimeType="audio/wav",
            blob=base64.b64encode(data).decode("ascii"),
        ))]


if __name__ == "__main__":
    if sys.platform == "win32" and os.environ.get("OPENCHAT_WHISPER_DEVICE") == "cuda" and os.environ.get("OPENCHAT_WHISPER_MODEL"):
        # NumPy's native import can stall after the Windows MCP stdio workers start.
        try:
            import numpy  # noqa: F401
        except ImportError:
            pass  # Leave missing transcription dependencies to the tool's normal error handling.
    mcp.run(transport="stdio")
