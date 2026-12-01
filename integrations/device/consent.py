"""A short-lived interactive Windows consent subprocess. No input action is performed here."""
import ctypes
import sys

if __name__ == "__main__":
    if sys.platform != "win32":
        raise SystemExit(2)
    message = sys.stdin.buffer.read(4096).decode("utf-8", errors="replace")
    # OK/Cancel, warning icon, default Cancel, foreground, topmost. No service notification or UAC.
    flags = 0x00000001 | 0x00000030 | 0x00000100 | 0x00010000 | 0x00040000
    answer = ctypes.windll.user32.MessageBoxW(None, message, "OpenChat local device approval", flags)
    raise SystemExit(0 if answer == 1 else 1)
