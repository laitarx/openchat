from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import AsyncMock, Mock, patch

import server


class ScopeTest(TestCase):
    def test_region_and_point_boundaries(self):
        region = server.parse_region("10,20,300,200")
        self.assertTrue(server.contains(region, 10, 20))
        self.assertFalse(server.contains(region, 310, 20))
        self.assertFalse(server.contains(region, 10, 220))
        for value in ("", "-1,0,100,100", "0,0,0,100", "0,0,1921,1080"):
            with self.assertRaises(ValueError):
                server.parse_region(value)
        self.assertTrue(server.target_allowed(region, (10, 20, 310, 220)))
        self.assertFalse(server.target_allowed(region, (0, 0, 310, 220)))
        self.assertFalse(server.target_allowed(region, (30, 30, 100, 100), (20, 20)))

    def test_text_bounds(self):
        self.assertTrue(server.valid_text("OpenChat"))
        for value in ("", "x" * 121, "a\nb", "a\x00b", "عربي"):
            self.assertFalse(server.valid_text(value))


class DeviceTest(IsolatedAsyncioTestCase):
    async def test_unapproved_actions_never_touch_backend(self):
        with patch.object(server, "backend") as gui:
            for call in (server.device_click(20, 30), server.device_type("test"), server.device_key("enter"), server.device_screenshot()):
                with self.assertRaises(PermissionError):
                    await call
            gui.assert_not_called()

    async def test_local_denial_and_changed_window_never_click(self):
        gui = Mock()
        first = (1, (0, 0, 300, 200), "Fixture")
        changed = (2, (0, 0, 300, 200), "Other")
        with patch.object(server, "backend", return_value=gui), patch.object(server, "region_for", return_value=(0, 0, 300, 200)):
            with patch.object(server, "foreground", return_value=first), patch.object(server, "local_approval", new=AsyncMock(side_effect=PermissionError)):
                with self.assertRaises(PermissionError):
                    await server.device_click(20, 30, True)
            with patch.object(server, "foreground", side_effect=[first, changed]), patch.object(server, "local_approval", new=AsyncMock()):
                with self.assertRaises(RuntimeError):
                    await server.device_click(20, 30, True)
            gui.click.assert_not_called()

    async def test_approved_single_click(self):
        gui = Mock()
        with patch.object(server, "backend", return_value=gui), patch.object(server, "region_for", return_value=(0, 0, 300, 200)), patch.object(server, "foreground", return_value=(1, (0, 0, 300, 200), "Fixture")), patch.object(server, "local_approval", new=AsyncMock()) as approval:
            result = await server.device_click(20, 30, True)
            self.assertEqual(result["state"], "input_sent")
            approval.assert_awaited_once()
            gui.click.assert_called_once_with(20, 30)
