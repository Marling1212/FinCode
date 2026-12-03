"""
Comprehensive Unit & API Integration Tests for First Pay (project_A_first_pay).
Verifies deterministic math, 3-bucket priority, compliance guardrails,
transaction classification, monthly shock simulation, 3-gate fraud shield,
and live HTTP API responses.
"""

from __future__ import annotations

import json
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer

from bedrock_client import bedrock_client
from engine import (
    analyze_scam_pitch,
    build_authorization_handoff,
    build_deterministic_plans,
    build_stage_snapshot,
    build_student_budget_view,
    calculate_buckets,
    classify_transactions,
    evaluate_fraud_gate,
    simulate_next_month,
    validate_compliance_text,
)
from mock_data import FRAUD_PRESETS, PERSONAS, SCAM_PITCH_EXAMPLES
from server import FirstPayHandler


class TestDeterministicEngine(unittest.TestCase):
    def test_three_bucket_math_exactness(self) -> None:
        res = calculate_buckets(
            monthly_income=46000,
            monthly_fixed_expense=24000,
            current_savings=132000,
            safety_months_target=3,
            near_term_items=[{"label": "Tax", "amount": 14000}, {"label": "Cert", "amount": 10000}],
            monthly_flex_living=10000,
        )
        self.assertEqual(res["cashflow"]["monthly_disposable"], 22000)
        self.assertEqual(res["cashflow"]["monthly_saved"], 12000)
        self.assertEqual(res["buckets"]["safety"]["target"], 72000)
        self.assertEqual(res["buckets"]["safety"]["allocated"], 72000)
        self.assertEqual(res["buckets"]["safety"]["completion_pct"], 100.0)
        self.assertEqual(res["buckets"]["near_term"]["allocated"], 24000)
        self.assertEqual(res["buckets"]["spare"]["allocated"], 36000)

    def test_safety_first_when_savings_insufficient(self) -> None:
        res = calculate_buckets(
            monthly_income=40000,
            monthly_fixed_expense=25000,
            current_savings=50000,
            safety_months_target=3,
            near_term_items=[{"label": "Move", "amount": 20000}],
        )
        # Safety target = 75,000 -> all 50,000 goes to safety; near_term = 0; spare = 0
        self.assertEqual(res["buckets"]["safety"]["allocated"], 50000)
        self.assertEqual(res["buckets"]["safety"]["gap"], 25000)
        self.assertEqual(res["buckets"]["near_term"]["allocated"], 0)
        self.assertEqual(res["buckets"]["spare"]["allocated"], 0)

        plans = build_deterministic_plans(res, ["科技趨勢"], "fresh_grad")
        self.assertEqual(plans["spare_amount"], 0)
        self.assertIn("保命水位尚未滿", plans["strategy_summary"])

    def test_compliance_redlines_enforced(self) -> None:
        p = PERSONAS["fresh_grad"]
        buckets = calculate_buckets(
            p["monthly_income"],
            p["monthly_fixed_expense"],
            p["current_savings"],
            p["safety_months_target"],
            p["near_term_items"],
            p["monthly_flex_living"],
        )
        plans = build_deterministic_plans(buckets, ["科技趨勢"], "fresh_grad")
        self.assertTrue(plans["compliance_guardrails"]["no_single_stock_pick"])
        self.assertTrue(plans["compliance_guardrails"]["no_auto_order"])
        filtered = validate_compliance_text("推薦買 2330.TW 並且代客下單保證獲利")
        self.assertNotIn("2330.TW", filtered)
        self.assertNotIn("代客下單", filtered)
        self.assertNotIn("保證獲利", filtered)

    def test_transaction_one_off_toggle_changes_fixed_expense(self) -> None:
        res_one_off = classify_transactions("fresh_grad", {"tx-7": True, "tx-8": True})
        res_recurring = classify_transactions("fresh_grad", {"tx-7": False, "tx-8": True})
        self.assertGreater(
            res_recurring["summary"]["fixed_total"],
            res_one_off["summary"]["fixed_total"],
        )

    def test_month_simulation_fresh_grad_shock(self) -> None:
        p = PERSONAS["fresh_grad"]
        sim = simulate_next_month(
            {
                "monthly_income": p["monthly_income"],
                "monthly_fixed_expense": p["monthly_fixed_expense"],
                "monthly_flex_living": p["monthly_flex_living"],
                "current_savings": p["current_savings"],
                "safety_months_target": p["safety_months_target"],
                "fraud_shield_enabled": True,
            },
            p["near_term_items"],
            "fresh_grad_shock",
        )
        self.assertEqual(sim["verdict"]["code"], "HOLD_CASH")
        self.assertLess(
            sim["after"]["buckets"]["spare"]["allocated"],
            sim["before"]["buckets"]["spare"]["allocated"],
        )

    def test_three_fraud_gates_green_yellow_red(self) -> None:
        p = PERSONAS["fresh_grad"]
        buckets = calculate_buckets(
            p["monthly_income"], p["monthly_fixed_expense"], p["current_savings"]
        )
        green = evaluate_fraud_gate(FRAUD_PRESETS["green_laptop"], buckets)
        green_rent = evaluate_fraud_gate(FRAUD_PRESETS["green_rent"], buckets)
        yellow = evaluate_fraud_gate(FRAUD_PRESETS["yellow_scooter"], buckets)
        red = evaluate_fraud_gate(FRAUD_PRESETS["red_scam"], buckets)

        self.assertEqual(green["gate"], "GREEN")
        self.assertEqual(green_rent["gate"], "GREEN")
        self.assertEqual(yellow["gate"], "YELLOW")
        self.assertEqual(red["gate"], "RED")
        self.assertEqual(red["action_required"], "COOLING_LOCK_AND_NOTIFY")

    def test_scam_mirror_detects_3pct_and_normal(self) -> None:
        p = PERSONAS["senior"]
        buckets = calculate_buckets(
            p["monthly_income"], p["monthly_fixed_expense"], p["current_savings"]
        )
        scam_res = analyze_scam_pitch(SCAM_PITCH_EXAMPLES[0]["text"], buckets)
        normal_res = analyze_scam_pitch(SCAM_PITCH_EXAMPLES[2]["text"], buckets)
        self.assertEqual(scam_res["verdict"], "HIGH_SCAM_RISK")
        self.assertGreaterEqual(len(scam_res["red_flags"]), 3)
        self.assertEqual(normal_res["verdict"], "SAFE_OR_NORMAL")

    def test_bedrock_rate_limiter_config(self) -> None:
        st = bedrock_client.status()
        self.assertGreater(st["rate_limit_min_interval_sec"], 1.0)


class TestServerAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), FirstPayHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()

    def test_bootstrap_and_static_index(self) -> None:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(f"http://127.0.0.1:{self.port}/api/bootstrap") as r:
            data = json.loads(r.read().decode("utf-8"))
        self.assertTrue(data["ok"])
        self.assertIn("fresh_grad", data["personas"])
        self.assertIn("senior", data["personas"])

        with opener.open(f"http://127.0.0.1:{self.port}/") as r:
            html = r.read().decode("utf-8")
        self.assertIn("First Pay", html)

    def test_post_fraud_evaluate(self) -> None:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        payload = json.dumps({"tx_input": FRAUD_PRESETS["red_scam"]}).encode("utf-8")
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/api/fraud/evaluate",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with opener.open(req) as r:
            res = json.loads(r.read().decode("utf-8"))
        self.assertTrue(res["ok"])
        self.assertEqual(res["gate"], "RED")

    def test_all_remaining_endpoints_and_assets(self) -> None:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        for asset in ("styles.css", "app.js", "fallback_engine.js", "api/health"):
            with opener.open(f"http://127.0.0.1:{self.port}/{asset}") as r:
                self.assertEqual(r.status, 200)

        post_cases = [
            ("/api/calculate/buckets", {"persona_id": "senior", "monthly_income": 38000, "monthly_fixed_expense": 22000, "current_savings": 1180000}),
            ("/api/transactions/classify", {"persona_id": "fresh_grad", "one_off_answers": {"tx-7": True}}),
            ("/api/plans/translate", {"persona_id": "fresh_grad", "interests": ["綠能永續"], "use_ai_polish": False}),
            ("/api/month/simulate", {"persona_id": "senior", "scenario_id": "senior_maturity"}),
            ("/api/fraud/scam-mirror", {"pitch_text": SCAM_PITCH_EXAMPLES[1]["text"]}),
            ("/api/agent/onboard", {"persona_id": "fresh_grad", "stage_choice": "新鮮人", "goal_choice": "存保命錢", "interest_choice": "科技趨勢", "risk_choice": "穩健"}),
        ]
        for path, body in post_cases:
            req = urllib.request.Request(
                f"http://127.0.0.1:{self.port}{path}",
                data=json.dumps(body).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with opener.open(req) as r:
                res = json.loads(r.read().decode("utf-8"))
            self.assertTrue(res["ok"], f"Failed on {path}")

    def test_firstpay_mainline_stages_and_authorization_privacy(self) -> None:
        student = build_student_budget_view(12000, 5600, 16)
        self.assertEqual(student["remaining_budget"], 6400)
        self.assertEqual(student["daily_safe_spend"], 400)
        self.assertEqual(student["alert_level"], "SAFE")

        caution = build_student_budget_view(12000, 9600, 16)
        self.assertEqual(caution["alert_level"], "CAUTION")

        fp_snap = build_stage_snapshot("first_pay")
        self.assertEqual(fp_snap["stage_id"], "first_pay")
        self.assertEqual(fp_snap["buckets"]["cashflow"]["monthly_saved"], 12000)
        self.assertGreater(len(fp_snap["comparison"]), 0)

        handoff = build_authorization_handoff(
            selected_field_ids=["salary_band", "monthly_investable"]
        )
        self.assertEqual(handoff["authorized_count"], 2)
        self.assertEqual(handoff["withheld_count"], 4)
        self.assertGreaterEqual(handoff["private_memories_hidden_count"], 1)
        authorized_ids = {item["id"] for item in handoff["authorized_items"]}
        self.assertEqual(authorized_ids, {"salary_band", "monthly_investable"})

        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(f"http://127.0.0.1:{self.port}/api/firstpay/bootstrap") as r:
            boot = json.loads(r.read().decode("utf-8"))
        self.assertTrue(boot["ok"])
        self.assertIn("student", boot["stages"])
        self.assertIn("first_pay", boot["stages"])

        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/api/firstpay/authorize",
            data=json.dumps({"selected_fields": ["salary_band"]}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with opener.open(req) as r:
            auth_res = json.loads(r.read().decode("utf-8"))
        self.assertTrue(auth_res["ok"])
        self.assertEqual(auth_res["authorized_count"], 1)


if __name__ == "__main__":
    unittest.main()
