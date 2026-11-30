import io
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import wave

import server


class SpeechTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        root_patch = patch.object(server, "ROOT", self.root)
        root_patch.start()
        self.addCleanup(root_patch.stop)
        with wave.open(str(self.root / "sample.wav"), "wb") as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(16000)
            out.writeframes(b"\0" * 32000)

    def test_audio_validation_and_consent(self):
        self.assertEqual(server.checked_audio("sample.wav")[1], 1.0)
        self.assertEqual(server.list_audio()[0]["name"], "sample.wav")
        for name in ("../sample.wav", "C:/sample.wav", "CON.wav", "sample.mp3"):
            with self.assertRaises(ValueError):
                server.audio_path(name)
        with patch.object(server, "get_model") as model:
            with self.assertRaises(ValueError):
                server.transcribe_audio("sample.wav")
            model.assert_not_called()
        (self.root / "bad.wav").write_bytes(b"invalid")
        with self.assertRaises(ValueError):
            server.checked_audio("bad.wav")

    def test_transcription_result_and_language(self):
        model = SimpleNamespace()
        model.transcribe = lambda data, **kw: (
            iter([SimpleNamespace(text=" مرحبًا ", start=0, end=0.5),
                  SimpleNamespace(text=" بالعالم ", start=0.5, end=1)]),
            SimpleNamespace(language="ar"))
        with patch.object(server, "get_model", return_value=model):
            answer = server.transcribe_audio("sample.wav", "ar", True)
        self.assertEqual(answer["text"], "مرحبًا بالعالم")
        self.assertEqual(answer["language"], "ar")
        self.assertEqual(len(answer["segments"]), 2)

    def test_speech_requires_approval_and_valid_text(self):
        with patch.object(server.shutil, "which") as locate:
            for text, language, confirmed in (("hello", "en", False), ("hello", "fr", True), ("", "en", True), ("x" * 1201, "en", True)):
                with self.assertRaises(ValueError):
                    server.speak_local(text, language, confirmed)
            locate.assert_not_called()

    def test_no_model_download_without_local_files(self):
        with patch.dict("os.environ", {"OPENCHAT_WHISPER_MODEL": str(self.root)}), patch.object(server, "_model", None):
            with self.assertRaises(ValueError):
                server.get_model()


if __name__ == "__main__":
    unittest.main()
