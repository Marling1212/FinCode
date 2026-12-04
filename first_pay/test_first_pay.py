"""Unit and integration tests for First Pay V1.0."""

from __future__ import annotations

import json
import threading
import tempfile
import unittest
import urllib.request
from datetime import date, timedelta
from http.server import ThreadingHTTPServer
from pathlib import Path

import os

os.environ.setdefault("FIRST_PAY_DISABLE_AI", "1")  # tests must not depend on the network / live credentials

from bedrock_client import process_agent_chat
from finance_engine import compute_forecast, compute_goal_metrics, compute_reviews
from server import FirstPayHandler
from store import StateStore, build_seed_state


class FinanceEngineTests(unittest.TestCase):
    def test_tennis_racket_goal_calculation(self) -> None:
        goal = {
            "goal_name": "購買網球拍",
            "target_amount": 15000,
            "current_amount": 3000,
            "duration_months": 3,
        }
        res = compute_goal_metrics(goal)
        self.assertEqual(res["remaining_gap"], 12000)
        self.assertEqual(res["monthly_required"], 4000)
        self.assertEqual(res["progress_pct"], 20.0)
        self.assertFalse(res["is_completed"])

    def test_daily_forecast_formula_and_mid_period_gap(self) -> None:
        today = date(2026, 12, 10)
        state = build_seed_state(today=today)
        # Force an essential expense before next income date that exceeds current balance
        state["profile"]["available_balance"] = 3000
        state["profile"]["expected_income"] = 20000
        state["profile"]["next_income_date"] = (today + timedelta(days=5)).isoformat()
        state["budgets"]["essential_expenses"] = [
            {"id": "rent", "name": "房租", "amount": 5000, "date": (today + timedelta(days=2)).isoformat(), "paid": False}
        ]
        fc = compute_forecast(state, mode="daily", today=today)
        self.assertTrue(fc["cashflow_check"]["has_mid_period_gap"])
        self.assertEqual(fc["weather"], "rainy")

    def test_travel_mode_shares_ledger_and_filters_mode(self) -> None:
        today = date(2026, 12, 10)
        state = build_seed_state(today=today)
        fc = compute_forecast(state, mode="travel", today=today)
        self.assertEqual(fc["mode"], "travel")
        self.assertEqual(fc["currency"], "JPY")
        self.assertEqual(fc["travel_spent"], 4200)
        self.assertEqual(fc["formula"]["B_free_budget"], 35000 - 4200)

    def test_nlu_goal_and_dashboard_proposal(self) -> None:
        state = build_seed_state()
        g_res = process_agent_chat("我想在三個月後買一支15,000元的網球拍，目前已經存了3,000元。", state)
        self.assertEqual(g_res["intent"], "goal_draft")
        self.assertEqual(g_res["goal_draft"]["target_amount"], 15000)
        self.assertEqual(g_res["goal_draft"]["current_amount"], 3000)
        self.assertEqual(g_res["goal_draft"]["remaining_gap"], 12000)

        d_res = process_agent_chat("我最近在準備比賽，想把飲食跟運動的預算分開看。", state)
        self.assertEqual(d_res["intent"], "dashboard_proposal")
        self.assertIn("飲食與營養", d_res["proposal"]["categories"])


class RestApiIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmpdir = tempfile.TemporaryDirectory()
        store = StateStore(path=Path(cls.tmpdir.name) / "state.json")
        store.reset_seed()

        class TestHandler(FirstPayHandler):
            pass

        TestHandler.store = store
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), TestHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.tmpdir.cleanup()

    def _req(self, path: str, method: str = "GET", body: dict | None = None) -> dict:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}",
            data=data,
            headers={"Content-Type": "application/json"},
            method=method,
        )
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(req, timeout=5) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def test_full_api_lifecycle(self) -> None:
        # 1. Health & state
        health = self._req("/api/health")
        self.assertTrue(health["ok"])

        # 2. Add & delete transaction updates balance deterministically
        s1 = self._req("/state")
        bal_before = s1["profile"]["available_balance"]
        tx_res = self._req("/transactions", "POST", {"type": "expense", "amount": 120, "category": "吃的", "note": "午餐"})
        tx_id = tx_res["transaction"]["id"]
        self.assertEqual(tx_res["snapshot"]["profile"]["available_balance"], bal_before - 120)

        del_res = self._req(f"/transactions/{tx_id}", "DELETE")
        self.assertEqual(del_res["snapshot"]["profile"]["available_balance"], bal_before)

        # 3. Global Adaptation: Propose, Apply, and Rollback dashboard
        prop = self._req("/api/dashboard/propose", "POST", {"hint": "準備比賽想分開飲食和運動"})
        self.assertIn("proposal", prop)
        applied = self._req("/api/dashboard/apply", "POST", {})
        self.assertEqual(applied["snapshot"]["active_mode"], "daily")
        rolled = self._req("/api/dashboard/rollback", "POST", {"mode": "daily"})
        self.assertTrue(rolled["rolled_back"])

        # 4. Market Data & Portfolio (separate TWD & USD totals, Demo Data flagged)
        quote = self._req("/api/market/quote?symbol=2330")
        self.assertTrue(quote["is_demo"])
        self.assertEqual(quote["currency"], "TWD")

        pf = self._req("/api/portfolio")
        self.assertIn("TWD", pf["totals_by_currency"])
        self.assertIn("USD", pf["totals_by_currency"])
        self.assertTrue(pf["is_demo"])

        add_h = self._req("/api/portfolio/holdings", "POST", {"symbol": "NKE", "quantity": 5, "average_cost": 75})
        h_id = add_h["holding"]["id"]
        del_h = self._req(f"/api/portfolio/holdings/{h_id}", "DELETE")
        self.assertEqual(del_h["deleted"], h_id)

        # 5. Investment Brief, Discovery & Learning Records
        brief = self._req("/api/agent/investment-brief", "POST", {})
        self.assertLessEqual(len(brief["items"]), 3)
        disc = self._req("/api/agent/investment-discovery", "POST", {})
        self.assertLessEqual(len(disc["topics"]), 3)
        learn = self._req("/api/learning/records", "POST", {"topic_title": "運動用品產業如何獲利？", "category": "產業分析", "duration_minutes": 5})
        self.assertTrue(learn["record"]["completed"])

        # 6. Duplicate reward claim prevention
        r1 = self._req("/rewards/claim", "POST", {"event_id": "evt_unique_1"})
        self.assertTrue(r1["claimed"])
        r2 = self._req("/rewards/claim", "POST", {"event_id": "evt_unique_1"})
        self.assertFalse(r2["claimed"])
        self.assertTrue(r2["duplicate"])

        # 7. Reviews endpoint
        rev = self._req("/reviews")
        self.assertIn("daily", rev)
        self.assertIn("weekly", rev)
        self.assertIn("monthly", rev)


if __name__ == "__main__":
    unittest.main(verbosity=2)
