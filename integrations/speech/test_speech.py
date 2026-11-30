import ctypes
import struct
import io
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, call, patch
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
            out.writeframes(struct.pack("<hh", 4000, -4000) * 8000)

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

    def test_signal_diagnostics_and_silent_guard(self):
        def fixture(name, samples, channels=1):
            with wave.open(str(self.root / name), "wb") as out:
                out.setnchannels(channels)
                out.setsampwidth(2)
                out.setframerate(16000)
                out.writeframes(samples)

        fixture("silent.wav", bytes(32000))
        fixture("quiet.wav", struct.pack("<hh", 10, -10) * 8000)
        fixture("clipped.wav", struct.pack("<hh", 32767, -32768) * 8000)
        fixture("cancelled.wav", struct.pack("<hh", 4000, -4000) * 16000, 2)
        with patch.object(server, "get_model") as model:
            with self.assertRaisesRegex(ValueError, "approve"):
                server.inspect_audio("sample.wav")
            quality = server.inspect_audio("sample.wav", True)
            self.assertEqual(quality["flags"], [])
            self.assertEqual(quality["active_signal_fraction"], 1.0)
            self.assertEqual(quality["sample_rate_hz"], 16000)
            self.assertIn("quiet_or_sparse_signal", server.inspect_audio("quiet.wav", True)["flags"])
            self.assertIn("clipped", server.inspect_audio("clipped.wav", True)["flags"])
            self.assertIn("silent", server.inspect_audio("cancelled.wav", True)["flags"])
            answer = server.transcribe_audio("silent.wav", "ar", True)
            self.assertEqual(answer["text"], "")
            self.assertIn("silent", answer["audio_quality"]["flags"])
            model.assert_not_called()

    def test_comparison_modes_preserve_explicit_language_and_consent(self):
        model = Mock()
        model.transcribe.return_value = ([], SimpleNamespace(language="ar"))
        with patch.object(server, "get_model", return_value=model):
            for mode, beam, vad in (("standard", 3, True), ("careful", 5, True), ("unfiltered", 5, False)):
                result = server.transcribe_audio("sample.wav", "ar", True, mode)
                self.assertEqual(result["mode"], mode)
                self.assertEqual(model.transcribe.call_args.kwargs["beam_size"], beam)
                self.assertEqual(model.transcribe.call_args.kwargs["vad_filter"], vad)
                self.assertEqual(model.transcribe.call_args.kwargs["language"], "ar")
            with self.assertRaises(ValueError):
                server.transcribe_audio("sample.wav", "ar", True, "unknown")

    def test_speech_requires_approval_and_valid_text(self):
        with patch.object(server.shutil, "which") as locate:
            for text, language, confirmed in (("hello", "en", False), ("hello", "fr", True), ("", "en", True), ("x" * 1201, "en", True)):
                with self.assertRaises(ValueError):
                    server.speak_local(text, language, confirmed)
            locate.assert_not_called()

    def test_windows_cuda_loads_only_configured_cublas_in_dependency_order(self):
        for name in ("model.bin", "config.json", "tokenizer.json"):
            (self.root / name).touch()
        dll_dir = self.root / "cuda"
        dll_dir.mkdir()
        libs = ("cublasLt64_12.dll", "cublas64_12.dll")
        for name in libs:
            (dll_dir / name).touch()
        fake_model = SimpleNamespace(WhisperModel=Mock())
        settings = {
            "OPENCHAT_WHISPER_MODEL": str(self.root),
            "OPENCHAT_WHISPER_DEVICE": "cuda",
            "OPENCHAT_WHISPER_CUDA_DLL_DIR": str(dll_dir),
        }
        with patch.dict("os.environ", settings), patch.object(sys, "platform", "win32"), \
                patch.dict(sys.modules, {"faster_whisper": fake_model}), patch.object(server, "_model", None), \
                patch.object(ctypes, "WinDLL", create=True) as load:
            (dll_dir / libs[0]).unlink()
            with self.assertRaisesRegex(ValueError, "two cuBLAS"):
                server.get_model()
            load.assert_not_called()
            fake_model.WhisperModel.assert_not_called()
            (dll_dir / libs[0]).touch()
            server.get_model()
            self.assertEqual(load.call_args_list, [call(str(dll_dir / name)) for name in libs])
            self.assertEqual(fake_model.WhisperModel.call_args.kwargs["device"], "cuda")
            self.assertEqual(fake_model.WhisperModel.call_args.kwargs["compute_type"], "float16")

    def test_no_model_download_without_local_files(self):
        with patch.dict("os.environ", {"OPENCHAT_WHISPER_MODEL": str(self.root)}), patch.object(server, "_model", None):
            with self.assertRaises(ValueError):
                server.get_model()


if __name__ == "__main__":
    unittest.main()
