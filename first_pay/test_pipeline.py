"""Pipeline tests: deterministic math, AI-output validation, fallback and confirm-before-write behaviour.

AI is disabled for the whole module so results never depend on the network or on live credentials.
"""
from __future__ import annotations

import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from datetime import date
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock

os.environ["FIRST_PAY_DISABLE_AI"] = "1"

import bedrock_client as bc  # noqa: E402
from finance_engine import compute_forecast  # noqa: E402
from server import FirstPayHandler  # noqa: E402
from store import StateStore, build_seed_state  # noqa: E402

COMPOUND = "我最近在準備網球比賽，想把飲食跟運動預算分開看，三個月後要買 15,000 元球拍"


class DeterministicMathTests(unittest.TestCase):
    def test_daily_forecast_ignores_travel_ledger(self) -> None:
        state = build_seed_state()
        today = date.today().isoformat()
        non_travel_today = sum(
            t["amount"]
            for t in state["transactions"]
            if t["type"] == "expense" and t.get("mode") != "travel" and str(t["timestamp"]).startswith(today)
        )
        fc = compute_forecast(state, mode="daily")
        self.assertEqual(fc["today_spent"], non_travel_today)
        self.assertEqual(fc["today_remaining_budget"], fc["daily_available_budget"] - non_travel_today)

    def test_formula_b_equals_a_plus_i_minus_e_minus_g(self) -> None:
        f = compute_forecast(build_seed_state(), mode="daily")["formula"]
        self.assertEqual(f["B_free_budget"], f["A_available_balance"] + f["I_confirmed_income"] - f["E_unpaid_essentials"] - f["G_goal_reserve"])


class FallbackNluTests(unittest.TestCase):
    def test_compound_sentence_gives_proposal_and_goal_draft(self) -> None:
        res = bc.process_agent_chat(COMPOUND, build_seed_state())
        self.assertEqual(res["intent"], "dashboard_proposal")
        self.assertIn("運動與訓練", res["proposal"]["categories"])
        self.assertEqual(res["goal_draft"]["target_amount"], 15000)
        self.assertEqual(res["goal_draft"]["remaining_gap"], 15000)
        self.assertEqual(res["goal_draft"]["monthly_required"], 5000)

    def test_travel_sentence_switches_to_travel_with_days(self) -> None:
        res = bc.process_agent_chat("準備去日本旅行七天", build_seed_state())
        self.assertEqual(res["intent"], "dashboard_proposal")
        self.assertEqual(res["proposal"]["active_mode"], "travel")
        self.assertEqual(res["proposal"]["travel"]["days"], 7)
        self.assertNotIn("budget_amount", res["proposal"]["travel"])  # never invented

    def test_travel_budget_only_when_user_says_it(self) -> None:
        res = bc.process_agent_chat("下個月去東京玩5天，預算 5萬", build_seed_state())
        self.assertEqual(res["proposal"]["travel"]["budget_amount"], 50000)
        self.assertEqual(res["proposal"]["travel"]["days"], 5)

    def test_bedrock_exception_degrades_instead_of_raising(self) -> None:
        with mock.patch.object(bc, "ai_disabled", return_value=False), mock.patch.object(
            bc, "_call_bedrock_converse", side_effect=RuntimeError("boom")
        ):
            res = bc.process_agent_chat("午餐 120", build_seed_state())
        self.assertEqual(res["intent"], "expense_draft")
        self.assertEqual(res["expense_draft"]["amount"], 120)
        self.assertTrue(res["fallback_reason"].startswith("error_"))


class AiOutputValidationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.state = build_seed_state()

    def test_rejects_amount_not_in_user_message(self) -> None:
        bad = {"intent": "expense_draft", "expense_draft": {"amount": 9999, "category": "吃的", "note": "午餐"}}
        self.assertIsNone(bc._validate_ai_result(bad, "午餐 120", self.state))

    def test_goal_numbers_are_recomputed_locally(self) -> None:
        ai = {
            "intent": "goal_draft",
            "reply": "還差 99 元",
            "goal_draft": {"goal_name": "球拍", "target_amount": 15000, "current_amount": 3000, "duration_months": 3, "remaining_gap": 1},
        }
        out = bc._validate_ai_result(ai, "三個月後買15,000元球拍，已存3,000元", self.state)
        self.assertEqual(out["goal_draft"]["remaining_gap"], 12000)
        self.assertEqual(out["goal_draft"]["monthly_required"], 4000)
        self.assertNotIn("99", out["reply"])

    def test_chat_reply_with_money_or_stock_tips_is_dropped(self) -> None:
        self.assertIsNone(bc._validate_ai_result({"intent": "chat", "reply": "你還剩 NT$ 500"}, "hi", self.state))
        self.assertIsNone(bc._validate_ai_result({"intent": "chat", "reply": "這檔保證獲利"}, "hi", self.state))
        self.assertIsNotNone(bc._validate_ai_result({"intent": "chat", "reply": "你好，今天想記一筆嗎？"}, "hi", self.state))

    def test_unknown_widgets_are_filtered(self) -> None:
        ai = {
            "intent": "dashboard_proposal",
            "reply": "好的，幫你調整。",
            "proposal": {"widgets": ["daily_budget", "evil_widget"], "categories": ["飲食"], "reason": "測試"},
        }
        out = bc._validate_ai_result(ai, "調整首頁", self.state)
        self.assertEqual(out["proposal"]["widgets"], ["daily_budget"])
        self.assertTrue(out["proposal"]["requires_confirmation"])


class ServerFlowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.TemporaryDirectory()
        store = StateStore(path=Path(cls.tmp.name) / "state.json")
        store.reset_seed()

        class H(FirstPayHandler):
            pass

        H.store = store
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.tmp.cleanup()

    def _req(self, path: str, method: str = "GET", body: dict | None = None) -> dict:
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}", data=data, headers={"Content-Type": "application/json"}, method=method
        )
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=5) as r:
            return json.loads(r.read().decode("utf-8"))

    def test_memory_is_written_only_after_user_confirms(self) -> None:
        self._req("/demo/reset", "POST", {"mode": "seed"})
        before = len(self._req("/state")["agent_memory"]["confirmed_preferences"])
        chat = self._req("/agent/chat", "POST", {"message": COMPOUND})
        self.assertEqual(len(chat["snapshot"]["agent_memory"]["confirmed_preferences"]), before)
        applied = self._req("/dashboard/apply", "POST", {})
        self.assertEqual(len(applied["snapshot"]["agent_memory"]["confirmed_preferences"]), before + 1)
        self._req("/dashboard/rollback", "POST", {"mode": "daily"})

    def test_travel_apply_sets_days_and_rollback_restores(self) -> None:
        self._req("/demo/reset", "POST", {"mode": "seed"})
        before = self._req("/state?mode=travel")["forecast"]["total_days"]
        self._req("/agent/chat", "POST", {"message": "準備去日本旅行七天"})
        applied = self._req("/dashboard/apply", "POST", {})
        fc = applied["snapshot"]["forecast"]
        self.assertEqual(applied["snapshot"]["active_mode"], "travel")
        self.assertEqual(fc["total_days"], 7)
        self.assertEqual(fc["daily_available_budget"], (fc["travel_budget_total"] - fc["travel_spent"]) // 7)
        self._req("/dashboard/rollback", "POST", {"mode": "travel"})
        self.assertEqual(self._req("/state?mode=travel")["forecast"]["total_days"], before)
        self._req("/mode", "POST", {"mode": "daily"})

    def test_investment_brief_plain_language_and_discovery_cards(self) -> None:
        brief = self._req("/api/agent/investment-brief", "POST", {"plain": True})
        self.assertEqual(brief["plain_provider"], "deterministic_fallback")
        self.assertTrue(all(it["plain_text"] for it in brief["items"]))
        state = self._req("/state?mode=investment")
        topics = state["investment_discovery"]["topics"]
        self.assertEqual(len(topics), 3)
        self.assertTrue(all(len(t["lesson"]) == 3 for t in topics))
        self.assertTrue(state["portfolio_summary"]["is_demo"])

    def test_bad_input_returns_json_error_not_dropped_connection(self) -> None:
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}/transactions",
            data=json.dumps({"type": "expense", "amount": "abc", "category": "吃的"}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=5)
        self.assertIn(ctx.exception.code, (400, 500))
        self.assertIn("error", json.loads(ctx.exception.read().decode("utf-8")))


if __name__ == "__main__":
    unittest.main(verbosity=2)
