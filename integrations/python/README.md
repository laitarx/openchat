# OpenChat Python (experimental, opt-in)

Runs user-approved Python using a local Docker Linux container engine. It does not execute the supplied code on the host, mount host directories, pass secrets into the container, connect to the internet, install packages or expose Docker to the container. The fixed image is python:3.12-slim, which must be pulled manually by the user from a trusted source. Use only a maintained Docker engine with normal isolation protections. Containers are not a complete security boundary; use a dedicated VM if handling hostile code. Never run this bridge on a shared or privileged production host.

1. Install Docker Desktop (Linux containers) or a local Docker engine and verify it is working. The bridge uses the local default socket; remote Docker contexts and rootless custom sockets are not supported in this preview.
2. Explicitly run `docker pull python:3.12-slim`. The bridge itself never downloads an image.
3. Install its requirements in a virtual environment, or use `python script/setup-openchat-integrations.py --only python --install` from the repo. Review the generated disabled configuration entry and merge only that entry into your OpenCode configuration. Keep tool permissions on and enable only when needed.
4. Ask the assistant to show the code and request approval before running it. The confirmed argument is advisory; the actual OpenCode permission prompt must remain enabled.
5. Read stdout/stderr and status. Code runs for at most 20 seconds of execution monitoring plus startup/cleanup overhead, with 128 MiB memory, limited CPU/PIDs, read-only root, small temporary filesystem, and a combined 32 KiB output limit. The container is removed after each call. If cleanup is unconfirmed, inspect Docker before running again. Do not assume a timeout proves that an operation never started.

No file inputs/outputs, persistence, pip packages, chart image rendering, or full notebook interface are included. Standard-library calculations and small text-only datasets work without a model subscription. Tests cover argument validation and actual Docker execution/timeout/limits when OPENCHAT_TEST_DOCKER=1. No live user-device verification yet.
