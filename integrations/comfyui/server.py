"""Optional local ComfyUI MCP bridge. Run with Python and the official mcp SDK."""
import json
import os
import re
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("OpenChat ComfyUI")
PORT = int(os.environ.get("OPENCHAT_COMFY_PORT", "8188"))
if not 1 <= PORT <= 65535:
    raise ValueError("Invalid ComfyUI port")
ROOT = Path(os.environ.get("OPENCHAT_COMFY_WORKFLOWS", "workflows")).expanduser().resolve()
BASE = f"http://127.0.0.1:{PORT}"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = build_opener(ProxyHandler({}), NoRedirect())


def request(path: str, body: dict | None = None) -> dict:
    payload = None if body is None else json.dumps(body).encode("utf-8")
    req = Request(BASE + path, data=payload, headers={"Content-Type": "application/json"})
    try:
        with OPENER.open(req, timeout=15) as response:
            data = response.read(4_000_001)
    except (HTTPError, URLError, TimeoutError) as exc:
        raise RuntimeError(f"Local ComfyUI request failed: {exc}") from exc
    if len(data) > 4_000_000:
        raise ValueError("ComfyUI response exceeds size limit")
    result = json.loads(data)
    if not isinstance(result, dict):
        raise ValueError("Unexpected ComfyUI response")
    return result


def load_workflow(name: str) -> dict:
    if not re.fullmatch(r"[a-zA-Z0-9_-]+\.json", name):
        raise ValueError("Choose an approved workflow filename")
    path = (ROOT / name).resolve()
    if path.parent != ROOT or not path.is_file() or path.stat().st_size > 2_000_000:
        raise ValueError("Workflow is unavailable or exceeds size limit")
    graph = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(graph, dict) or not graph or not all(
        isinstance(node, dict) and isinstance(node.get("class_type"), str)
        and isinstance(node.get("inputs"), dict) for node in graph.values()
    ):
        raise ValueError("Export the workflow using ComfyUI API format")
    return graph


@mcp.tool()
def comfy_workflows() -> list[str]:
    """List user-approved local ComfyUI API workflow names. Does not read arbitrary files."""
    if not ROOT.is_dir():
        return []
    return sorted(p.name for p in ROOT.glob("*.json")
                  if re.fullmatch(r"[a-zA-Z0-9_-]+\.json", p.name)
                  and p.resolve().parent == ROOT and p.is_file())


@mcp.tool()
def comfy_status() -> dict:
    """Read local ComfyUI queue status, without changing anything."""
    info = request("/prompt")
    return {"exec_info": info.get("exec_info", {})}


@mcp.tool()
def comfy_submit(workflow: str, text_node: str, prompt: str, confirmed: bool = False) -> dict:
    """Queue a trusted API workflow with a new text prompt. Ask the user before each GPU job; confirmed must reflect explicit user approval. Never submit unknown workflows."""
    if not confirmed:
        raise ValueError("Explicit user approval is required before queuing a GPU job")
    if not prompt.strip() or len(prompt) > 12000:
        raise ValueError("Prompt must contain 1–12000 characters")
    graph = load_workflow(workflow)
    node = graph.get(text_node)
    if not node or node.get("class_type") != "CLIPTextEncode" or not isinstance(node["inputs"].get("text"), str):
        raise ValueError("Select an existing CLIPTextEncode node with a text input")
    node["inputs"]["text"] = prompt
    result = request("/prompt", {"prompt": graph})
    return {"prompt_id": result.get("prompt_id"), "number": result.get("number"), "node_errors": result.get("node_errors", {})}


@mcp.tool()
def comfy_result(prompt_id: str) -> dict:
    """Read the status and output metadata for a submitted ComfyUI prompt. Does not download files."""
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", prompt_id):
        raise ValueError("Invalid prompt ID")
    record = request("/history/" + prompt_id).get(prompt_id)
    if not isinstance(record, dict):
        return {"state": "not_in_history"}
    return {"status": record.get("status"), "outputs": record.get("outputs", {})}


if __name__ == "__main__":
    mcp.run(transport="stdio")
