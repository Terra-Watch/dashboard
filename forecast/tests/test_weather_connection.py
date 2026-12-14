"""weather.get() reuses one TCP connection, and after the server drops it mid-request the retry opens a new one and succeeds."""
import json, os, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "live"))
import weather  # noqa: E402
import retry as retry_mod  # noqa: E402


def run(n, drop_request=None):
    """n get() calls against a local keep-alive server; request number `drop_request` (1-based) is closed unanswered. Returns (results, client ports, sleeps)."""
    ports, sleeps = [], []

    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        def do_GET(self):
            ports.append(self.client_address[1])
            if len(ports) == drop_request: self.close_connection = True; return
            body = json.dumps({"ok": 1}).encode()
            self.send_response(200); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
        def log_message(self, *a): pass

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_port}/"
    try:
        with patch.dict(weather.URLS, {"archive": url}), patch.object(weather, "_client", None, create=True), patch.object(retry_mod.time, "sleep", sleeps.append):
            out = [weather.get(weather.URLS["archive"], {"a": 1}, deadline_s=60) for _ in range(n)]
            if weather._client: weather._client.close()
    finally:
        srv.shutdown(); srv.server_close()
    return out, ports, sleeps


def test_several_calls_use_one_connection():
    out, ports, sleeps = run(4)
    assert out == [{"ok": 1}] * 4 and len(set(ports)) == 1 and not sleeps


def test_a_dropped_connection_is_replaced_by_the_retry():
    out, ports, sleeps = run(3, drop_request=2)
    assert out == [{"ok": 1}] * 3 and len(sleeps) == 1   # one failed attempt, one retry
    assert len(set(ports)) == 2                          # the old connection was discarded, the new one is reused for the third call
