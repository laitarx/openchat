# Optional Windows computer-use bridge (experimental)

OpenChat reuses PyAutoGUI for primary-monitor input and screenshots. It is not a model, a remote desktop server, a security sandbox or an unattended agent. Run only in a trusted interactive Windows user session; never run as administrator or expose the OpenChat service publicly. The approved region is configured by the user, up to 1920×1080; the server fails closed if it is missing or outside the primary screen.

Prepare a disabled configuration and dependencies with:

```powershell
python script/setup-openchat-integrations.py --only device --device-region "0,0,1280,720" --install --output device-config.json
```

Adjust coordinates for your screen. Merge the reviewed entry into OpenChat's separate configuration, then enable it through Manage MCP tools with normal engine permission prompts. Never give an agent blanket allow rules for device operations.

`device_scope` reports the region. Each screenshot, single left click, simple key or short printable ASCII typing request requires both explicit approval in the conversation and a fresh local Windows OK/Cancel dialog with the exact operation. Screenshot pixels may be sent to your chosen model; hide sensitive content first. Keyboard actions require a foreground window fully inside the region; click coordinates must lie inside the region and foreground window. After consent, a changed foreground handle/bounds or display fails closed. This check does not guarantee window content is unchanged. Cancel the dialog or let it expire after 30 seconds. Moving the mouse to a primary-screen corner triggers PyAutoGUI's fail-safe on its next check. Disconnect the MCP to stop subsequent actions. An input already delivered cannot be undone.

No clipboard, arbitrary shell, hotkeys, secrets, background input, elevated windows, multi-monitor control or automated chains are supported. ASCII input follows the active keyboard layout and does not provide general Arabic typing yet. Test a harmless local editor before wider use. CI exercises validation, consent denial and changed-window logic with mocks; real screen/mouse/keyboard acceptance remains pending.

Added bounded Unicode keyboard input (including Arabic) using Windows SendInput without the clipboard, and approved wheel scrolling. Both retain fresh local consent, region and foreground-window checks. No unattended control; actual Windows field acceptance remains pending.

`device_status` reports whether the current bridge is paused or busy. Ask the assistant to call `device_pause` to cancel pending consent and block subsequent actions in that bridge process. Resume with `device_resume` and confirm it on the local desktop. Each action still needs fresh approval. Disconnect the MCP server through the tools panel to stop the bridge itself.
