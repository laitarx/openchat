"""Optional local ComfyUI MCP bridge. Run with Python and the official mcp SDK."""
import io
import base64
import json
import math
import os
import re
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler
from urllib.parse import urlencode, quote
from collections import OrderedDict
from mcp.server.fastmcp import Image
from mcp.server.fastmcp import FastMCP
from mcp.types import EmbeddedResource, BlobResourceContents

mcp = FastMCP("OpenChat ComfyUI")
PORT = int(os.environ.get("OPENCHAT_COMFY_PORT", "8188"))
if not 1 <= PORT <= 65535:
    raise ValueError("Invalid ComfyUI port")
ROOT = Path(os.environ.get("OPENCHAT_COMFY_WORKFLOWS", "workflows")).expanduser().resolve()
BASE = f"http://127.0.0.1:{PORT}"
EXPORT_ROOT = Path(os.environ.get("OPENCHAT_COMFY_EXPORTS", "openchat-media")).expanduser().resolve()
# Keep only recently submitted job identifiers in this process. Do not fetch media from arbitrary history.
JOBS: OrderedDict[str, None] = OrderedDict()
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
VIDEO_EXTENSIONS = {".mp4", ".webm", ".gif"}
MAX_MEDIA_BYTES = 32 * 1024 * 1024


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = build_opener(ProxyHandler({}), NoRedirect())


def request(path: str, body: dict | None = None, *, allow_empty: bool = False) -> dict:
    payload = None if body is None else json.dumps(body).encode("utf-8")
    req = Request(BASE + path, data=payload, headers={"Content-Type": "application/json"})
    try:
        with OPENER.open(req, timeout=15) as response:
            data = response.read(4_000_001)
    except (HTTPError, URLError, TimeoutError) as exc:
        raise RuntimeError(f"Local ComfyUI request failed: {exc}") from exc
    if len(data) > 4_000_000:
        raise ValueError("ComfyUI response exceeds size limit")
    if allow_empty and not data.strip():
        return {}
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
def comfy_workflow_info(workflow: str) -> dict:
    """Inspect prompt node IDs and adjustable denoise values in a reviewed workflow, without exposing the full graph."""
    graph = load_workflow(workflow)
    text_nodes = []
    samplers = []
    for node_id, node in graph.items():
        inputs = node["inputs"]
        if node["class_type"] == "CLIPTextEncode" and isinstance(inputs.get("text"), str):
            text_nodes.append(node_id)
        value = inputs.get("denoise")
        if node["class_type"] == "KSampler" and type(value) in (int, float) and math.isfinite(value) and 0 <= value <= 1:
            samplers.append({"node_id": node_id, "denoise": value})
    return {"workflow": workflow, "text_nodes": text_nodes[:100], "samplers": samplers[:100]}


@mcp.tool()
def comfy_status() -> dict:
    """Read local ComfyUI queue status, without changing anything."""
    info = request("/prompt")
    return {"exec_info": info.get("exec_info", {})}


@mcp.tool()
def comfy_submit(workflow: str, text_node: str, prompt: str, confirmed: bool = False,
                 sampler_node: str | None = None, denoise: float | None = None) -> dict:
    """Queue a trusted API workflow with a new text prompt. Optionally set denoise (0–1) on one existing KSampler, only if the user approves the change. Use lower denoise for preserving the source image; results vary. Ask before each GPU job. Never submit unknown workflows."""
    if not confirmed:
        raise ValueError("Explicit user approval is required before queuing a GPU job")
    if not prompt.strip() or len(prompt) > 12000:
        raise ValueError("Prompt must contain 1–12000 characters")
    graph = load_workflow(workflow)
    node = graph.get(text_node)
    if not node or node.get("class_type") != "CLIPTextEncode" or not isinstance(node["inputs"].get("text"), str):
        raise ValueError("Select an existing CLIPTextEncode node with a text input")
    node["inputs"]["text"] = prompt
    if sampler_node is not None or denoise is not None:
        if not sampler_node or type(denoise) not in (int, float) or not math.isfinite(denoise) or not 0 <= denoise <= 1:
            raise ValueError("Choose both an existing KSampler and a finite denoise value from 0 to 1")
        sampler = graph.get(sampler_node)
        original = sampler["inputs"].get("denoise") if sampler and sampler["class_type"] == "KSampler" else None
        if type(original) not in (int, float) or not math.isfinite(original) or not 0 <= original <= 1:
            raise ValueError("Choose an existing KSampler with a numeric denoise input")
        sampler["inputs"]["denoise"] = denoise
    result = request("/prompt", {"prompt": graph})
    prompt_id = result.get("prompt_id")
    if isinstance(prompt_id, str) and re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", prompt_id):
        JOBS[prompt_id] = None
        while len(JOBS) > 128:
            JOBS.popitem(last=False)
    return {"prompt_id": prompt_id, "number": result.get("number"), "node_errors": result.get("node_errors", {})}


@mcp.tool()
def comfy_result(prompt_id: str) -> dict:
    """Read the status and output metadata for a submitted ComfyUI prompt. Does not download files."""
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", prompt_id):
        raise ValueError("Invalid prompt ID")
    if prompt_id not in JOBS:
        raise ValueError("Only jobs submitted through this running bridge can be inspected")
    record = request("/history/" + prompt_id).get(prompt_id)
    if not isinstance(record, dict):
        return {"state": "not_in_history"}
    return {"status": record.get("status"), "outputs": record.get("outputs", {})}


@mcp.tool()
def comfy_cancel_queued(prompt_id: str, confirmed: bool = False) -> dict:
    """With approval, request removal of one owned pending job. Never interrupt the GPU's active job or clear the whole queue."""
    if not confirmed:
        raise ValueError("Explicit approval is required before cancelling a queued job")
    if prompt_id not in JOBS:
        raise ValueError("Only jobs submitted through this running bridge can be cancelled")
    queue = request("/queue")
    pending = queue.get("queue_pending")
    if not isinstance(pending, list):
        raise ValueError("Unexpected local queue response")
    if not any(isinstance(item, list) and len(item) > 1 and item[1] == prompt_id for item in pending):
        return {"prompt_id": prompt_id, "state": "not_pending"}
    request("/queue", {"delete": [prompt_id]}, allow_empty=True)
    # A race with a running job is possible; this is a request, not a guarantee of cancellation.
    return {"prompt_id": prompt_id, "state": "removal_requested"}


def media_entry(prompt_id: str, node_id: str, index: int, kind: str) -> dict:
    if prompt_id not in JOBS:
        raise ValueError("Only jobs submitted through this running bridge can be previewed or exported")
    if not isinstance(node_id, str) or len(node_id) > 80 or not 0 <= index < 100:
        raise ValueError("Invalid output selection")
    if kind not in {"images", "gifs", "videos"}:
        raise ValueError("Choose images, gifs or videos")
    record = request("/history/" + prompt_id).get(prompt_id)
    if not isinstance(record, dict) or not isinstance(record.get("outputs"), dict):
        raise ValueError("Job output is not available yet")
    node = record["outputs"].get(node_id)
    entries = node.get(kind) if isinstance(node, dict) else None
    if not isinstance(entries, list) or index >= len(entries) or not isinstance(entries[index], dict):
        raise ValueError("Output does not exist")
    entry = entries[index]
    filename, subfolder = entry.get("filename"), entry.get("subfolder", "")
    # The history record, not the model, supplies the path. Only normal saved outputs are allowed.
    if entry.get("type") != "output" or not isinstance(filename, str) or not re.fullmatch(r"[\w .()-]{1,180}", filename):
        raise ValueError("Output filename or type is not supported")
    if not isinstance(subfolder, str) or len(subfolder) > 200 or any(
        not re.fullmatch(r"[\w .()-]{1,80}", segment) or segment in {".", ".."}
        for segment in subfolder.split("/") if subfolder
    ):
        raise ValueError("Output folder is not supported")
    if Path(filename).suffix.lower() not in IMAGE_EXTENSIONS | VIDEO_EXTENSIONS:
        raise ValueError("Output is not a supported image or video")
    return {"filename": filename, "subfolder": subfolder, "type": "output"}


def fetch_media(entry: dict) -> bytes:
    url = BASE + "/view?" + urlencode(entry)
    req = Request(url, headers={"Accept": "image/*, video/*"})
    try:
        with OPENER.open(req, timeout=30) as response:
            data = response.read(MAX_MEDIA_BYTES + 1)
    except (HTTPError, URLError, TimeoutError) as exc:
        raise RuntimeError("Could not retrieve the selected local ComfyUI output") from exc
    if not data or len(data) > MAX_MEDIA_BYTES:
        raise ValueError("Media is empty or exceeds 32 MiB")
    ext = Path(entry["filename"]).suffix.lower()
    if ext in IMAGE_EXTENSIONS | {".gif"}:
        from PIL import Image as PILImage
        with PILImage.open(io.BytesIO(data)) as image:
            if image.format not in {"PNG", "JPEG", "WEBP", "GIF"} or image.width * image.height > 20_000_000:
                raise ValueError("Unsupported image format or dimensions")
            expected = {".png": "PNG", ".jpg": "JPEG", ".jpeg": "JPEG", ".webp": "WEBP", ".gif": "GIF"}
            if image.format != expected[ext]:
                raise ValueError("Image extension does not match contents")
            image.verify()
    elif ext == ".mp4" and not (len(data) > 12 and data[4:8] == b"ftyp"):
        raise ValueError("Invalid MP4 container")
    elif ext == ".webm" and not data.startswith(b"\x1a\x45\xdf\xa3"):
        raise ValueError("Invalid WebM container")
    return data


@mcp.tool()
def comfy_preview(prompt_id: str, node_id: str, index: int = 0) -> Image:
    """Return a real thumbnail of an image produced by this bridge. Only call when the user requests viewing it."""
    from PIL import Image as PILImage
    entry = media_entry(prompt_id, node_id, index, "images")
    if Path(entry["filename"]).suffix.lower() not in IMAGE_EXTENSIONS:
        raise ValueError("Preview supports PNG, JPEG and WebP images")
    data = fetch_media(entry)
    with PILImage.open(io.BytesIO(data)) as image:
        image.thumbnail((1024, 1024))
        buffer = io.BytesIO()
        image.convert("RGB").save(buffer, format="JPEG", quality=85)
    return Image(data=buffer.getvalue(), format="jpeg")


@mcp.tool()
def comfy_export(prompt_id: str, node_id: str, index: int = 0, kind: str = "images",
                 confirmed: bool = False) -> dict:
    """Save a selected generated image/video to the configured local export directory, without overwriting."""
    if not confirmed:
        raise ValueError("Ask for approval before saving the generated file")
    entry = media_entry(prompt_id, node_id, index, kind)
    data = fetch_media(entry)
    EXPORT_ROOT.mkdir(parents=True, exist_ok=True)
    ext = Path(entry["filename"]).suffix.lower()
    # Construct the name ourselves, not from a model- or server-supplied path.
    name = f"{prompt_id}-{kind}-{re.sub(r'[^a-zA-Z0-9_-]', '_', node_id)}-{index}{ext}"
    path = EXPORT_ROOT / name
    if path.is_symlink() or path.resolve().parent != EXPORT_ROOT:
        raise ValueError("Export path is not supported")
    with path.open("xb") as stream:
        stream.write(data)
    return {"file": name, "path": str(path), "bytes": len(data), "created": True}


DOWNLOAD_MIMES = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".webp": "image/webp", ".gif": "image/gif",
    ".mp4": "video/mp4", ".webm": "video/webm",
}


@mcp.tool(structured_output=False)
def comfy_convert_image(prompt_id: str, node_id: str, index: int = 0, output: str = "png",
                        width: int | None = None, height: int | None = None,
                        crop: list[int] | None = None, confirmed: bool = False) -> list[EmbeddedResource]:
    """After approval, crop, proportionally resize or convert a saved still image from this bridge and attach it.

    Crop is [left, top, right, bottom] in display-oriented pixels. Width and height are maximum bounds.
    """
    if not confirmed:
        raise ValueError("Ask for approval before editing and attaching this image")
    if output not in {"png", "jpg", "webp"} or any(size is not None and not 1 <= size <= 4096 for size in (width, height)):
        raise ValueError("Choose PNG, JPG or WebP and bounds up to 4096 pixels")
    if crop is not None and len(crop) != 4:
        raise ValueError("Crop must contain left, top, right and bottom")
    entry = media_entry(prompt_id, node_id, index, "images")
    if Path(entry["filename"]).suffix.lower() not in IMAGE_EXTENSIONS:
        raise ValueError("Conversion supports saved PNG, JPEG and WebP still images")
    from PIL import Image as PILImage, ImageOps
    data = fetch_media(entry)
    buffer = io.BytesIO()
    with PILImage.open(io.BytesIO(data)) as original:
        if getattr(original, "n_frames", 1) != 1:
            raise ValueError("Choose a single-frame image")
        image = ImageOps.exif_transpose(original).convert("RGBA")
        if crop is not None:
            left, top, right, bottom = crop
            if not (0 <= left < right <= image.width and 0 <= top < bottom <= image.height):
                raise ValueError("Crop lies outside the image")
            image = image.crop((left, top, right, bottom))
        if width is not None or height is not None:
            image.thumbnail((width or image.width, height or image.height), PILImage.Resampling.LANCZOS)
        # Drop source metadata when attaching the derivative.
        image.info.clear()
        if output == "jpg":
            background = PILImage.new("RGB", image.size, "white")
            background.paste(image, mask=image.getchannel("A"))
            background.save(buffer, format="JPEG", quality=90)
        elif output == "webp":
            image.save(buffer, format="WEBP", quality=90)
        else:
            image.save(buffer, format="PNG")
    if buffer.tell() > 10 * 1024 * 1024:
        raise ValueError("Converted image exceeds 10 MiB; choose smaller bounds")
    name = f"converted-{prompt_id[:32]}-{index}.{output}"
    return [EmbeddedResource(type="resource", resource=BlobResourceContents(
        uri="openchat-download://media/" + quote(name, safe=""),
        mimeType=DOWNLOAD_MIMES["." + output],
        blob=base64.b64encode(buffer.getvalue()).decode("ascii"),
    ))]


@mcp.tool(structured_output=False)
def comfy_download(prompt_id: str, node_id: str, index: int = 0, kind: str = "images",
                   confirmed: bool = False) -> list[EmbeddedResource]:
    """After user approval, attach one generated image/video (up to 10 MiB) for private conversation-file preview and download. No local file is overwritten. The OpenChat server keeps a temporary copy for seven days; ask for explicit approval first."""
    if not confirmed:
        raise ValueError("Ask for approval before attaching the generated file to the conversation")
    entry = media_entry(prompt_id, node_id, index, kind)
    data = fetch_media(entry)
    if len(data) > 10 * 1024 * 1024:
        raise ValueError("Conversation downloads are limited to 10 MiB; use comfy_export for larger media")
    ext = Path(entry["filename"]).suffix.lower()
    safe_node = re.sub(r"[^a-zA-Z0-9_-]", "_", node_id)[:20]
    name = f"generated-{prompt_id[:32]}-{safe_node}-{kind}-{index}{'.jpg' if ext == '.jpeg' else ext}"
    return [EmbeddedResource(type="resource", resource=BlobResourceContents(
        uri="openchat-download://media/" + quote(name, safe=""),
        mimeType=DOWNLOAD_MIMES[ext],
        blob=base64.b64encode(data).decode("ascii"),
    ))]


if __name__ == "__main__":
    mcp.run(transport="stdio")
