"""Unit and HTTP integration tests for Capital Alter-Ego."""

from __future__ import annotations

import json
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer

from alter_ego import ask_alter_ego
from optimizer_engine import parse_snapshot_text, run_optimization
from server import WealthHandler
from store import DEFAULT_PROFILE


class TestWealthAgent(unittest.TestCase):
    def test_lazy_cash_and_waterfall_allocation(self) -> None:
        res = run_optimization(DEFAULT_PROFILE)
        s = res["summary"]
        self.assertEqual(s["total_cash_ntd"], 395_000)
        self.assertEqual(s["liquidity_floor_ntd"], 96_000)
        self.assertEqual(s["deployable_surplus_ntd"], 299_000)
        self.assertGreater(s["lazy_cash_ntd"], 300_000)
        self.assertGreater(s["risk_free_annual_missed_ntd"], 0)
        self.assertGreater(res["projections"]["wealth_gap_5y_ntd"], 0)
        self.assertTrue(any(a["action_type"] == "move_cash" for a in res["actions"]))
        self.assertTrue(any(a["action_type"] == "deploy_etf" for a in res["actions"]))

    def test_parse_snapshot_text(self) -> None:
        text = "國泰活存 28萬 0.05%, Richart 10萬 1.3%, 006208 5萬, 月薪 6萬, 固定開銷 3萬"
        parsed = parse_snapshot_text(text, DEFAULT_PROFILE)
        self.assertEqual(parsed["monthly_income_ntd"], 60_000)
        self.assertEqual(parsed["monthly_burn_ntd"], 30_000)
        self.assertEqual(len(parsed["accounts"]), 3)
        self.assertEqual(parsed["accounts"][0]["balance_ntd"], 280_000)
        self.assertEqual(parsed["accounts"][2]["kind"], "etf")

    def test_alter_ego_local_answer_contains_user_numbers(self) -> None:
        opt = run_optimization(DEFAULT_PROFILE)
        ans = ask_alter_ego("00878 高股息跟 006208 對我哪個好？", opt)
        self.assertIn("006208", ans["answer"])
        self.assertIn("299,000", ans["answer"])

    def test_http_endpoints(self) -> None:
        server = ThreadingHTTPServer(("127.0.0.1", 0), WealthHandler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            with opener.open(f"http://127.0.0.1:{port}/api/state", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                data = json.loads(resp.read().decode("utf-8"))
                self.assertIn("optimization", data)
                self.assertIn("catalog", data)

            req = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/ask",
                data=json.dumps({"question": "我到底該留多少現金？"}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with opener.open(req, timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                ask_data = json.loads(resp.read().decode("utf-8"))
                self.assertIn("96,000", ask_data["answer"])
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
