"""HTTP server for Capital Alter-Ego (Wealth Agent)."""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from alter_ego import ask_alter_ego
from optimizer_engine import parse_snapshot_text, run_optimization
from store import load_profile, reset_profile, save_profile
from tw_market_catalog import get_catalog_dict

STATIC_DIR = Path(__file__).resolve().parent / "static"


class WealthHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:  # noqa: A003
        return

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw.strip() else {}

    def _serve_static(self, rel_path: str) -> None:
        if rel_path in ("", "/"):
            rel_path = "/index.html"
        target = (STATIC_DIR / rel_path.lstrip("/")).resolve()
        if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.is_file():
            self.send_error(404, "Not Found")
            return
        ctype, _ = mimetypes.guess_type(str(target))
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", f"{ctype or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path == "/api/state":
            profile = load_profile()
            optimization = run_optimization(profile)
            self._send_json(
                200,
                {
                    "profile": profile,
                    "optimization": optimization,
                    "catalog": get_catalog_dict(),
                },
            )
            return
        self._serve_static(parsed.path)

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        try:
            body = self._read_json()
        except Exception as exc:
            self._send_json(400, {"error": f"Invalid JSON: {exc}"})
            return

        if parsed.path == "/api/profile":
            current = load_profile()
            for key in ("monthly_income_ntd", "monthly_burn_ntd", "emergency_months", "risk_stance", "accounts"):
                if key in body:
                    current[key] = body[key]
            saved = save_profile(current)
            self._send_json(200, {"profile": saved, "optimization": run_optimization(saved)})
            return

        if parsed.path == "/api/parse-snapshot":
            text = str(body.get("text", "")).strip()
            if not text:
                self._send_json(400, {"error": "請輸入帳戶或薪資快照內容"})
                return
            current = load_profile()
            updated = parse_snapshot_text(text, current)
            updated["completed_action_steps"] = []
            saved = save_profile(updated)
            self._send_json(200, {"profile": saved, "optimization": run_optimization(saved)})
            return

        if parsed.path == "/api/toggle-action":
            step = int(body.get("step", 0))
            current = load_profile()
            done = set(current.get("completed_action_steps", []))
            if step in done:
                done.remove(step)
            elif step > 0:
                done.add(step)
            current["completed_action_steps"] = sorted(done)
            saved = save_profile(current)
            self._send_json(200, {"profile": saved})
            return

        if parsed.path == "/api/ask":
            question = str(body.get("question", "")).strip()
            if not question:
                self._send_json(400, {"error": "請輸入問題"})
                return
            profile = load_profile()
            optimization = run_optimization(profile)
            result = ask_alter_ego(question, optimization)
            self._send_json(200, result)
            return

        if parsed.path == "/api/reset":
            saved = reset_profile()
            self._send_json(200, {"profile": saved, "optimization": run_optimization(saved)})
            return

        self._send_json(404, {"error": "Unknown API endpoint"})


def main() -> None:
    env_port = os.environ.get("PORT")
    default_host = "0.0.0.0" if env_port else "127.0.0.1"
    default_port = int(env_port) if env_port else 8502

    parser = argparse.ArgumentParser(description="Capital Alter-Ego Server")
    parser.add_argument("--host", default=default_host)
    parser.add_argument("--port", type=int, default=default_port)
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), WealthHandler)
    print(f"Capital Alter-Ego running at http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
