import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("setup_openchat", Path(__file__).with_name("setup-openchat-integrations.py"))
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)


class SetupTest(unittest.TestCase):
    def test_paths_ports_and_disabled_defaults(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "space and unicode عربي"
            config = setup.config_for(root, ["documents", "comfyui"], comfy_port=7860, search_port=8080,
                                      font=None, enable=False)
            servers = config["mcp"]["servers"]
            self.assertEqual(set(servers), {"openchat_documents", "openchat_comfyui"})
            self.assertTrue(all(server["disabled"] for server in servers.values()))
            self.assertEqual(servers["openchat_comfyui"]["environment"]["OPENCHAT_COMFY_PORT"], "7860")
            self.assertEqual(servers["openchat_documents"]["environment"]["OPENCHAT_DOCUMENT_ROOT"], str(root / "documents"))
            self.assertEqual(servers["openchat_documents"]["command"][0], str(setup.python_in(root / "venv")))
            self.assertTrue(Path(servers["openchat_documents"]["command"][1]).is_file())

    def test_python_is_explicit_and_disabled(self):
        self.assertNotIn("python", setup.DEFAULT_INTEGRATIONS)
        with tempfile.TemporaryDirectory() as directory:
            config = setup.config_for(Path(directory), ["python"], comfy_port=8188, search_port=8080, font=None, enable=False)
            entry = config["mcp"]["servers"]["openchat_python"]
            self.assertTrue(entry["disabled"])
            self.assertEqual(entry["environment"], {})

    def test_speech_is_opt_in(self):
        self.assertNotIn("speech", setup.DEFAULT_INTEGRATIONS)
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            result = setup.config_for(root, ["speech"], comfy_port=8188, search_port=8080, font=None, enable=False, whisper_model=root / "model")
            entry = result["mcp"]["servers"]["openchat_speech"]
            self.assertTrue(entry["disabled"])
            self.assertEqual(entry["environment"]["OPENCHAT_WHISPER_MODEL"], str(root / "model"))

    def test_device_requires_region_and_stays_disabled(self):
        self.assertNotIn("device", setup.DEFAULT_INTEGRATIONS)
        with tempfile.TemporaryDirectory() as directory:
            kwargs = dict(comfy_port=8188, search_port=8080, font=None, enable=True)
            with self.assertRaises(ValueError):
                setup.config_for(Path(directory), ["device"], **kwargs)
            with self.assertRaises(ValueError):
                setup.config_for(Path(directory), ["device"], device_region="0,0,2000,1000", **kwargs)
            entry = setup.config_for(Path(directory), ["device"], device_region="0,0,800,600", **kwargs)["mcp"]["servers"]["openchat_device"]
            self.assertTrue(entry["disabled"])
            self.assertFalse(entry["codemode"])
            self.assertEqual(entry["environment"]["OPENCHAT_DEVICE_REGION"], "0,0,800,600")

    def test_config_is_exclusive_and_not_applied(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            target = root / "config.json"
            config = setup.config_for(root, ["search"], comfy_port=8188, search_port=8081, font=None, enable=True)
            setup.write_config(target, config)
            self.assertEqual(json.loads(target.read_text()), config)
            self.assertFalse(config["mcp"]["servers"]["openchat_search"]["disabled"])
            with self.assertRaises(FileExistsError):
                setup.write_config(target, {})
            self.assertEqual(json.loads(target.read_text()), config)


if __name__ == "__main__":
    unittest.main()
