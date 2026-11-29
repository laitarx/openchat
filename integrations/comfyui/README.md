# Local ComfyUI integration (experimental)

This optional MCP server lists approved API-format workflows, reads local queue status, queues a workflow with a replacement CLIPTextEncode prompt, and returns output metadata. It supports image or video workflows if installed nodes and models support them. It does not install ComfyUI, download models, or embed previews.

1. Start ComfyUI on the same trusted machine as the OpenCode server, bound to loopback. Default port is 8188; set OPENCHAT_COMFY_PORT to match your instance.
2. Install Python 3.10+ and run `python -m pip install -r integrations/comfyui/requirements.txt` in an isolated virtual environment.
3. Export a trusted workflow in ComfyUI API format into a dedicated folder. Only keep workflows you have personally reviewed, including custom nodes, in this folder. Name files using letters, digits, underscores and hyphens.
4. Merge the MCP entry from opencode.example.json into your existing OpenCode configuration, using the actual absolute paths to your virtual environment's Python and the server script. Do not overwrite existing settings. The sample is disabled by default; enable only after reviewing the tool and workflow. OpenCode v2 uses mcp.servers and disabled, not the old flat MCP configuration.
5. Reload configuration through OpenCode, confirm the MCP connection, and leave tool permission prompts enabled. Request a generation, choose the workflow and its CLIPTextEncode node ID, approve the GPU job, then inspect the returned prompt ID and result metadata. The confirmed argument is an additional advisory guard, not a security boundary; enforce approval in OpenCode's permission settings.
6. View outputs directly in ComfyUI. A queued job does not guarantee generation succeeded.

The bridge accepts no arbitrary URL, filesystem path from the model, shell command, or credential. It refuses HTTP redirects and proxies, bounds responses, and changes only the selected CLIPTextEncode text. Trusted custom nodes can still run code and access files as the ComfyUI process; use only workflows and nodes you trust. No automated retry on queue requests. A connection timeout does not prove a job was not queued. Check ComfyUI before retrying.

Not yet integration-tested against a running ComfyUI instance. The user must provide compatible workflows, installed models, and sufficient GPU memory.
