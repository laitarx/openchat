import unittest
from unittest.mock import patch
from io import BytesIO
import socket
import source_reader as reader


class Response:
    status = 200
    def __init__(self, body=b"<title>Test title</title><p>Evidence</p><script>hidden</script>", headers=None):
        self.body = BytesIO(body)
        self.headers = headers or {"Content-Type": "text/html"}
    def getheader(self, name):
        return self.headers.get(name)
    def read1(self, size):
        return self.body.read(size)


class Connection:
    def __init__(self, response):
        self.response = response
        self.closed = False
    def request(self, method, path, headers):
        self.path = path
    def getresponse(self):
        return self.response
    def close(self):
        self.closed = True


class ReaderTest(unittest.TestCase):
    def test_blocks_private_and_credential_urls(self):
        for url in ("http://example.org/", "https://user:pass@example.org/", "https://127.0.0.1/",
                    "https://[::1]/", "https://service.local/", "https://example.org:8443/", "https://example.org//foo"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                reader.target(url)
        for ip in ("127.0.0.1", "169.254.169.254", "10.0.0.1", "100.64.0.1", "0.0.0.0", "::1", "::ffff:8.8.8.8", "224.0.0.1"):
            self.assertFalse(reader.public_ip(ip))
        self.assertTrue(reader.public_ip("8.8.8.8"))
        self.assertEqual(reader.target("https://example.org/path?q=a#part"), ("example.org", "/path?q=a"))

    def test_mixed_dns_rejected(self):
        records = [(socket.AF_INET, 1, 6, "", ("8.8.8.8", 443)), (socket.AF_INET, 1, 6, "", ("127.0.0.1", 443))]
        with patch.object(reader.socket, "getaddrinfo", return_value=records):
            with self.assertRaises(ValueError):
                reader.resolve_public("example.org")

    def test_pinned_target_and_text_extraction(self):
        conn = Connection(Response())
        with patch.object(reader, "resolve_public", return_value=["8.8.8.8"]), patch.object(reader, "PinnedHTTPS", return_value=conn) as create:
            data = reader.read_source("https://example.org/page")
        create.assert_called_once_with("example.org", "8.8.8.8")
        self.assertEqual(data["title"], "Test title")
        self.assertEqual(data["text"], "Evidence")
        self.assertTrue(conn.closed)

    def test_redirect_and_oversize_rejected(self):
        response = Response()
        response.status = 302
        for res in (response, Response(headers={"Content-Type": "text/plain", "Content-Length": "1000001"})):
            conn = Connection(res)
            with patch.object(reader, "resolve_public", return_value=["8.8.8.8"]), patch.object(reader, "PinnedHTTPS", return_value=conn):
                with self.assertRaises(ValueError):
                    reader.read_source("https://example.org/")
            self.assertTrue(conn.closed)


if __name__ == "__main__":
    unittest.main()
