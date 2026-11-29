"""Optional isolated Python execution, via a preinstalled local Docker Linux engine."""
from __future__ import annotations

import os
import subprocess
import sys
import threading
import time
from uuid import uuid4

from mcp.server.fastmcp import FastMCP

mcp = FastMCP("OpenChat Python")
IMAGE = "python:3.12-slim"
MAX_CODE = 24000
MAX_OUTPUT = 32768
MAX_SECONDS = 20
LOCK = threading.BoundedSemaphore(1)
UNCLEAN: str | None = None


def docker_command() -> list[str]:
    # Never use an arbitrary remote Docker context from a tool argument or environment.
    host = "npipe:////./pipe/docker_engine" if sys.platform == "win32" else "unix:///var/run/docker.sock"
    return ["docker", "--host", host]


def docker_env() -> dict[str, str]:
    return {key: value for key, value in os.environ.items()
            if key.upper() not in {"DOCKER_HOST", "DOCKER_CONTEXT", "DOCKER_TLS_VERIFY", "DOCKER_CERT_PATH", "DOCKER_TLS"}}


def run_command(name: str) -> list[str]:
    return docker_command() + [
        "run", "--rm", "--pull=never", "--name", name,
        "--network=none", "--read-only", "--user=65534:65534",
        "--cap-drop=ALL", "--security-opt=no-new-privileges=true",
        "--memory=128m", "--memory-swap=128m", "--cpus=0.5", "--pids-limit=32",
        "--ipc=private", "--shm-size=8m", "--ulimit", "nofile=128:128",
        "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777",
        "--log-driver=none", "--stop-timeout=1", "--init", "-i",
        IMAGE, "python", "-I", "-B", "-u", "-"
    ]


def cleanup_container(name: str, env: dict[str, str]) -> bool:
    # --rm and an explicit remove may race when the attached client exits.
    # Retry only this generated container name; a daemon error is not proof of absence.
    for _ in range(4):
        try:
            result = subprocess.run(docker_command() + ["rm", "-f", name], env=env,
                                    capture_output=True, timeout=2, check=False)
            if result.returncode == 0 or b"No such container" in result.stderr:
                return True
            inspected = subprocess.run(docker_command() + ["container", "inspect", name], env=env,
                                       capture_output=True, timeout=2, check=False)
            if inspected.returncode != 0 and (b"No such container" in inspected.stderr or b"No such object" in inspected.stderr):
                return True
        except (OSError, subprocess.TimeoutExpired):
            pass
        time.sleep(0.15)
    return False


def bounded_execute(code: str, seconds: int) -> dict:
    global UNCLEAN
    name = "openchat-python-" + uuid4().hex
    env = docker_env()
    buffers = {"stdout": bytearray(), "stderr": bytearray()}
    output_lock = threading.Lock()
    overflow = threading.Event()
    proc = None
    workers = []
    reason = None
    cleanup_failed = False

    def drain(stream, key):
        try:
            while chunk := stream.read1(4096):
                with output_lock:
                    room = MAX_OUTPUT - sum(map(len, buffers.values()))
                    buffers[key].extend(chunk[:max(0, room)])
                    if len(chunk) > room:
                        overflow.set()
                        return
        except (OSError, ValueError):
            pass

    def write(stream):
        try:
            stream.write(code.encode("utf-8"))
            stream.flush()
        except (BrokenPipeError, OSError, ValueError):
            pass
        finally:
            try:
                stream.close()
            except (OSError, ValueError):
                pass

    try:
        proc = subprocess.Popen(run_command(name), env=env, stdin=subprocess.PIPE,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        for function, args in [(drain, (proc.stdout, "stdout")), (drain, (proc.stderr, "stderr")),
                               (write, (proc.stdin,))]:
            worker = threading.Thread(target=function, args=args, daemon=True)
            worker.start()
            workers.append(worker)
        deadline = time.monotonic() + seconds
        while proc.poll() is None:
            if overflow.is_set():
                reason = "output_limit"
                break
            if time.monotonic() >= deadline:
                reason = "timeout"
                break
            time.sleep(0.04)
    except FileNotFoundError as exc:
        raise RuntimeError("Docker CLI is not installed. Install and configure a local Linux container engine first.") from exc
    finally:
        if proc is not None:
            if proc.poll() is None:
                proc.kill()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                cleanup_failed = True
            # The Docker CLI may die before the container. Always remove the exact generated name.
            if not cleanup_container(name, env):
                cleanup_failed = True
                UNCLEAN = name
            for worker in workers:
                worker.join(timeout=1)
            for stream in (proc.stdout, proc.stderr):
                if stream:
                    stream.close()

    if overflow.is_set() and reason is None:
        reason = "output_limit"
    if cleanup_failed:
        reason = "cleanup_unconfirmed"
    if reason is None:
        reason = "completed" if proc.returncode == 0 else "execution_failed"
    return {"status": reason, "exit_code": proc.returncode,
            "stdout": bytes(buffers["stdout"]).decode("utf-8", errors="replace"),
            "stderr": bytes(buffers["stderr"]).decode("utf-8", errors="replace"),
            "output_limit_bytes": MAX_OUTPUT, "container_cleanup_confirmed": not cleanup_failed,
            "note": "Standard-library Python only. No host mounts or external network; Docker image must be installed by the user. Container isolation is not a guarantee against engine/kernel vulnerabilities."}


@mcp.tool()
def run_python(code: str, confirmed: bool = False, seconds: int = 10) -> dict:
    """Run user-approved Python in a bounded local Docker container. Show the exact code and ask permission before calling. No host files, network, package installs or credentials. Returns text output only."""
    global UNCLEAN
    if not confirmed:
        raise ValueError("Explicit approval of the Python code is required")
    if not code.strip() or len(code.encode("utf-8")) > MAX_CODE:
        raise ValueError("Code must contain 1–24000 UTF-8 bytes")
    if not 1 <= seconds <= MAX_SECONDS:
        raise ValueError("Choose 1–20 seconds")
    if not LOCK.acquire(blocking=False):
        raise RuntimeError("A Python container is already executing")
    try:
        if UNCLEAN:
            if not cleanup_container(UNCLEAN, docker_env()):
                raise RuntimeError("Previous container cleanup remains unconfirmed. Inspect the local Docker engine before trying again.")
            UNCLEAN = None
        return bounded_execute(code, seconds)
    finally:
        LOCK.release()


if __name__ == "__main__":
    mcp.run(transport="stdio")
