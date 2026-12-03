"""Zero-dependency HTTP server for HuaNan BizGuard SME Copilot (Project B).

Serves static web assets and deterministic + AI-assisted REST APIs.
Run: python server.py [--port 8743]
"""

from __future__ import annotations

import argparse
import copy
import datetime as dt
import json
import mimetypes
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from core.bedrock_client import extract_export_delay_with_ai, extract_payee_change_with_ai
from core.config import load_bedrock_config
from core.deterministic_engine import evaluate_payee_gate, recalculate_30day_cashflow, sha256_canonical
from core.mock_data import (
    CASHFLOW_SCENARIOS,
    COMPANY_PROFILE,
    EXPORT_ORDERS,
    PAYEE_CASES,
    WEEKLY_OUTFLOWS,
)

STATIC_DIR = BASE_DIR / "static"


def _find_payee_case(case_id: str) -> dict[str, Any] | None:
    for item in PAYEE_CASES:
        if item["id"] == case_id:
            return item
    return None


def _build_bootstrap_payload() -> dict[str, Any]:
    cfg = load_bedrock_config()
    evaluated_cases = []
    for case in PAYEE_CASES:
        ai_res = extract_payee_change_with_ai(
            raw_email=case["incoming_email"]["raw_body"],
            sender_email=case["incoming_email"]["sender_email"],
            old_account=case["old_master"]["account"],
            use_cloud=False,  # Instant deterministic bootstrap; live cloud AI available on action
        )
        gate_res = evaluate_payee_gate(case, ai_res, verification={})
        evaluated_cases.append(
            {
                "case": case,
                "ai_extraction": ai_res,
                "gate": gate_res,
            }
        )

    focus_order = EXPORT_ORDERS[0]
    focus_ai = extract_export_delay_with_ai(
        raw_email=focus_order["email_snippet"],
        default_total=focus_order["total_order_amt"],
        default_paid=focus_order["already_paid_amt"],
        default_orig_week=focus_order["orig_week"],
        use_cloud=False,
    )
    default_scenario = CASHFLOW_SCENARIOS["DELAY_ACTUAL"]
    cashflow_eval = recalculate_30day_cashflow(
        company_profile=COMPANY_PROFILE,
        weekly_outflows=WEEKLY_OUTFLOWS,
        orders=EXPORT_ORDERS,
        fx_rate=default_scenario["fx_rate"],
        apply_delays=default_scenario["apply_delays"],
        extra_delay_weeks=default_scenario["extra_delay_weeks"],
        ai_extraction_meta=focus_ai,
    )

    return {
        "company_profile": COMPANY_PROFILE,
        "bedrock_status": {
            "auth_mode": cfg.auth_mode,
            "cloud_configured": cfg.is_cloud_configured,
            "model_id": cfg.model_id,
            "region": cfg.region,
            "rate_limit": "< 1 RPS (1.25s min spacing)",
        },
        "payee_cases": evaluated_cases,
        "cashflow_scenarios": list(CASHFLOW_SCENARIOS.values()),
        "weekly_outflows": WEEKLY_OUTFLOWS,
        "export_orders": EXPORT_ORDERS,
        "default_cashflow_eval": cashflow_eval,
        "focus_order_ai": focus_ai,
    }


class CopilotHandler(BaseHTTPRequestHandler):
    server_version = "HuaNanBizGuard/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        # Clean concise stdout logging
        sys.stdout.write(f"[{self.log_date_time_string()}] {format % args}\n")

    def _send_json(self, status: int, data: dict[str, Any]) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            cfg = load_bedrock_config()
            self._send_json(
                HTTPStatus.OK,
                {
                    "status": "ok",
                    "app": "HuaNan BizGuard SME Copilot (Project B)",
                    "auth_mode": cfg.auth_mode,
                    "cloud_configured": cfg.is_cloud_configured,
                    "model_id": cfg.model_id,
                    "region": cfg.region,
                },
            )
            return

        if path == "/api/bootstrap":
            self._send_json(HTTPStatus.OK, _build_bootstrap_payload())
            return

        # Serve static assets
        rel = "index.html" if path in ("/", "") else path.lstrip("/")
        target = (STATIC_DIR / rel).resolve()
        if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return

        mime, _ = mimetypes.guess_type(str(target))
        content = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", f"{mime or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        try:
            body = self._read_json_body()
        except json.JSONDecodeError as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": f"Invalid JSON: {exc}"})
            return

        if path == "/api/payee/evaluate":
            self._handle_payee_evaluate(body)
            return

        if path == "/api/payee/verify":
            self._handle_payee_verify(body)
            return

        if path == "/api/cashflow/extract":
            self._handle_cashflow_extract(body)
            return

        if path == "/api/cashflow/recalculate":
            self._handle_cashflow_recalculate(body)
            return

        if path == "/api/bank/handoff":
            self._handle_bank_handoff(body)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": f"Unknown endpoint: {path}"})

    def _handle_payee_evaluate(self, body: dict[str, Any]) -> None:
        case_id = body.get("case_id", "")
        preset = _find_payee_case(case_id) if case_id else None

        if preset:
            case_data = copy.deepcopy(preset)
            # Allow overriding email text or sender for custom live test
            if "sender_email" in body and body["sender_email"] is not None:
                case_data["incoming_email"]["sender_email"] = str(body["sender_email"])
            if "raw_body" in body and body["raw_body"] is not None:
                case_data["incoming_email"]["raw_body"] = str(body["raw_body"])
        else:
            old_master = body.get("old_master") or {
                "bank": "008 華南商業銀行（模擬）",
                "account": str(body.get("old_account", "008-118800223344")),
                "trusted_contact": str(body.get("old_contact", "王老闆娘")),
                "trusted_phone": str(body.get("old_phone", "02-5555-0188")),
                "trusted_email": str(body.get("old_email", "ar@yungsheng-food.example")),
            }
            case_data = {
                "id": str(body.get("custom_id", "S1-CUSTOM")),
                "preset_tag": "自訂測試來信",
                "title": str(body.get("title", "自訂供應商請款／換帳測試")),
                "risk_category": "custom",
                "supplier_name": str(body.get("supplier_name", "自訂測試供應商（模擬）")),
                "past_payment_count": int(body.get("past_payment_count", 10)),
                "avg_historical_amount_twd": int(body.get("avg_historical_amount_twd", 0)),
                "payment_amount_twd": int(body.get("payment_amount_twd", 350000)),
                "invoice_no": str(body.get("invoice_no", "INV-CUSTOM-01")),
                "due_date": str(body.get("due_date", "2026-12-05")),
                "acceptance_required": bool(body.get("acceptance_required", False)),
                "acceptance_signed": bool(body.get("acceptance_signed", True)),
                "old_master": old_master,
                "incoming_email": {
                    "sender_email": str(body.get("sender_email", "unknown@sender-sim.example")),
                    "subject": str(body.get("subject", "自訂來信測試")),
                    "raw_body": str(body.get("raw_body", "")),
                },
            }

        use_cloud = bool(body.get("use_cloud_ai", True))
        ai_res = extract_payee_change_with_ai(
            raw_email=case_data["incoming_email"]["raw_body"],
            sender_email=case_data["incoming_email"]["sender_email"],
            old_account=case_data["old_master"]["account"],
            use_cloud=use_cloud,
        )
        gate_res = evaluate_payee_gate(case_data, ai_res, verification=body.get("verification") or {})
        self._send_json(
            HTTPStatus.OK,
            {
                "case": case_data,
                "ai_extraction": ai_res,
                "gate": gate_res,
            },
        )

    def _handle_payee_verify(self, body: dict[str, Any]) -> None:
        case_data = body.get("case")
        ai_res = body.get("ai_extraction")
        if not case_data or not ai_res:
            case_id = body.get("case_id", "")
            preset = _find_payee_case(case_id)
            if not preset:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing case or ai_extraction"})
                return
            case_data = preset
            ai_res = extract_payee_change_with_ai(
                raw_email=preset["incoming_email"]["raw_body"],
                sender_email=preset["incoming_email"]["sender_email"],
                old_account=preset["old_master"]["account"],
                use_cloud=False,
            )
        gate_res = evaluate_payee_gate(case_data, ai_res, verification=body.get("verification") or {})
        self._send_json(HTTPStatus.OK, {"gate": gate_res})

    def _handle_cashflow_extract(self, body: dict[str, Any]) -> None:
        raw_body = str(body.get("raw_body", ""))
        default_total = float(body.get("total_order_amt", 120000))
        default_paid = float(body.get("already_paid_amt", 40000))
        default_orig_week = int(body.get("orig_week", 2))
        use_cloud = bool(body.get("use_cloud_ai", True))

        ai_res = extract_export_delay_with_ai(
            raw_email=raw_body,
            default_total=default_total,
            default_paid=default_paid,
            default_orig_week=default_orig_week,
            use_cloud=use_cloud,
        )
        self._send_json(HTTPStatus.OK, {"ai_extraction": ai_res})

    def _handle_cashflow_recalculate(self, body: dict[str, Any]) -> None:
        scenario_id = body.get("scenario_id", "DELAY_ACTUAL")
        sc = CASHFLOW_SCENARIOS.get(scenario_id, CASHFLOW_SCENARIOS["DELAY_ACTUAL"])
        fx_rate = float(body.get("fx_rate", sc["fx_rate"]))
        apply_delays = bool(body.get("apply_delays", sc["apply_delays"]))
        extra_delay_weeks = int(body.get("extra_delay_weeks", sc["extra_delay_weeks"]))

        orders = copy.deepcopy(EXPORT_ORDERS)
        focus_override = body.get("focus_order_override")
        if isinstance(focus_override, dict):
            if "total_order_amt" in focus_override:
                orders[0]["total_order_amt"] = float(focus_override["total_order_amt"])
            if "already_paid_amt" in focus_override:
                orders[0]["already_paid_amt"] = float(focus_override["already_paid_amt"])
            if "new_week" in focus_override:
                orders[0]["new_week"] = max(1, min(4, int(focus_override["new_week"])))
            if "orig_week" in focus_override:
                orders[0]["orig_week"] = max(1, min(4, int(focus_override["orig_week"])))
            if "currency" in focus_override:
                orders[0]["currency"] = str(focus_override["currency"])

        starting_cash = float(body.get("starting_cash_twd", COMPANY_PROFILE["starting_cash_twd"]))
        profile = {**COMPANY_PROFILE, "starting_cash_twd": starting_cash}

        res = recalculate_30day_cashflow(
            company_profile=profile,
            weekly_outflows=WEEKLY_OUTFLOWS,
            orders=orders,
            fx_rate=fx_rate,
            apply_delays=apply_delays,
            extra_delay_weeks=extra_delay_weeks,
            ai_extraction_meta=body.get("ai_extraction_meta"),
        )
        self._send_json(HTTPStatus.OK, {"cashflow": res})

    def _handle_bank_handoff(self, body: dict[str, Any]) -> None:
        minimal_pkg = body.get("minimal_disclosure_package") or {}
        selected_options = body.get("selected_options") or ["HN_WORKING_CAPITAL_BRIDGE"]
        cfo_name = str(body.get("cfo_name", "陳總經理 / 企業負責人（模擬）"))
        now_iso = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds")

        ticket = {
            "handoff_ticket_id": f"HN-RM-{now_iso.replace(':', '').replace('-', '')[:15]}",
            "status": "QUEUED_FOR_HUMAN_RM_REVIEW",
            "selected_huanan_services": selected_options,
            "authorized_by": cfo_name,
            "minimal_disclosure_package": minimal_pkg,
            "auto_loan_disbursed": False,
            "auto_fx_trade_executed": False,
            "submitted_at": now_iso,
        }
        ticket["receipt_sha256"] = sha256_canonical(ticket)
        self._send_json(HTTPStatus.OK, {"handoff_receipt": ticket})


def main() -> None:
    parser = argparse.ArgumentParser(description="HuaNan BizGuard SME Copilot Server")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8743, help="Bind port (default 8743)")
    args = parser.parse_args()

    cfg = load_bedrock_config()
    server = ThreadingHTTPServer((args.host, args.port), CopilotHandler)
    print(f"HuaNan BizGuard SME Copilot running at http://{args.host}:{args.port}")
    print(f"AI Mode: {cfg.auth_mode} (model={cfg.model_id}, region={cfg.region}, rate_limit=<1 RPS)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()


if __name__ == "__main__":
    main()
