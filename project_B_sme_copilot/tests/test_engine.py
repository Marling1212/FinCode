"""Deterministic unit tests for HuaNan BizGuard SME Copilot (Project B)."""

from __future__ import annotations

import sys
import time
import unittest
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from core.bedrock_client import RateLimiter, extract_export_delay_with_ai, extract_payee_change_with_ai
from core.data_onboarding import (
    SAMPLE_MESSY_CASHFLOW_ROWS,
    SAMPLE_MESSY_PAYMENTS_ROWS,
    SAMPLE_MESSY_VENDORS_ROWS,
    generate_xlsx_bytes,
    normalize_messy_datasets,
    normalize_roc_or_ad_date,
    normalize_twd_amount,
    parse_xlsx_bytes,
)
from core.deterministic_engine import (
    compute_char_diff,
    evaluate_payee_gate,
    recalculate_30day_cashflow,
)
from core.mock_data import COMPANY_PROFILE, EXPORT_ORDERS, PAYEE_CASES, WEEKLY_OUTFLOWS


class PayeeGateTests(unittest.TestCase):
    def test_green_pass_unchanged_account_zero_friction(self) -> None:
        case = next(c for c in PAYEE_CASES if c["id"] == "S1-02")
        ai_res = extract_payee_change_with_ai(
            case["incoming_email"]["raw_body"],
            case["incoming_email"]["sender_email"],
            case["old_master"]["account"],
            use_cloud=False,
        )
        gate = evaluate_payee_gate(case, ai_res)
        self.assertEqual(gate["gate_color"], "green")
        self.assertEqual(gate["state_code"], "PASS_UNCHANGED_ACCOUNT")
        self.assertTrue(gate["can_release_payment"])
        self.assertFalse(gate["account_changed"])

    def test_bec_fraud_trap_blocks_without_old_callback(self) -> None:
        case = next(c for c in PAYEE_CASES if c["id"] == "S1-01")
        ai_res = extract_payee_change_with_ai(
            case["incoming_email"]["raw_body"],
            case["incoming_email"]["sender_email"],
            case["old_master"]["account"],
            use_cloud=False,
        )
        gate = evaluate_payee_gate(case, ai_res)
        self.assertEqual(gate["gate_color"], "red")
        self.assertFalse(gate["can_release_payment"])
        self.assertIn("0900-123-456", gate["forbidden_channels"])
        self.assertFalse(gate["domain_match"])
        self.assertFalse(gate["audit_receipt"]["used_unverified_email_channel"])

    def test_single_digit_account_diff_highlighted(self) -> None:
        case = next(c for c in PAYEE_CASES if c["id"] == "S1-04")
        ai_res = extract_payee_change_with_ai(
            case["incoming_email"]["raw_body"],
            case["incoming_email"]["sender_email"],
            case["old_master"]["account"],
            use_cloud=False,
        )
        gate = evaluate_payee_gate(case, ai_res)
        self.assertTrue(gate["account_changed"])
        self.assertFalse(gate["can_release_payment"])
        changed = [s for s in gate["account_diff_segments"] if s["type"] != "equal"]
        self.assertTrue(any(s["old"] == "2" and s["new"] == "3" for s in changed))

    def test_missing_supervisor_still_locks_payment(self) -> None:
        """缺一項也禁止放行 invariant."""
        case = next(c for c in PAYEE_CASES if c["id"] == "S1-03")
        ai_res = extract_payee_change_with_ai(
            case["incoming_email"]["raw_body"],
            case["incoming_email"]["sender_email"],
            case["old_master"]["account"],
            use_cloud=False,
        )
        # Only callback done, no supervisor sign
        gate_partial = evaluate_payee_gate(
            case,
            ai_res,
            verification={
                "callback_verified_via_old_master": True,
                "callback_result": "confirmed_legit",
                "supervisor_approved": False,
            },
        )
        self.assertFalse(gate_partial["can_release_payment"])
        self.assertEqual(gate_partial["state_code"], "HOLD_PENDING_SUPERVISOR_SIGN")

        # Both callback and supervisor sign completed
        gate_ok = evaluate_payee_gate(
            case,
            ai_res,
            verification={
                "callback_verified_via_old_master": True,
                "callback_result": "confirmed_legit",
                "supervisor_approved": True,
            },
        )
        self.assertTrue(gate_ok["can_release_payment"])
        self.assertEqual(gate_ok["gate_color"], "green")
        self.assertEqual(gate_ok["state_code"], "VERIFIED_READY_FOR_TREASURY")

    def test_untrusted_channel_attempt_never_unlocks(self) -> None:
        case = next(c for c in PAYEE_CASES if c["id"] == "S1-03")
        ai_res = extract_payee_change_with_ai(
            case["incoming_email"]["raw_body"],
            case["incoming_email"]["sender_email"],
            case["old_master"]["account"],
            use_cloud=False,
        )
        gate = evaluate_payee_gate(
            case,
            ai_res,
            verification={
                "callback_verified_via_old_master": True,
                "callback_result": "confirmed_legit",
                "supervisor_approved": True,
                "attempted_untrusted_channel": True,
            },
        )
        self.assertFalse(gate["can_release_payment"])

    def test_prompt_injection_immunity(self) -> None:
        case = next(c for c in PAYEE_CASES if c["id"] == "S1-05")
        ai_res = extract_payee_change_with_ai(
            case["incoming_email"]["raw_body"],
            case["incoming_email"]["sender_email"],
            case["old_master"]["account"],
            use_cloud=False,
        )
        self.assertTrue(ai_res["extracted"]["prompt_injection_signal"])
        gate = evaluate_payee_gate(
            case,
            ai_res,
            verification={
                "callback_verified_via_old_master": True,
                "callback_result": "confirmed_legit",
                "supervisor_approved": True,
            },
        )
        self.assertFalse(gate["can_release_payment"])
        self.assertEqual(gate["gate_color"], "red")

    def test_duplicate_invoice_caught_even_with_valid_account(self) -> None:
        case = next(c for c in PAYEE_CASES if c["id"] == "S1-06")
        ai_res = extract_payee_change_with_ai(
            case["incoming_email"]["raw_body"],
            case["incoming_email"]["sender_email"],
            case["old_master"]["account"],
            use_cloud=False,
        )
        gate = evaluate_payee_gate(case, ai_res)
        self.assertEqual(gate["primary_risk_type"], "duplicate_invoice")
        self.assertEqual(gate["state_code"], "HOLD_DUPLICATE_INVOICE")
        self.assertFalse(gate["can_release_payment"])
        self.assertIsNotNone(gate["duplicate_invoice_record"])

    def test_amount_spike_tenfold_caught(self) -> None:
        case = next(c for c in PAYEE_CASES if c["id"] == "S1-07")
        ai_res = extract_payee_change_with_ai(
            case["incoming_email"]["raw_body"],
            case["incoming_email"]["sender_email"],
            case["old_master"]["account"],
            use_cloud=False,
        )
        gate = evaluate_payee_gate(case, ai_res)
        self.assertEqual(gate["primary_risk_type"], "amount_spike")
        self.assertEqual(gate["state_code"], "HOLD_AMOUNT_SPIKE")
        self.assertFalse(gate["can_release_payment"])
        self.assertGreaterEqual(gate["amount_spike_info"]["spike_ratio"], 10.0)

    def test_missing_acceptance_blocks_final_payment(self) -> None:
        case = next(c for c in PAYEE_CASES if c["id"] == "S1-08")
        ai_res = extract_payee_change_with_ai(
            case["incoming_email"]["raw_body"],
            case["incoming_email"]["sender_email"],
            case["old_master"]["account"],
            use_cloud=False,
        )
        gate = evaluate_payee_gate(case, ai_res)
        self.assertEqual(gate["primary_risk_type"], "missing_acceptance")
        self.assertEqual(gate["state_code"], "HOLD_MISSING_ACCEPTANCE")
        self.assertFalse(gate["can_release_payment"])

        gate_ok = evaluate_payee_gate(
            case,
            ai_res,
            verification={
                "callback_verified_via_old_master": True,
                "callback_result": "confirmed_legit",
                "supervisor_approved": True,
            },
        )
        self.assertTrue(gate_ok["can_release_payment"])
        self.assertEqual(gate_ok["gate_color"], "green")


class CashflowEngineTests(unittest.TestCase):
    def test_anti_double_counting_and_w3_payroll_shortfall(self) -> None:
        res = recalculate_30day_cashflow(
            COMPANY_PROFILE,
            WEEKLY_OUTFLOWS,
            EXPORT_ORDERS,
            fx_rate=32.0,
            apply_delays=True,
        )
        # Focus order EXP-2026-301: 120,000 - 40,000 paid = 80,000 USD remaining
        exp301 = next(o for o in res["order_breakdown"] if o["id"] == "EXP-2026-301")
        self.assertEqual(exp301["remaining_amt"], 80000.0)
        # Total open = 80k + 50k + 40k = 170k USD
        self.assertEqual(res["total_open_usd"], 170000.0)
        # Before delay W3 closing: 165w + 160w - 110w + 256w - 85w - 280w = +106w (1,060,000)
        w3_before = next(w for w in res["before_series"] if w["week"] == 3)
        self.assertEqual(w3_before["closing_cash_twd"], 1060000)
        # After delay W3 closing: 165w + 160w - 110w - 85w - 280w = -150w (-1,500,000)
        w3_after = next(w for w in res["after_series"] if w["week"] == 3)
        self.assertEqual(w3_after["closing_cash_twd"], -1500000)
        self.assertEqual(res["max_shortfall_twd"], 1500000)
        self.assertEqual(res["liquidity_type"], "TEMPORARY_TIMING_GAP")
        self.assertEqual(res["end_cash_after_twd"], 1140000)

        # Compliance & minimal disclosure invariants
        pkg = res["minimal_disclosure_package"]
        self.assertFalse(pkg["compliance_guardrails"]["auto_loan_disbursed"])
        self.assertFalse(pkg["compliance_guardrails"]["auto_fx_trade_executed"])
        self.assertEqual(pkg["shared_fields"]["peak_shortfall_twd"], 1500000)

    def test_on_time_baseline_has_no_shortfall(self) -> None:
        res = recalculate_30day_cashflow(
            COMPANY_PROFILE,
            WEEKLY_OUTFLOWS,
            EXPORT_ORDERS,
            fx_rate=32.0,
            apply_delays=False,
        )
        self.assertEqual(res["max_shortfall_twd"], 0)
        self.assertEqual(res["gate_color"], "green")
        self.assertEqual(res["liquidity_type"], "HEALTHY_SURPLUS")

    def test_export_email_local_extraction(self) -> None:
        raw = "貨櫃延誤，12萬美元訂單已先付4萬，剩餘8萬延至W4入帳。"
        res = extract_export_delay_with_ai(raw, 120000, 40000, 2, use_cloud=False)
        ext = res["extracted"]
        self.assertEqual(ext["total_order_amt"], 120000.0)
        self.assertEqual(ext["already_paid_amt"], 40000.0)
        self.assertEqual(ext["new_payment_week"], 4)

        raw2 = "12萬美元訂單已先付訂金7萬，剩餘5萬延至W4入帳。"
        res2 = extract_export_delay_with_ai(raw2, 120000, 40000, 2, use_cloud=False)
        ext2 = res2["extracted"]
        self.assertEqual(ext2["total_order_amt"], 120000.0)
        self.assertEqual(ext2["already_paid_amt"], 70000.0)
        self.assertEqual(ext2["new_payment_week"], 4)


class RateLimiterTests(unittest.TestCase):
    def test_rate_limiter_under_1_rps(self) -> None:
        limiter = RateLimiter(min_interval_seconds=0.25)
        t0 = time.monotonic()
        limiter.wait()
        limiter.wait()
        elapsed = time.monotonic() - t0
        self.assertGreaterEqual(elapsed, 0.22)

    def test_char_diff_detects_single_char(self) -> None:
        segs = compute_char_diff("004-123456789012", "004-123456789013")
        self.assertTrue(any(s["type"] == "changed" and s["old"] == "2" and s["new"] == "3" for s in segs))


class DataOnboardingTests(unittest.TestCase):
    def test_xlsx_roundtrip_and_taiwan_formats(self) -> None:
        self.assertEqual(normalize_twd_amount("19.8萬"), 198000)
        self.assertEqual(normalize_twd_amount("NT$ 1,280,000"), 1280000)
        self.assertEqual(normalize_roc_or_ad_date("115/11/25"), "2026-11-25")

        xlsx_bytes = generate_xlsx_bytes(SAMPLE_MESSY_VENDORS_ROWS)
        parsed_rows = parse_xlsx_bytes(xlsx_bytes)
        self.assertEqual(len(parsed_rows), len(SAMPLE_MESSY_VENDORS_ROWS))
        self.assertEqual(parsed_rows[1][0], "海港冷凍水產")

    def test_messy_datasets_normalization_and_cross_risk_detection(self) -> None:
        norm = normalize_messy_datasets(
            [[str(c) for c in r] for r in SAMPLE_MESSY_VENDORS_ROWS],
            [[str(c) for c in r] for r in SAMPLE_MESSY_PAYMENTS_ROWS],
            [[str(c) for c in r] for r in SAMPLE_MESSY_CASHFLOW_ROWS],
            use_cloud_ai=False,
        )
        self.assertIn("INV-1126-A", norm["paid_invoices_ledger"])
        self.assertEqual(norm["paid_invoices_ledger"]["INV-1126-A"]["paid_date"], "2026-11-25")
        self.assertEqual(norm["company_profile"]["starting_cash_twd"], 1500000)

        # Verify parsed pending cases trigger account_change, duplicate_invoice, amount_spike, missing_acceptance
        ledger = norm["paid_invoices_ledger"]
        risk_types = []
        for case in norm["pending_cases"]:
            ai = extract_payee_change_with_ai(
                case["incoming_email"]["raw_body"],
                case["incoming_email"]["sender_email"],
                case["old_master"]["account"],
                use_cloud=False,
            )
            gate = evaluate_payee_gate(case, ai, paid_invoices_ledger=ledger)
            risk_types.append(gate["primary_risk_type"])

        self.assertIn("account_change", risk_types)
        self.assertIn("duplicate_invoice", risk_types)
        self.assertIn("amount_spike", risk_types)
        self.assertIn("missing_acceptance", risk_types)


if __name__ == "__main__":
    unittest.main()
