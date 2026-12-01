"""Opt-in, local Windows primary-screen controls. Every operation needs a fresh local approval."""
from __future__ import annotations

import asyncio
import io
import os
from pathlib import Path
import re
import sys

from mcp.server.fastmcp import FastMCP, Image

mcp = FastMCP("OpenChat device")
LOCK = asyncio.Lock()
PAUSED = False
PAUSE_TICKET = object()
PENDING_APPROVAL: asyncio.Task | None = None
KEYS = frozenset(("enter", "tab", "esc", "left", "right", "up", "down", "home", "end",
                  "pageup", "pagedown", "backspace", "space"))


def parse_region(value: str) -> tuple[int, int, int, int]:
    if not re.fullmatch(r"[0-9]{1,5},[0-9]{1,5},[0-9]{1,4},[0-9]{1,4}", value):
        raise ValueError("Set OPENCHAT_DEVICE_REGION to x,y,width,height in primary monitor pixels")
    x, y, w, h = map(int, value.split(","))
    if not 1 <= w <= 1920 or not 1 <= h <= 1080:
        raise ValueError("The authorized region must be at most 1920 by 1080")
    return x, y, w, h


def contains(region, x, y):
    left, top, width, height = region
    return left <= x < left + width and top <= y < top + height


def valid_text(text: str) -> bool:
    return 1 <= len(text) <= 120 and all(32 <= ord(char) <= 126 for char in text)


def backend():
    if sys.platform != "win32":
        raise RuntimeError("Device automation is available only in an interactive Windows desktop")
    import pyautogui
    pyautogui.FAILSAFE = True
    pyautogui.PAUSE = 0.1
    return pyautogui


def region_for(gui):
    region = parse_region(os.environ.get("OPENCHAT_DEVICE_REGION", ""))
    width, height = gui.size()
    x, y, w, h = region
    if x + w > width or y + h > height:
        raise ValueError("Authorized region is outside the primary monitor")
    return region


def foreground():
    """Return the actual foreground window handle and its bounds, not a caller-selected window."""
    import ctypes
    from ctypes import wintypes
    user = ctypes.windll.user32
    user.GetForegroundWindow.restype = wintypes.HWND
    user.GetWindowRect.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.RECT))
    user.GetWindowRect.restype = wintypes.BOOL
    user.GetWindowTextW.argtypes = (wintypes.HWND, wintypes.LPWSTR, ctypes.c_int)
    user.GetWindowTextW.restype = ctypes.c_int
    hwnd = user.GetForegroundWindow()
    rect = wintypes.RECT()
    if not hwnd or not user.GetWindowRect(hwnd, ctypes.byref(rect)):
        raise RuntimeError("No foreground window is available")
    title = ctypes.create_unicode_buffer(256)
    user.GetWindowTextW(hwnd, title, len(title))
    return hwnd, (rect.left, rect.top, rect.right, rect.bottom), title.value


def target_allowed(region, bounds, point=None):
    left, top, right, bottom = bounds
    if right <= left or bottom <= top:
        return False
    if point is not None:
        x, y = point
        return contains(region, x, y) and left <= x < right and top <= y < bottom
    # Keyboard operations require the whole foreground window within the chosen area.
    return contains(region, left, top) and contains(region, right - 1, bottom - 1)


async def local_approval(message: str):
    if sys.platform != "win32":
        raise RuntimeError("Interactive Windows consent required")
    process = await asyncio.create_subprocess_exec(
        sys.executable, str(Path(__file__).with_name("consent.py")),
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
        creationflags=0x08000000,
    )
    try:
        await asyncio.wait_for(process.communicate(message.encode("utf-8")), timeout=30)
        if process.returncode != 0:
            raise PermissionError("Local user declined the operation")
    except asyncio.TimeoutError as exc:
        raise PermissionError("Local approval expired") from exc
    finally:
        if process.returncode is None:
            try:
                process.kill()
            except ProcessLookupError:
                pass
            await process.wait()


def explicit(confirmed):
    if not confirmed:
        raise PermissionError("Ask the user to approve this individual operation first")


async def device_approval(message: str):
    global PENDING_APPROVAL
    if PAUSED:
        raise PermissionError("Device controls are paused")
    task = asyncio.create_task(local_approval(message))
    PENDING_APPROVAL = task
    try:
        await task
    finally:
        PENDING_APPROVAL = None
    if PAUSED:
        raise PermissionError("Device controls were paused")


@mcp.tool()
async def device_status() -> dict:
    """Read the bridge status without capturing the screen or sending input."""
    return {"paused": PAUSED, "action_in_progress": LOCK.locked()}


@mcp.tool()
async def device_pause() -> dict:
    """Stop accepting device actions and cancel any pending consent dialog."""
    global PAUSED, PAUSE_TICKET
    PAUSED = True
    PAUSE_TICKET = object()
    if PENDING_APPROVAL is not None:
        PENDING_APPROVAL.cancel()
    return {"paused": PAUSED, "action_in_progress": LOCK.locked()}


@mcp.tool()
async def device_resume(confirmed: bool = False) -> dict:
    """Resume this bridge only after fresh approval on the local Windows desktop."""
    global PAUSED, PENDING_APPROVAL
    explicit(confirmed)
    if LOCK.locked():
        raise RuntimeError("Wait for the previous device action to finish")
    async with LOCK:
        if not PAUSED:
            return {"paused": False}
        ticket = PAUSE_TICKET
        task = asyncio.create_task(local_approval("Resume OpenChat device controls? Individual actions still require approval."))
        PENDING_APPROVAL = task
        try:
            await task
        finally:
            PENDING_APPROVAL = None
        # A pause may have arrived after the dialog completed and before this task resumed.
        if ticket is not PAUSE_TICKET:
            raise PermissionError("Resume cancelled")
        PAUSED = False
    return {"paused": False}


@mcp.tool()
def device_scope() -> dict:
    """Describe the configured primary-monitor region. Does not capture a screen or control it."""
    gui = backend()
    x, y, w, h = region_for(gui)
    return {"x": x, "y": y, "width": w, "height": h, "coordinates": "absolute primary-monitor pixels",
            "approval": "Every screenshot or input action requires fresh local approval"}


@mcp.tool()
async def device_screenshot(confirmed: bool = False) -> Image:
    """Capture only the configured region after a local Windows consent dialog. The image may be sent to the selected model."""
    explicit(confirmed)
    if PAUSED:
        raise PermissionError("Device controls are paused")
    if LOCK.locked():
        raise RuntimeError("A device action is already in progress")
    async with LOCK:
        gui = backend()
        region = region_for(gui)
        await device_approval(f"Share a screenshot of primary monitor region {region} with the selected AI model?\nHide private data first.\nCancel if unsure.")
        await asyncio.sleep(0.2)
        if PAUSED:
            raise PermissionError("Device controls are paused")
        if region_for(gui) != region:
            raise RuntimeError("Display configuration changed")
        gui.failSafeCheck()
        picture = gui.screenshot(region=region).convert("RGB")
        if picture.size != region[2:]:
            raise RuntimeError("Unexpected screenshot size")
        output = io.BytesIO()
        picture.save(output, format="JPEG", quality=85)
        if output.tell() > 3 * 1024 * 1024:
            raise ValueError("Screenshot exceeds 3 MiB")
        return Image(data=output.getvalue(), format="jpeg")


async def input_action(confirmed, description, action, point=None):
    explicit(confirmed)
    if PAUSED:
        raise PermissionError("Device controls are paused")
    if LOCK.locked():
        raise RuntimeError("A device action is already in progress")
    async with LOCK:
        gui = backend()
        region = region_for(gui)
        hwnd, bounds, title = foreground()
        if not target_allowed(region, bounds, point):
            raise ValueError("The target must be in the authorized region and foreground window")
        await device_approval(f"Foreground window: {title}\nRegion: {region}\nAction: {description}\nApprove only if you recognize the exact action. Do not enter secrets, authorize payments, or approve security changes through this tool.")
        await asyncio.sleep(0.2)
        if PAUSED:
            raise PermissionError("Device controls are paused")
        next_hwnd, next_bounds, _ = foreground()
        if region_for(gui) != region or next_hwnd != hwnd or next_bounds != bounds or not target_allowed(region, next_bounds, point):
            raise RuntimeError("Target window or display changed; action cancelled")
        gui.failSafeCheck()
        action(gui)
        return {"state": "input_sent", "note": "Input was sent; inspect the resulting screen before another action."}


@mcp.tool()
async def device_click(x: int, y: int, confirmed: bool = False) -> dict:
    """Send one approved left click within the authorized region and foreground window."""
    return await input_action(confirmed, f"Left click at ({x}, {y})", lambda gui: gui.click(x, y), (x, y))


@mcp.tool()
async def device_type(text: str, confirmed: bool = False) -> dict:
    """Type at most 120 printable ASCII characters into the focused window; never type secrets."""
    if not valid_text(text):
        raise ValueError("Use 1–120 printable ASCII characters; no control characters or clipboard")
    return await input_action(confirmed, f"Type exactly: {text}", lambda gui: gui.write(text, interval=0.01))


def valid_unicode(text: str) -> bool:
    import unicodedata
    return 1 <= len(text) <= 120 and all(
        char.isprintable() and unicodedata.category(char) not in {"Cc", "Cf", "Cs"}
        for char in text
    )


def send_unicode(text: str):
    """Use Unicode keyboard events, without touching the clipboard or sending shortcuts."""
    import ctypes
    from ctypes import wintypes
    class MouseInput(ctypes.Structure):
        _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD),
                    ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD), ("extra", ctypes.c_size_t)]
    class KeyboardInput(ctypes.Structure):
        _fields_ = [("wVk", wintypes.WORD), ("wScan", wintypes.WORD), ("dwFlags", wintypes.DWORD),
                    ("time", wintypes.DWORD), ("extra", ctypes.c_size_t)]
    class HardwareInput(ctypes.Structure):
        _fields_ = [("message", wintypes.DWORD), ("paramL", wintypes.WORD), ("paramH", wintypes.WORD)]
    class InputUnion(ctypes.Union):
        _fields_ = [("mi", MouseInput), ("ki", KeyboardInput), ("hi", HardwareInput)]
    class Input(ctypes.Structure):
        _fields_ = [("type", wintypes.DWORD), ("value", InputUnion)]
    raw = text.encode("utf-16-le")
    units = [int.from_bytes(raw[i:i+2], "little") for i in range(0, len(raw), 2)]
    events = (Input * (len(units) * 2))()
    for i, unit in enumerate(units):
        events[i*2].type = events[i*2+1].type = 1
        events[i*2].value.ki = KeyboardInput(0, unit, 0x0004, 0, 0)
        events[i*2+1].value.ki = KeyboardInput(0, unit, 0x0004 | 0x0002, 0, 0)
    user = ctypes.windll.user32
    user.SendInput.argtypes = (wintypes.UINT, ctypes.POINTER(Input), ctypes.c_int)
    user.SendInput.restype = wintypes.UINT
    if user.SendInput(len(events), events, ctypes.sizeof(Input)) != len(events):
        raise RuntimeError("Unicode input incomplete; inspect the window before retrying")


@mcp.tool()
async def device_type_unicode(text: str, confirmed: bool = False) -> dict:
    """Type a short visible Unicode string (including Arabic), without clipboard, after fresh local approval."""
    if not valid_unicode(text):
        raise ValueError("Use 1–120 printable Unicode characters without control or invisible formatting characters")
    return await input_action(confirmed, f"Type exactly: {text}", lambda gui: send_unicode(text))


@mcp.tool()
async def device_scroll(x: int, y: int, steps: int, confirmed: bool = False) -> dict:
    """Scroll a bounded number of wheel steps inside the approved region and foreground window."""
    if not -5 <= steps <= 5 or steps == 0:
        raise ValueError("Choose one to five wheel steps in either direction")
    return await input_action(confirmed, f"Scroll {steps} wheel steps at ({x}, {y})",
                              lambda gui: gui.scroll(steps, x=x, y=y), (x, y))


@mcp.tool()
async def device_key(key: str, confirmed: bool = False) -> dict:
    """Send one approved navigation/editing key; no hotkeys, held modifiers, shell or arbitrary commands."""
    if key not in KEYS:
        raise ValueError("Unsupported key; choose one navigation or editing key")
    return await input_action(confirmed, f"Press {key}", lambda gui: gui.press(key))


if __name__ == "__main__":
    mcp.run(transport="stdio")
