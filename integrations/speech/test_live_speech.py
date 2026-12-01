"""Exercise the real speech bridge over MCP with a local multilingual model."""
import base64
import io
import wave
import json
from pathlib import Path
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unittest

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

MODEL = os.environ.get("OPENCHAT_TEST_WHISPER_MODEL")


@unittest.skipUnless(MODEL, "requires a local multilingual Faster-Whisper model and eSpeak NG")
class LiveSpeechTest(unittest.IsolatedAsyncioTestCase):
    async def test_transcribe_english_and_arabic_over_stdio(self):
        with tempfile.TemporaryDirectory() as directory:
            audio = Path(directory)
            synth = shutil.which("espeak-ng")
            self.assertIsNotNone(synth)
            for language, text in (
                ("en", "This is a test. The blue notebook is on the table."),
                ("ar", "السلام عليكم. مرحبا بكم. هذا اختبار باللغة العربية. السلام عليكم."),
            ):
                subprocess.run([synth, "-v", language, "-s", "135", "-w", str(audio / f"{language}.wav"), text],
                               check=True, timeout=15)

            params = StdioServerParameters(
                command=sys.executable,
                args=[str(Path(__file__).with_name("server.py"))],
                env={**os.environ, "OPENCHAT_AUDIO_ROOT": directory, "OPENCHAT_WHISPER_MODEL": str(MODEL),
                     "OPENCHAT_WHISPER_DEVICE": "cpu", "HF_HUB_OFFLINE": "1"},
            )
            async with stdio_client(params) as (reader, writer):
                async with ClientSession(reader, writer) as session:
                    await session.initialize()
                    denied = await session.call_tool("transcribe_audio", {"name": "en.wav", "language": "en"})
                    self.assertTrue(denied.isError)
                    self.assertIn("approve", str(denied.content))
                    for language, expected_script in (("en", r"[a-z]{3}"), ("ar", r"[\u0621-\u064a]{3}")):
                        start = time.monotonic()
                        response = await session.call_tool("transcribe_audio", {
                            "name": f"{language}.wav", "language": language, "confirmed": True,
                        })
                        self.assertFalse(response.isError, response.content)
                        result = response.structuredContent or json.loads(response.content[0].text)
                        self.assertIsInstance(result, dict)
                        self.assertEqual(result["language"], language)
                        self.assertFalse(result["truncated"])
                        self.assertGreater(result["duration_seconds"], 0)
                        self.assertRegex(result["text"].lower(), expected_script)
                        self.assertTrue(result["segments"])
                        if language == "en":
                            self.assertIn("table", result["text"].lower())
                        else:
                            self.assertRegex(result["text"], re.compile(r"سلام|عربي|مرحبا"))
                        print(f"{language}: {result['duration_seconds']} s audio, "
                              f"{time.monotonic() - start:.2f} s MCP transcription: {result['text']}")


@unittest.skipUnless(shutil.which("espeak-ng"), "requires installed eSpeak NG")
class LiveSynthesisTest(unittest.IsolatedAsyncioTestCase):
    async def test_synthesize_english_and_arabic_over_stdio(self):
        params = StdioServerParameters(
            command=sys.executable,
            args=[str(Path(__file__).with_name("server.py"))],
        )
        async with stdio_client(params) as (reader, writer):
            async with ClientSession(reader, writer) as session:
                await session.initialize()
                refused = await session.call_tool("speak_local", {"text": "Hello", "language": "en"})
                self.assertTrue(refused.isError)
                for lang, phrase in (("en", "Hello from OpenChat."), ("ar", "مرحبا من أوبن شات.")):
                    spoken = await session.call_tool("speak_local", {"text": phrase, "language": lang, "confirmed": True})
                    self.assertFalse(spoken.isError, spoken.content)
                    resource = spoken.content[0].resource
                    self.assertEqual(resource.mimeType, "audio/wav")
                    raw = base64.b64decode(resource.blob, validate=True)
                    with wave.open(io.BytesIO(raw), "rb") as wav:
                        self.assertGreater(wav.getnframes(), 0)
                        self.assertTrue(any(wav.readframes(wav.getnframes())))


if __name__ == "__main__":
    unittest.main()
