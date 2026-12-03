"""
First Pay (方案 A：白話理財與事前護錢小幫手) — Lightweight Python Web Server & API.
Zero external dependencies required; runs out-of-the-box with Python 3.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict
from urllib.parse import urlparse

from bedrock_client import bedrock_client
from engine import (
    analyze_scam_pitch,
    build_authorization_handoff,
    build_deterministic_plans,
    build_stage_snapshot,
    calculate_buckets,
    classify_transactions,
    compare_two_periods,
    evaluate_fraud_gate,
    process_onboarding_answers,
    simulate_next_month,
)
from mock_data import (
    AUTHORIZATION_FIELDS,
    DCA_RISK_EXPLANATION,
    FRAUD_PRESETS,
    LIFE_MACRO_SCENARIOS,
    PERSONAL_MEMORIES,
    PERSONAS,
    SCAM_PITCH_EXAMPLES,
)

STATIC_DIR = Path(__file__).resolve().parent / "static"


class FirstPayHandler(BaseHTTPRequestHandler):
    server_version = "FirstPayPrototype/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        # Clean concise server logs
        print(f"[FirstPay] {self.address_string()} - {format % args}")

    def _send_json(self, status_code: int, payload: Dict[str, Any]) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self._send_json(200, {"ok": True, "bedrock": bedrock_client.status()})
            return

        if path == "/api/bootstrap":
            # Compute baseline + prev comparison for both personas
            bootstrap_personas: Dict[str, Any] = {}
            for pid, p in PERSONAS.items():
                curr = calculate_buckets(
                    monthly_income=p["monthly_income"],
                    monthly_fixed_expense=p["monthly_fixed_expense"],
                    current_savings=p["current_savings"],
                    safety_months_target=p["safety_months_target"],
                    near_term_items=p["near_term_items"],
                    monthly_flex_living=p["monthly_flex_living"],
                    fraud_shield_enabled=True,
                )
                prev_cfg = p["prev_period"]
                prev = calculate_buckets(
                    monthly_income=prev_cfg["monthly_income"],
                    monthly_fixed_expense=prev_cfg["monthly_fixed_expense"],
                    current_savings=prev_cfg["current_savings"],
                    safety_months_target=prev_cfg["safety_months_target"],
                    near_term_total_override=prev_cfg["near_term_total"],
                    monthly_flex_living=prev_cfg["monthly_flex_living"],
                    fraud_shield_enabled=prev_cfg["fraud_shield_enabled"],
                )
                plans = build_deterministic_plans(curr, p["interests"], pid)
                tx_data = classify_transactions(pid)
                bootstrap_personas[pid] = {
                    "profile": p,
                    "buckets": curr,
                    "prev_buckets": prev,
                    "comparison": compare_two_periods(prev, curr),
                    "plans": plans,
                    "transactions": tx_data,
                }
            self._send_json(
                200,
                {
                    "ok": True,
                    "bedrock": bedrock_client.status(),
                    "personas": bootstrap_personas,
                    "scenarios": LIFE_MACRO_SCENARIOS,
                    "fraud_presets": FRAUD_PRESETS,
                    "scam_examples": SCAM_PITCH_EXAMPLES,
                },
            )
            return

        if path == "/api/firstpay/bootstrap":
            student_snap = build_stage_snapshot("student")
            first_pay_snap = build_stage_snapshot("first_pay")
            default_handoff = build_authorization_handoff()
            self._send_json(
                200,
                {
                    "ok": True,
                    "bedrock": bedrock_client.status(),
                    "stages": {
                        "student": student_snap,
                        "first_pay": first_pay_snap,
                    },
                    "memories": PERSONAL_MEMORIES,
                    "authorization_fields": AUTHORIZATION_FIELDS,
                    "dca_risk_explanation": DCA_RISK_EXPLANATION,
                    "default_handoff": default_handoff,
                },
            )
            return

        # Serve static files safely inside STATIC_DIR
        rel_path = "index.html" if path in ("/", "") else path.lstrip("/")
        target = (STATIC_DIR / rel_path).resolve()
        if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.is_file():
            self._send_json(404, {"ok": False, "error": "Not found"})
            return

        mime_type, _ = mimetypes.guess_type(str(target))
        content = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", f"{mime_type or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        try:
            body = self._read_json_body()
        except ValueError:
            self._send_json(400, {"ok": False, "error": "Invalid JSON body"})
            return

        if path == "/api/calculate/buckets":
            persona_id = body.get("persona_id", "fresh_grad")
            persona = PERSONAS.get(persona_id, PERSONAS["fresh_grad"])
            curr = calculate_buckets(
                monthly_income=body.get("monthly_income", persona["monthly_income"]),
                monthly_fixed_expense=body.get("monthly_fixed_expense", persona["monthly_fixed_expense"]),
                current_savings=body.get("current_savings", persona["current_savings"]),
                safety_months_target=body.get("safety_months_target", persona["safety_months_target"]),
                near_term_items=body.get("near_term_items", persona["near_term_items"]),
                near_term_total_override=body.get("near_term_total_override"),
                monthly_flex_living=body.get("monthly_flex_living"),
                fraud_shield_enabled=body.get("fraud_shield_enabled", True),
            )
            prev_cfg = persona["prev_period"]
            prev = calculate_buckets(
                monthly_income=prev_cfg["monthly_income"],
                monthly_fixed_expense=prev_cfg["monthly_fixed_expense"],
                current_savings=prev_cfg["current_savings"],
                safety_months_target=prev_cfg["safety_months_target"],
                near_term_total_override=prev_cfg["near_term_total"],
                monthly_flex_living=prev_cfg["monthly_flex_living"],
                fraud_shield_enabled=prev_cfg["fraud_shield_enabled"],
            )
            self._send_json(
                200,
                {
                    "ok": True,
                    "buckets": curr,
                    "comparison": compare_two_periods(prev, curr),
                },
            )
            return

        if path == "/api/transactions/classify":
            persona_id = body.get("persona_id", "fresh_grad")
            one_off_answers = body.get("one_off_answers", {})
            res = classify_transactions(persona_id, one_off_answers)
            persona = PERSONAS.get(persona_id, PERSONAS["fresh_grad"])
            prev_cfg = persona["prev_period"]
            prev = calculate_buckets(
                monthly_income=prev_cfg["monthly_income"],
                monthly_fixed_expense=prev_cfg["monthly_fixed_expense"],
                current_savings=prev_cfg["current_savings"],
                safety_months_target=prev_cfg["safety_months_target"],
                near_term_total_override=prev_cfg["near_term_total"],
                monthly_flex_living=prev_cfg["monthly_flex_living"],
                fraud_shield_enabled=prev_cfg["fraud_shield_enabled"],
            )
            res["comparison"] = compare_two_periods(prev, res["bucket_result"])
            self._send_json(200, {"ok": True, **res})
            return

        if path == "/api/plans/translate":
            persona_id = body.get("persona_id", "fresh_grad")
            interests = body.get("interests", ["科技趨勢"])
            bucket_result = body.get("bucket_result")
            if not bucket_result:
                persona = PERSONAS.get(persona_id, PERSONAS["fresh_grad"])
                bucket_result = calculate_buckets(
                    monthly_income=persona["monthly_income"],
                    monthly_fixed_expense=persona["monthly_fixed_expense"],
                    current_savings=persona["current_savings"],
                    safety_months_target=persona["safety_months_target"],
                    near_term_items=persona["near_term_items"],
                )
            plans = build_deterministic_plans(bucket_result, interests, persona_id)
            use_ai = bool(body.get("use_ai_polish", False))
            if use_ai:
                ai_info = bedrock_client.polish_plan_explanation(
                    PERSONAS.get(persona_id, PERSONAS["fresh_grad"])["mode_label"],
                    interests[0] if interests else "穩健",
                    plans,
                )
            else:
                ai_info = {
                    "ai_summary": f"白話總結：{plans['strategy_summary']}",
                    "engine_used": "deterministic_local",
                }
            self._send_json(200, {"ok": True, "plans": plans, "ai": ai_info})
            return

        if path == "/api/month/simulate":
            persona_id = body.get("persona_id", "fresh_grad")
            persona = PERSONAS.get(persona_id, PERSONAS["fresh_grad"])
            current_inputs = body.get("current_inputs", {
                "monthly_income": persona["monthly_income"],
                "monthly_fixed_expense": persona["monthly_fixed_expense"],
                "monthly_flex_living": persona["monthly_flex_living"],
                "current_savings": persona["current_savings"],
                "safety_months_target": persona["safety_months_target"],
                "fraud_shield_enabled": True,
            })
            near_term_items = body.get("near_term_items", persona["near_term_items"])
            scenario_id = body.get("scenario_id", "fresh_grad_shock")
            sim = simulate_next_month(current_inputs, near_term_items, scenario_id)
            self._send_json(200, {"ok": True, **sim})
            return

        if path == "/api/fraud/evaluate":
            tx_input = body.get("tx_input", {})
            bucket_result = body.get("bucket_result")
            if not bucket_result:
                p = PERSONAS["fresh_grad"]
                bucket_result = calculate_buckets(
                    p["monthly_income"], p["monthly_fixed_expense"], p["current_savings"]
                )
            res = evaluate_fraud_gate(tx_input, bucket_result)
            self._send_json(200, {"ok": True, **res})
            return

        if path == "/api/fraud/scam-mirror":
            pitch_text = body.get("pitch_text", "")
            bucket_result = body.get("bucket_result")
            if not bucket_result:
                p = PERSONAS["fresh_grad"]
                bucket_result = calculate_buckets(
                    p["monthly_income"], p["monthly_fixed_expense"], p["current_savings"]
                )
            res = analyze_scam_pitch(pitch_text, bucket_result)
            ai_info = bedrock_client.polish_scam_explanation(pitch_text, res)
            self._send_json(200, {"ok": True, **res, "ai": ai_info})
            return

        if path == "/api/agent/onboard":
            res = process_onboarding_answers(
                persona_id=body.get("persona_id", "fresh_grad"),
                stage_choice=body.get("stage_choice", "出社會新鮮人"),
                goal_choice=body.get("goal_choice", "先把保命錢存滿再開始小額投資"),
                interest_choice=body.get("interest_choice", "科技趨勢"),
                risk_choice=body.get("risk_choice", "穩健偏保守（最多承受 -15% 波動）"),
                free_text=body.get("free_text", ""),
            )
            self._send_json(200, {"ok": True, **res})
            return

        if path == "/api/firstpay/stage":
            stage_id = body.get("stage_id", "student")
            overrides = body.get("overrides", {})
            snap = build_stage_snapshot(stage_id, overrides)
            self._send_json(200, {"ok": True, **snap})
            return

        if path == "/api/firstpay/authorize":
            selected_fields = body.get("selected_fields")
            custom_values = body.get("custom_values", {})
            memories = body.get("memories")
            handoff = build_authorization_handoff(
                selected_field_ids=selected_fields,
                custom_values=custom_values,
                memories=memories,
            )
            self._send_json(200, {"ok": True, **handoff})
            return

        self._send_json(404, {"ok": False, "error": f"Unknown API endpoint: {path}"})


def main() -> None:
    parser = argparse.ArgumentParser(description="First Pay Prototype Server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8501")))
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), FirstPayHandler)
    status = bedrock_client.status()
    print("=" * 64)
    print("First Pay — 白話理財與事前護錢小幫手 (NTU x HuaNan Hackathon)")
    print(f"URL: http://{args.host}:{args.port}")
    print(f"AI Mode: {status['auth_mode']} ({status['model_id']} @ {status['region']})")
    print("Press Ctrl+C to stop.")
    print("=" * 64)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down First Pay server...")
        server.server_close()


if __name__ == "__main__":
    main()
