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
        self.assertEqual(fc["daily_available_budget"], (fc["travel_budget_total"] - fc["travel_spent"] + fc["today_spent"]) // 7)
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


def _ts(days_ago: int) -> str:
    from datetime import timedelta
    return f"{(date.today() - timedelta(days=days_ago)).isoformat()}T12:00:00"


def _ledger_state(period: str = "monthly") -> dict:
    """Fixed state with no seeded transactions, so period/today maths are fully controlled."""
    state = build_seed_state()
    state["transactions"] = []
    state["goals"] = []
    state["budgets"]["essential_expenses"] = []
    state["profile"].update({"available_balance": 10000, "expected_income": 0, "next_income_date": None, "budget_period": period})
    return state


class TodaySpentAndCategoryWindowTests(unittest.TestCase):
    def test_logging_expense_does_not_double_count_today(self) -> None:
        before = _ledger_state()
        fc0 = compute_forecast(before, mode="daily")
        after = _ledger_state()
        after["profile"]["available_balance"] -= 100  # what POST /transactions does
        after["transactions"].append({"type": "expense", "amount": 100, "category": "食", "mode": "daily", "timestamp": _ts(0)})
        fc1 = compute_forecast(after, mode="daily")
        self.assertEqual(fc1["today_spent"], 100)
        self.assertEqual(fc1["daily_available_budget"], fc0["daily_available_budget"])
        self.assertEqual(fc1["today_remaining_budget"], fc0["today_remaining_budget"] - 100)

    def test_travel_logging_expense_does_not_double_count_today(self) -> None:
        def travel_state(spent: int) -> dict:
            st = _ledger_state()
            today = date.today()
            st["budgets"]["travel"] = {"budget_amount": 30000, "currency": "JPY", "start_date": today.isoformat(), "end_date": today.isoformat()}
            if spent:
                st["transactions"].append({"type": "expense", "amount": spent, "category": "食", "mode": "travel", "timestamp": _ts(0)})
            return st
        fc0 = compute_forecast(travel_state(0), mode="travel")
        fc1 = compute_forecast(travel_state(1000), mode="travel")
        self.assertEqual(fc1["daily_available_budget"], fc0["daily_available_budget"])
        self.assertEqual(fc1["today_remaining_budget"], fc0["today_remaining_budget"] - 1000)

    def test_category_totals_only_cover_current_period(self) -> None:
        state = _ledger_state("monthly")
        state["transactions"] = [
            {"type": "expense", "amount": 50, "category": "食", "mode": "daily", "timestamp": _ts(0)},
            {"type": "expense", "amount": 999, "category": "食", "mode": "daily", "timestamp": _ts(90)},
        ]
        self.assertEqual(compute_forecast(state, mode="daily")["category_totals"], {"食": 50})

    def test_weekly_category_totals_start_on_monday(self) -> None:
        state = _ledger_state("weekly")
        wd = date.today().weekday()
        state["transactions"] = [
            {"type": "expense", "amount": 30, "category": "行", "mode": "daily", "timestamp": _ts(wd)},  # this Monday
            {"type": "expense", "amount": 77, "category": "行", "mode": "daily", "timestamp": _ts(wd + 1)},  # last Sunday
        ]
        self.assertEqual(compute_forecast(state, mode="daily")["category_totals"], {"行": 30})


_SAMPLE_TODAY = date(2026, 12, 4)  # Friday; 12/4 - 12/31 is 28 days


def _sample_state(period: str = "monthly") -> dict:
    """The worked example from the forecast-card spec: A=18,600, I=12,000, E=5,999, G=0."""
    state = _ledger_state(period)
    state["profile"].update({"available_balance": 18600, "expected_income": 12000, "next_income_date": "2026-12-10"})
    state["budgets"]["essential_expenses"] = [{"name": "房租", "amount": 5999, "date": "2026-12-15", "paid": False}]
    return state


class ForecastCardFieldsTests(unittest.TestCase):
    def test_monthly_example_numbers(self) -> None:
        fc = compute_forecast(_sample_state(), mode="daily", today=_SAMPLE_TODAY)
        self.assertEqual(fc["period_type"], "monthly")
        self.assertEqual(fc["period_label"], "本月")
        self.assertEqual((fc["period_start"], fc["period_end"], fc["remaining_days"]), ("2026-12-04", "2026-12-31", 28))
        self.assertEqual(fc["formula"]["B_free_budget"], 24601)
        self.assertEqual(fc["avg_daily_spendable"], 879)
        self.assertEqual(fc["weather"], "sunny")
        self.assertEqual(fc["weather_label"], "本月晴天｜資金寬裕")
        self.assertEqual(fc["weather_summary"], "照目前步調，撐到月底沒問題，可以安心花。")

    def test_weekly_and_payday_labels(self) -> None:
        weekly = compute_forecast(_sample_state("weekly"), mode="daily", today=_SAMPLE_TODAY)
        self.assertEqual((weekly["period_type"], weekly["period_label"], weekly["remaining_days"]), ("weekly", "本週", 3))
        self.assertEqual(weekly["weather_label"], "本週晴天｜資金寬裕")
        self.assertEqual(weekly["weather_summary"], "照目前步調，撐到週末沒問題，可以安心花。")
        payday = compute_forecast(_sample_state("payday"), mode="daily", today=_SAMPLE_TODAY)
        self.assertEqual((payday["period_type"], payday["period_label"], payday["remaining_days"]), ("payday", "本期", 7))
        self.assertEqual(payday["weather_label"], "本期晴天｜資金寬裕")
        self.assertEqual(payday["weather_summary"], "照目前步調，撐到下次入帳日沒問題，可以安心花。")

    def test_payday_without_future_income_falls_back_to_monthly_label(self) -> None:
        state = _sample_state("payday")
        state["profile"]["next_income_date"] = "2026-12-01"
        fc = compute_forecast(state, mode="daily", today=_SAMPLE_TODAY)
        self.assertEqual((fc["period_type"], fc["period_label"], fc["period_end"]), ("monthly", "本月", "2026-12-31"))

    def test_logging_expense_lowers_live_average_but_not_daily_limit(self) -> None:
        before = _ledger_state()
        fc0 = compute_forecast(before, mode="daily")
        after = _ledger_state()
        after["profile"]["available_balance"] -= 100
        after["transactions"].append({"type": "expense", "amount": 100, "category": "食", "mode": "daily", "timestamp": _ts(0)})
        fc1 = compute_forecast(after, mode="daily")
        self.assertLess(fc1["avg_daily_spendable"], fc0["avg_daily_spendable"])
        self.assertEqual(fc1["daily_available_budget"], fc0["daily_available_budget"])

    def test_negative_free_budget_gives_zero_average_and_rainy_label(self) -> None:
        state = _sample_state()
        state["profile"]["available_balance"] = 100
        state["profile"]["expected_income"] = 0
        fc = compute_forecast(state, mode="daily", today=_SAMPLE_TODAY)
        self.assertLess(fc["formula"]["B_free_budget"], 0)
        self.assertEqual(fc["avg_daily_spendable"], 0)
        self.assertEqual(fc["weather"], "rainy")
        self.assertEqual(fc["weather_label"], "本月雨天｜資金吃緊")

    def test_missing_data_label_has_no_period_prefix(self) -> None:
        state = _sample_state()
        state["profile"]["next_income_date"] = None
        fc = compute_forecast(state, mode="daily", today=_SAMPLE_TODAY)
        self.assertEqual(fc["weather_label"], "資料待補充")

    def test_travel_forecast_fields(self) -> None:
        state = _ledger_state()
        state["budgets"]["travel"] = {"budget_amount": 30000, "currency": "JPY", "start_date": "2026-12-04", "end_date": "2026-12-08"}
        state["transactions"] = [
            {"type": "expense", "amount": 5000, "category": "食", "mode": "travel", "timestamp": "2026-12-04T12:00:00"},
        ]
        fc = compute_forecast(state, mode="travel", today=_SAMPLE_TODAY)
        self.assertEqual((fc["period_type"], fc["period_label"], fc["currency"]), ("travel", "", "JPY"))
        self.assertEqual(fc["remaining_days"], 5)
        self.assertEqual(fc["formula"]["B_free_budget"], 25000)
        self.assertEqual(fc["avg_daily_spendable"], 5000)
        self.assertEqual(fc["weather_label"], "晴天｜旅費充裕")

    def test_travel_average_is_zero_when_over_budget(self) -> None:
        state = _ledger_state()
        state["budgets"]["travel"] = {"budget_amount": 1000, "currency": "JPY", "start_date": "2026-12-04", "end_date": "2026-12-08"}
        state["transactions"] = [
            {"type": "expense", "amount": 1500, "category": "食", "mode": "travel", "timestamp": "2026-12-04T12:00:00"},
        ]
        fc = compute_forecast(state, mode="travel", today=_SAMPLE_TODAY)
        self.assertEqual(fc["avg_daily_spendable"], 0)


class ForecastCardRenderTests(unittest.TestCase):
    """Render the real widgets.js forecast card with node and check the visible text."""

    def _render(self, forecast: dict) -> str:
        import shutil
        import subprocess
        node = shutil.which("node")
        if not node:
            self.skipTest("node not installed")
        mod = (Path(__file__).parent / "static" / "widgets.js").resolve().as_uri()
        code = (
            "import(process.argv[1]).then(m=>{let s='';process.stdin.on('data',d=>s+=d).on('end',()=>"
            "process.stdout.write(m.renderWidget('cashflow_forecast',{forecast:JSON.parse(s),profile:{}},{})))})"
        )
        out = subprocess.run([node, "-e", code, mod], input=json.dumps(forecast), capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(out.returncode, 0, out.stderr)
        return out.stdout

    def test_monthly_example_card(self) -> None:
        html = self._render(compute_forecast(_sample_state(), mode="daily", today=_SAMPLE_TODAY))
        for text in (
            "12 月財務預報", "12/4 – 12/31・剩 28 天", "本月晴天｜資金寬裕", "照目前步調，撐到月底沒問題，可以安心花。",
            "目前帳上可用", "NT$ 18,600", "本月預計入帳", "+NT$ 12,000", "本月必要支出", "−NT$ 5,999",
            "本月存進目標", "−NT$ 0", "本月目前剩餘", "NT$ 24,601", "平均每天可花", "NT$ 879", "今天還能花",
        ):
            self.assertIn(text, html)
        for jargon in ("(A)", "(I)", "(E)", "(B)"):
            self.assertNotIn(jargon, html)

    def test_weekly_and_payday_titles(self) -> None:
        weekly = self._render(compute_forecast(_sample_state("weekly"), mode="daily", today=_SAMPLE_TODAY))
        self.assertIn("本週財務預報", weekly)
        self.assertIn("本週目前剩餘", weekly)
        payday = self._render(compute_forecast(_sample_state("payday"), mode="daily", today=_SAMPLE_TODAY))
        self.assertIn("本期財務預報", payday)
        self.assertIn("本期目前剩餘", payday)

    def test_overspent_today_note(self) -> None:
        fc = compute_forecast(_sample_state(), mode="daily", today=_SAMPLE_TODAY)
        fc["today_remaining_budget"] = -150
        self.assertIn("今天已超出 NT$ 150", self._render(fc))

    def test_travel_card_uses_trip_currency(self) -> None:
        state = _ledger_state()
        state["budgets"]["travel"] = {"budget_amount": 30000, "currency": "JPY", "destination": "日本旅行", "start_date": "2026-12-04", "end_date": "2026-12-08"}
        state["transactions"] = [{"type": "expense", "amount": 5000, "category": "食", "mode": "travel", "timestamp": "2026-12-04T12:00:00"}]
        html = self._render(compute_forecast(state, mode="travel", today=_SAMPLE_TODAY))
        for text in ("日本旅行預報", "12/4 – 12/8・剩 5 天", "旅行總預算", "JPY 30,000", "已花旅費", "−JPY 5,000", "旅費目前剩餘", "JPY 25,000", "平均每天可花", "JPY 5,000"):
            self.assertIn(text, html)
        self.assertNotIn("NT$", html)


class PythonJsEngineParityTests(unittest.TestCase):
    """Run the offline JS engine on the same states and require identical key outputs."""

    KEYS = (
        "today_spent", "today_remaining_budget", "daily_available_budget", "category_totals", "formula",
        "period_type", "period_label", "avg_daily_spendable", "remaining_days",
        "weather", "weather_label", "weather_summary",
    )

    def _js_forecast(self, state: dict, mode: str, today: str | None = None) -> dict:
        import shutil
        import subprocess
        node = shutil.which("node")
        if not node:
            self.skipTest("node not installed")
        engine = (Path(__file__).parent / "static" / "local_engine.js").resolve().as_uri()
        code = (
            "import(process.argv[1]).then(m=>{let s='';process.stdin.on('data',d=>s+=d).on('end',()=>"
            "process.stdout.write(JSON.stringify(m.computeForecast(JSON.parse(s),process.argv[2],process.argv[3]||null))))})"
        )
        out = subprocess.run([node, "-e", code, engine, mode, today or ""], input=json.dumps(state), capture_output=True, text=True, encoding="utf-8", timeout=30)
        self.assertEqual(out.returncode, 0, out.stderr)
        return json.loads(out.stdout)

    def _assert_same(self, state: dict, mode: str, today: date | None = None) -> None:
        py = compute_forecast(state, mode=mode, today=today)
        js = self._js_forecast(state, mode, today.isoformat() if today else None)
        for key in self.KEYS:
            if key in py or key in js:
                self.assertEqual(py.get(key), js.get(key), f"{mode}:{key}")

    def test_seed_state_matches(self) -> None:
        for mode in ("daily", "travel"):
            self._assert_same(build_seed_state(), mode)

    def test_sample_state_matches_for_every_period_on_fixed_date(self) -> None:
        for period in ("monthly", "weekly", "payday"):
            self._assert_same(_sample_state(period), "daily", _SAMPLE_TODAY)
        low = _sample_state()
        low["profile"].update({"available_balance": 100, "expected_income": 0})
        self._assert_same(low, "daily", _SAMPLE_TODAY)  # rainy
        missing = _sample_state()
        missing["profile"]["next_income_date"] = None
        self._assert_same(missing, "daily", _SAMPLE_TODAY)  # missing data
        fallback = _sample_state("payday")
        fallback["profile"]["next_income_date"] = "2026-12-01"
        self._assert_same(fallback, "daily", _SAMPLE_TODAY)  # payday falls back to monthly

    def test_travel_state_matches_on_fixed_date(self) -> None:
        for budget in (30000, 1000):
            state = _ledger_state()
            state["budgets"]["travel"] = {"budget_amount": budget, "currency": "JPY", "start_date": "2026-12-04", "end_date": "2026-12-08"}
            state["transactions"] = [
                {"type": "expense", "amount": 5000, "category": "食", "mode": "travel", "timestamp": "2026-12-04T12:00:00"},
            ]
            self._assert_same(state, "travel", _SAMPLE_TODAY)

    def test_logged_expense_state_matches_for_every_period(self) -> None:
        for period in ("monthly", "weekly", "payday"):
            state = _ledger_state(period)
            state["profile"]["available_balance"] = 9700
            state["profile"]["next_income_date"] = _ts(-12)[:10]
            state["profile"]["expected_income"] = 12000
            state["transactions"] = [
                {"type": "expense", "amount": 120, "category": "食", "mode": "daily", "timestamp": _ts(0)},
                {"type": "expense", "amount": 80, "category": "行", "mode": "daily", "timestamp": _ts(3)},
                {"type": "expense", "amount": 500, "category": "食", "mode": "daily", "timestamp": _ts(45)},
                {"type": "expense", "amount": 300, "category": "食", "mode": "travel", "timestamp": _ts(0)},
            ]
            self._assert_same(state, "daily")
            self._assert_same(state, "travel")

if __name__ == "__main__":
    unittest.main(verbosity=2)
