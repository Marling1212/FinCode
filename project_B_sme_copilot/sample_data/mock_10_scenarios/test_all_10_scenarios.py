"""Batch test runner for the 10 diverse mock scenarios.

Usage:
    python project_B_sme_copilot/sample_data/mock_10_scenarios/test_all_10_scenarios.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BASE_DIR.parents[1]
sys.path.insert(0, str(PROJECT_DIR))

from core.bedrock_client import extract_export_delay_with_ai, extract_payee_change_with_ai
from core.config import load_bedrock_config
from core.data_onboarding import (
    normalize_messy_datasets,
    parse_csv_or_tsv_text,
    parse_xlsx_bytes,
)
from core.deterministic_engine import evaluate_payee_gate, recalculate_30day_cashflow


def load_table(path: Path) -> list[list[str]]:
    if path.suffix.lower() == ".xlsx":
        return parse_xlsx_bytes(path.read_bytes())
    return parse_csv_or_tsv_text(path.read_text(encoding="utf-8-sig"))


def main() -> int:
    cfg = load_bedrock_config()
    print(f"=== HuaNan SME Copilot: 10-Scenario Batch Test ===")
    print(f"Auth Mode: {cfg.auth_mode} | Cloud Configured: {cfg.is_cloud_configured} | Model: {cfg.model_id}\n")

    manifest = json.loads((BASE_DIR / "manifest.json").read_text(encoding="utf-8"))
    failures = 0

    for item in manifest:
        sc_id = item["id"]
        fmt = item["format"]
        sc_dir = BASE_DIR / sc_id

        v_rows = load_table(sc_dir / f"01_廠商通訊錄.{fmt}")
        p_rows = load_table(sc_dir / f"02_請款與已付紀錄.{fmt}")
        c_rows = load_table(sc_dir / f"03_外銷訂單與支出.{fmt}")

        normalized = normalize_messy_datasets(
            vendor_rows=v_rows,
            payment_rows=p_rows,
            cashflow_rows=c_rows,
            company_name=item["company_name"],
            starting_cash_twd=item["starting_cash_twd"],
            use_cloud_ai=True,
        )

        ledger = normalized["paid_invoices_ledger"]
        pending = normalized["pending_cases"]
        orders = normalized["export_orders"]

        gate_summaries = []
        for case in pending:
            ai_res = extract_payee_change_with_ai(
                raw_email=case["incoming_email"]["raw_body"],
                sender_email=case["incoming_email"]["sender_email"],
                old_account=case["old_master"]["account"],
                use_cloud=True,
            )
            gate = evaluate_payee_gate(case, ai_res, verification={}, paid_invoices_ledger=ledger)
            gate_summaries.append(f"{case['supplier_name']}({gate['gate_color']}:{gate['primary_risk_type']})")

        if orders:
            f0 = orders[0]
            fx_ai = extract_export_delay_with_ai(
                raw_email=f0["email_snippet"],
                default_total=f0["total_order_amt"],
                default_paid=f0["already_paid_amt"],
                default_orig_week=f0["orig_week"],
                use_cloud=True,
            )
        else:
            fx_ai = {"provider": "none"}

        cf = recalculate_30day_cashflow(
            company_profile=normalized["company_profile"],
            weekly_outflows=normalized["weekly_outflows"],
            orders=orders,
            fx_rate=32.0,
            apply_delays=True,
            ai_extraction_meta=fx_ai,
        )

        ok = len(pending) > 0 and len(normalized["weekly_outflows"]) > 0
        if not ok:
            failures += 1

        ai_provider = normalized.get("cleaning_report", {}).get("ai_mapper_provider", "unknown")
        gap = cf.get("max_shortfall_twd", 0)
        cf_gate = cf.get("gate_color", "unknown")
        print(f"[{'PASS' if ok else 'FAIL'}] {sc_id} ({fmt.upper()}) | Provider: {ai_provider}")
        print(f"       公司: {item['company_name']} | 現金流燈號: {cf_gate} | 最大缺口: NT$ {gap:,}")
        print(f"       待審請款({len(pending)}筆): {', '.join(gate_summaries)}")

    print(f"\nSummary: {len(manifest) - failures}/{len(manifest)} scenarios passed.")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
