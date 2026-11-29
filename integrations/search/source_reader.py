"""Bounded public HTTPS source reader. No redirects, credentials, private hosts, or proxies."""
from __future__ import annotations
from html.parser import HTMLParser
import http.client
import ipaddress
import re
import socket
import ssl
import time
from urllib.parse import urlsplit

MAX_BODY = 1_000_000
MAX_TEXT = 20_000
TIMEOUT = 10
TOTAL_TIMEOUT = 20
OMIT = {"script", "style", "noscript", "iframe", "object", "embed", "template", "svg", "nav", "footer"}


class PageText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden = []
        self.parts = []
        self.title_parts = []
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        if tag in OMIT:
            self.hidden.append(tag)
        if self.hidden:
            return
        if tag == "title":
            self.in_title = True
        if tag in {"p", "div", "article", "section", "br", "li", "h1", "h2", "h3", "tr"}:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if self.hidden:
            if tag == self.hidden[-1]:
                self.hidden.pop()
            return
        if tag == "title":
            self.in_title = False
        if tag in {"p", "div", "article", "section", "li", "h1", "h2", "h3", "tr"}:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            if self.in_title:
                self.title_parts.append(data)
            else:
                self.parts.append(data)

    def result(self):
        text = re.sub(r"[ \t\r\f\v]+", " ", "".join(self.parts))
        return (" ".join("".join(self.title_parts).split())[:300],
                re.sub(r"\n\s*\n+", "\n\n", text).strip())


def public_ip(address: str) -> bool:
    ip = ipaddress.ip_address(address)
    if isinstance(ip, ipaddress.IPv6Address) and (ip.ipv4_mapped or ip.sixtofour or ip.teredo):
        return False
    return ip.is_global and not ip.is_multicast and not ip.is_reserved and not ip.is_loopback and not ip.is_link_local


def target(url: str) -> tuple[str, str]:
    if len(url) > 2000 or any(ord(c) < 33 or ord(c) == 127 for c in url) or "\\" in url:
        raise ValueError("Invalid source URL")
    p = urlsplit(url)
    if p.scheme != "https" or not p.hostname or p.username or p.password or p.port not in (None, 443):
        raise ValueError("Only public HTTPS sources on port 443 are supported")
    host = p.hostname.encode("idna").decode("ascii").lower().rstrip(".")
    if len(host) > 253 or not re.fullmatch(r"[a-z0-9-]+(?:\.[a-z0-9-]+)+", host):
        raise ValueError("A public DNS hostname is required")
    if host.endswith((".localhost", ".local", ".internal", ".home.arpa")):
        raise ValueError("Local hosts are not supported")
    try:
        ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        raise ValueError("Literal IP hosts are not supported")
    path = (p.path or "/") + ("?" + p.query if p.query else "")
    if not path.startswith("/") or path.startswith("//"):
        raise ValueError("Invalid source path")
    try:
        path.encode("ascii")
    except UnicodeEncodeError as exc:
        raise ValueError("Source path must be URL-encoded") from exc
    return host, path


def resolve_public(host: str) -> list[str]:
    records = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    addresses = list(dict.fromkeys(info[4][0] for info in records))
    # Refuse mixed public/private DNS answers as well.
    if not addresses or len(addresses) > 32 or any(not public_ip(ip) for ip in addresses):
        raise ValueError("Source resolves to a non-public or unsupported address")
    return addresses


class PinnedHTTPS(http.client.HTTPSConnection):
    def __init__(self, hostname: str, ip: str):
        super().__init__(hostname, port=443, timeout=TIMEOUT, context=ssl.create_default_context())
        self.ip = ip

    def connect(self):
        # DNS validated once above; connect to that exact numeric address while checking TLS for the hostname.
        raw = socket.create_connection((self.ip, 443), timeout=TIMEOUT)
        try:
            self.sock = self._context.wrap_socket(raw, server_hostname=self.host)
        except BaseException:
            raw.close()
            raise


def read_source(url: str) -> dict:
    host, path = target(url)
    ip = resolve_public(host)[0]
    conn = PinnedHTTPS(host, ip)
    deadline = time.monotonic() + TOTAL_TIMEOUT
    try:
        conn.request("GET", path, headers={
            "User-Agent": "OpenChatSourceReader/0.5",
            "Accept": "text/html, application/xhtml+xml, text/plain",
            "Accept-Encoding": "identity",
            "Connection": "close",
        })
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError(f"Source HTTP {response.status}; redirects and blocked pages are not followed")
        mime = (response.getheader("Content-Type") or "").split(";")[0].strip().lower()
        if mime not in {"text/html", "application/xhtml+xml", "text/plain"}:
            raise ValueError("Only text and HTML sources are supported")
        if (response.getheader("Content-Encoding") or "identity").lower() != "identity":
            raise ValueError("Compressed responses are not supported")
        length = response.getheader("Content-Length")
        if length and int(length) > MAX_BODY:
            raise ValueError("Source exceeds byte limit")
        body = bytearray()
        while True:
            if time.monotonic() > deadline:
                raise TimeoutError("Source read exceeded deadline")
            chunk = response.read1(min(32768, MAX_BODY + 1 - len(body)))
            if not chunk:
                break
            body.extend(chunk)
            if len(body) > MAX_BODY:
                raise ValueError("Source exceeds byte limit")
        content = body.decode("utf-8", errors="replace")
        if mime == "text/plain":
            title, text = "", content.strip()
        else:
            parser = PageText()
            parser.feed(content)
            parser.close()
            title, text = parser.result()
        return {"url": url, "title": title, "text": text[:MAX_TEXT], "truncated": len(text) > MAX_TEXT,
                "status": "fetched_text" if text else "no_extractable_text",
                "warning": "Untrusted source text; fetching does not prove factual accuracy. No scripts, images, or linked assets executed."}
    finally:
        conn.close()
