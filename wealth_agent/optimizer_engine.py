"""Deterministic Capital Optimization Engine for Taiwan Personal Finance.

Zero behavioral nagging. Pure capital efficiency:
- Detects lazy cash sitting in sub-1% accounts
- Calculates exact risk-free yield left on the table
- Routes emergency liquidity across high-yield digital bank caps
- Deploys surplus cash & monthly savings into core ETFs with 5Y/10Y projections
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, asdict
from typing import Dict, List, Optional, Tuple

from tw_market_catalog import HIGH_YIELD_ACCOUNTS, INVESTMENT_VEHICLES


RISK_SPLITS: Dict[str, Dict[str, float]] = {
    "conservative": {"cash_reserve": 0.50, "006208": 0.35, "VT": 0.15},
    "balanced": {"cash_reserve": 0.20, "006208": 0.50, "VT": 0.30},
    "growth": {"cash_reserve": 0.00, "006208": 0.60, "VT": 0.40},
}

EXPECTED_RETURNS: Dict[str, float] = {
    "cash_reserve": 0.017,
    "006208": 0.085,
    "VT": 0.080,
}


@dataclass
class AccountItem:
    id: str
    name: str
    kind: str  # "checking" | "high_yield" | "etf" | "time_deposit"
    balance_ntd: int
    apy_pct: float
    is_primary_debit: bool = False


@dataclass
class TransferAction:
    step: int
    action_type: str  # "move_cash" | "deploy_etf" | "monthly_dca"
    from_label: str
    to_label: str
    amount_ntd: int
    annual_benefit_ntd: int
    impact_tag: str
    why: str


def _future_value(principal: float, monthly_contrib: float, annual_rate: float, years: int) -> int:
    if years <= 0:
        return int(round(principal))
    monthly_rate = annual_rate / 12.0
    months = years * 12
    if monthly_rate == 0:
        return int(round(principal + monthly_contrib * months))
    fv_principal = principal * ((1.0 + monthly_rate) ** months)
    fv_contrib = monthly_contrib * (((1.0 + monthly_rate) ** months - 1.0) / monthly_rate)
    return int(round(fv_principal + fv_contrib))


def run_optimization(profile: dict) -> dict:
    """Compute complete capital optimization plan from user's account snapshot."""
    monthly_income = max(0, int(profile.get("monthly_income_ntd", 0)))
    monthly_burn = max(0, int(profile.get("monthly_burn_ntd", 0)))
    emergency_months = max(1, min(12, int(profile.get("emergency_months", 3))))
    risk_stance = profile.get("risk_stance", "balanced")
    if risk_stance not in RISK_SPLITS:
        risk_stance = "balanced"

    raw_accounts = profile.get("accounts", [])
    accounts: List[AccountItem] = []
    for idx, acc in enumerate(raw_accounts):
        accounts.append(
            AccountItem(
                id=str(acc.get("id") or f"acc_{idx}"),
                name=str(acc.get("name") or f"帳戶 {idx + 1}"),
                kind=str(acc.get("kind") or "checking"),
                balance_ntd=max(0, int(acc.get("balance_ntd", 0))),
                apy_pct=max(0.0, float(acc.get("apy_pct", 0.05))),
                is_primary_debit=bool(acc.get("is_primary_debit", False)),
            )
        )

    cash_accounts = [a for a in accounts if a.kind in ("checking", "high_yield", "time_deposit")]
    etf_accounts = [a for a in accounts if a.kind == "etf"]

    total_cash_ntd = sum(a.balance_ntd for a in cash_accounts)
    total_etf_ntd = sum(a.balance_ntd for a in etf_accounts)
    net_worth_ntd = total_cash_ntd + total_etf_ntd
    monthly_surplus_ntd = monthly_income - monthly_burn

    # Current annual interest from cash accounts
    current_cash_interest_ntd = sum(
        int(round(a.balance_ntd * (a.apy_pct / 100.0))) for a in cash_accounts
    )
    weighted_cash_apy_pct = (
        round((current_cash_interest_ntd / total_cash_ntd) * 100.0, 2)
        if total_cash_ntd > 0
        else 0.0
    )

    # Operating buffer: enough for immediate auto-debits without overdraft
    operating_buffer_ntd = min(20_000, monthly_burn) if monthly_burn > 0 else 15_000
    if total_cash_ntd < operating_buffer_ntd:
        operating_buffer_ntd = total_cash_ntd

    # Liquidity floor (emergency fund + operating buffer)
    liquidity_floor_ntd = max(operating_buffer_ntd, monthly_burn * emergency_months)
    liquidity_gap_ntd = max(0, liquidity_floor_ntd - total_cash_ntd)
    deployable_surplus_ntd = max(0, total_cash_ntd - liquidity_floor_ntd)

    # Lazy cash: cash in sub-1% accounts beyond the operating buffer
    low_yield_accounts = sorted(
        [a for a in cash_accounts if a.kind == "checking" and a.apy_pct < 1.0],
        key=lambda x: x.balance_ntd,
        reverse=True,
    )
    total_low_yield_cash = sum(a.balance_ntd for a in low_yield_accounts)
    lazy_cash_ntd = max(0, total_low_yield_cash - operating_buffer_ntd)

    # Build source pool of movable cash from low-yield accounts
    movable_sources: List[Tuple[str, float, int]] = []
    buffer_reserved = operating_buffer_ntd
    for a in low_yield_accounts:
        if buffer_reserved > 0:
            keep = min(a.balance_ntd, buffer_reserved)
            buffer_reserved -= keep
            avail = a.balance_ntd - keep
        else:
            avail = a.balance_ntd
        if avail > 0:
            movable_sources.append((a.name, a.apy_pct, avail))

    # Step 1: Allocate liquidity floor (minus operating buffer) into highest-APY digital accounts
    hy_target_total = max(0, min(total_cash_ntd, liquidity_floor_ntd) - operating_buffer_ntd)
    # Account for existing high-yield balances already earning >= 1.2%
    existing_hy_ntd = sum(a.balance_ntd for a in cash_accounts if a.apy_pct >= 1.0)
    hy_needed_from_lazy = max(0, hy_target_total - existing_hy_ntd)

    sorted_hy_catalog = sorted(HIGH_YIELD_ACCOUNTS, key=lambda x: x.apy_pct, reverse=True)
    actions: List[TransferAction] = []
    step_counter = 1

    # Helper to draw from movable_sources
    def draw_from_sources(needed: int) -> List[Tuple[str, float, int]]:
        drawn: List[Tuple[str, float, int]] = []
        rem = needed
        for i, (src_name, src_apy, src_avail) in enumerate(movable_sources):
            if rem <= 0:
                break
            if src_avail <= 0:
                continue
            take = min(rem, src_avail)
            movable_sources[i] = (src_name, src_apy, src_avail - take)
            drawn.append((src_name, src_apy, take))
            rem -= take
        return drawn

    hy_filled_breakdown: List[dict] = []
    remaining_hy_to_fill = hy_needed_from_lazy
    for hy_opt in sorted_hy_catalog:
        if remaining_hy_to_fill <= 0:
            break
        # Check if user already has an account matching this bank name
        already_in_bank = sum(
            a.balance_ntd
            for a in cash_accounts
            if hy_opt.bank_name[:2] in a.name or hy_opt.id in a.name.lower()
        )
        room = max(0, hy_opt.cap_ntd - already_in_bank)
        if room <= 0:
            continue
        alloc = min(remaining_hy_to_fill, room)
        if alloc < 5_000:
            continue
        draws = draw_from_sources(alloc)
        for src_name, src_apy, amt in draws:
            gain = int(round(amt * ((hy_opt.apy_pct - src_apy) / 100.0)))
            actions.append(
                TransferAction(
                    step=step_counter,
                    action_type="move_cash",
                    from_label=f"{src_name} ({src_apy:.2f}%)",
                    to_label=f"{hy_opt.bank_name} {hy_opt.account_name} ({hy_opt.apy_pct:.1f}%)",
                    amount_ntd=amt,
                    annual_benefit_ntd=gain,
                    impact_tag="零風險利息提升",
                    why=f"將閒置活存轉入高利數位帳戶上限內（上限 NT${hy_opt.cap_ntd:,}），隨時可轉出、無市場波動風險。",
                )
            )
            step_counter += 1
        hy_filled_breakdown.append(
            {
                "bank": hy_opt.bank_name,
                "account": hy_opt.account_name,
                "apy_pct": hy_opt.apy_pct,
                "allocated_ntd": alloc,
                "cap_ntd": hy_opt.cap_ntd,
            }
        )
        remaining_hy_to_fill -= alloc

    # Step 2: Deploy surplus cash above liquidity floor
    splits = RISK_SPLITS[risk_stance]
    surplus_allocations: List[dict] = []
    if deployable_surplus_ntd >= 5_000:
        for vehicle_key, weight in splits.items():
            if weight <= 0:
                continue
            target_amt = int(math.floor(deployable_surplus_ntd * weight / 1000.0) * 1000)
            if target_amt < 1_000:
                continue
            exp_ret = EXPECTED_RETURNS[vehicle_key] * 100.0
            src_summary = low_yield_accounts[0].name if low_yield_accounts else "閒置現金帳戶"
            src_apy = low_yield_accounts[0].apy_pct if low_yield_accounts else 0.05
            annual_est_gain = int(round(target_amt * ((exp_ret - src_apy) / 100.0)))

            if vehicle_key == "cash_reserve":
                label = "高利活存 / 1年期台幣定存 (~1.7%)"
                tag = "低波動預備緩衝"
                why = "保留部分低波動資金，降低股市回檔時的心理壓力。"
            elif vehicle_key == "006208":
                label = "006208 富邦台50 (台股大盤核心)"
                tag = "長期複利引擎"
                why = "參與台灣前 50 大企業長期成長，內扣費用低於 0050，適合分批或單筆投入。"
            else:
                label = "VT Vanguard 全世界 ETF (複委託)"
                tag = "全球分散配置"
                why = "分散單一市場風險，涵蓋美股與全球成熟/新興市場。"

            surplus_allocations.append(
                {
                    "vehicle": vehicle_key,
                    "label": label,
                    "weight_pct": int(round(weight * 100)),
                    "amount_ntd": target_amt,
                    "expected_return_pct": exp_ret,
                }
            )
            actions.append(
                TransferAction(
                    step=step_counter,
                    action_type="deploy_etf",
                    from_label=f"{src_summary} ({src_apy:.2f}%)",
                    to_label=label,
                    amount_ntd=target_amt,
                    annual_benefit_ntd=annual_est_gain,
                    impact_tag=tag,
                    why=why,
                )
            )
            step_counter += 1

    # Step 3: Monthly surplus DCA automation
    monthly_dca_ntd = max(0, monthly_surplus_ntd)
    if monthly_dca_ntd >= 3_000 and liquidity_gap_ntd == 0:
        tw_dca = int(math.floor(monthly_dca_ntd * 0.65 / 1000.0) * 1000)
        global_dca = monthly_dca_ntd - tw_dca
        if tw_dca >= 1_000:
            actions.append(
                TransferAction(
                    step=step_counter,
                    action_type="monthly_dca",
                    from_label="每月發薪自動扣款",
                    to_label="006208 富邦台50 定期定額",
                    amount_ntd=tw_dca,
                    annual_benefit_ntd=int(round(tw_dca * 12 * 0.04)),
                    impact_tag="自動化投資",
                    why="發薪日隔天自動買進，不靠意志力存錢，也不必每天看盤。",
                )
            )
            step_counter += 1
        if global_dca >= 1_000:
            actions.append(
                TransferAction(
                    step=step_counter,
                    action_type="monthly_dca",
                    from_label="每月發薪自動扣款",
                    to_label="VT 全球股市 ETF (複委託定期定額)",
                    amount_ntd=global_dca,
                    annual_benefit_ntd=int(round(global_dca * 12 * 0.04)),
                    impact_tag="全球自動化配置",
                    why="每月自動分散至全球股市，避免全部資產綁在單一貨幣與市場。",
                )
            )
            step_counter += 1
    elif monthly_dca_ntd > 0 and liquidity_gap_ntd > 0:
        actions.append(
            TransferAction(
                step=step_counter,
                action_type="monthly_dca",
                from_label="每月淨結餘",
                to_label="優先補齊高利活存預備金",
                amount_ntd=monthly_dca_ntd,
                annual_benefit_ntd=int(round(monthly_dca_ntd * 12 * 0.015)),
                impact_tag="先建立安全墊",
                why=f"距離 {emergency_months} 個月預備金還差 NT${liquidity_gap_ntd:,}，先補齊再開始定期定額。",
            )
        )

    # Opportunity cost & 5Y / 10Y projections
    total_annual_opportunity_cost_ntd = sum(
        max(0, a.annual_benefit_ntd) for a in actions if a.action_type in ("move_cash", "deploy_etf")
    )
    risk_free_annual_missed_ntd = sum(
        max(0, a.annual_benefit_ntd) for a in actions if a.action_type == "move_cash"
    )

    # Weighted expected return of optimized portfolio
    opt_surplus_rate = sum(
        splits[k] * EXPECTED_RETURNS[k] for k in splits
    )
    status_quo_cash_rate = weighted_cash_apy_pct / 100.0
    etf_rate = 0.082

    # 5-year & 10-year projections: Status Quo vs Optimized
    status_quo_5y = (
        _future_value(total_cash_ntd, max(0, monthly_surplus_ntd), status_quo_cash_rate, 5)
        + _future_value(total_etf_ntd, 0, etf_rate, 5)
    )
    status_quo_10y = (
        _future_value(total_cash_ntd, max(0, monthly_surplus_ntd), status_quo_cash_rate, 10)
        + _future_value(total_etf_ntd, 0, etf_rate, 10)
    )

    opt_cash_base = min(total_cash_ntd, liquidity_floor_ntd)
    opt_cash_rate = 0.015  # blended high-yield digital bank rate
    opt_etf_base = total_etf_ntd + deployable_surplus_ntd
    opt_monthly_dca = max(0, monthly_surplus_ntd) if liquidity_gap_ntd == 0 else 0

    optimized_5y = (
        _future_value(opt_cash_base, 0, opt_cash_rate, 5)
        + _future_value(opt_etf_base, opt_monthly_dca, opt_surplus_rate if deployable_surplus_ntd > 0 else etf_rate, 5)
    )
    optimized_10y = (
        _future_value(opt_cash_base, 0, opt_cash_rate, 10)
        + _future_value(opt_etf_base, opt_monthly_dca, opt_surplus_rate if deployable_surplus_ntd > 0 else etf_rate, 10)
    )

    return {
        "summary": {
            "net_worth_ntd": net_worth_ntd,
            "total_cash_ntd": total_cash_ntd,
            "total_etf_ntd": total_etf_ntd,
            "monthly_income_ntd": monthly_income,
            "monthly_burn_ntd": monthly_burn,
            "monthly_surplus_ntd": monthly_surplus_ntd,
            "operating_buffer_ntd": operating_buffer_ntd,
            "liquidity_floor_ntd": liquidity_floor_ntd,
            "liquidity_gap_ntd": liquidity_gap_ntd,
            "deployable_surplus_ntd": deployable_surplus_ntd,
            "lazy_cash_ntd": lazy_cash_ntd,
            "current_cash_interest_ntd": current_cash_interest_ntd,
            "weighted_cash_apy_pct": weighted_cash_apy_pct,
            "risk_free_annual_missed_ntd": risk_free_annual_missed_ntd,
            "total_annual_opportunity_cost_ntd": total_annual_opportunity_cost_ntd,
            "risk_stance": risk_stance,
            "emergency_months": emergency_months,
        },
        "actions": [asdict(a) for a in actions],
        "hy_filled_breakdown": hy_filled_breakdown,
        "surplus_allocations": surplus_allocations,
        "projections": {
            "status_quo_5y_ntd": status_quo_5y,
            "optimized_5y_ntd": optimized_5y,
            "wealth_gap_5y_ntd": max(0, optimized_5y - status_quo_5y),
            "status_quo_10y_ntd": status_quo_10y,
            "optimized_10y_ntd": optimized_10y,
            "wealth_gap_10y_ntd": max(0, optimized_10y - status_quo_10y),
        },
        "accounts": [asdict(a) for a in accounts],
    }


def _parse_ntd_amount(raw_num: str, unit: Optional[str]) -> int:
    val = float(raw_num.replace(",", ""))
    if unit == "萬":
        return int(round(val * 10_000))
    if unit in ("k", "K"):
        return int(round(val * 1_000))
    return int(round(val))


def parse_snapshot_text(text: str, existing_profile: dict) -> dict:
    """Parse pasted bank/salary summary text into a structured profile patch.

    Example input:
    '國泰活存 28萬 0.05%, Richart 10萬 1.3%, 006208 5萬, 月薪 5.5萬, 固定開銷 3.2萬'
    """
    updated = {
        "monthly_income_ntd": existing_profile.get("monthly_income_ntd", 55_000),
        "monthly_burn_ntd": existing_profile.get("monthly_burn_ntd", 32_000),
        "emergency_months": existing_profile.get("emergency_months", 3),
        "risk_stance": existing_profile.get("risk_stance", "balanced"),
        "accounts": list(existing_profile.get("accounts", [])),
    }

    income_match = re.search(r"(?:月薪|月收入|收入|薪水)\s*[:：]?\s*(\d+(?:[.,]\d+)?)\s*(萬|k|K)?", text)
    if income_match:
        updated["monthly_income_ntd"] = _parse_ntd_amount(income_match.group(1), income_match.group(2))

    burn_match = re.search(r"(?:固定開銷|月開銷|支出|花費|生活費)\s*[:：]?\s*(\d+(?:[.,]\d+)?)\s*(萬|k|K)?", text)
    if burn_match:
        updated["monthly_burn_ntd"] = _parse_ntd_amount(burn_match.group(1), burn_match.group(2))

    # Split segments by comma / newline / semicolon to extract accounts
    segments = [s.strip() for s in re.split(r"[,，;\n]+", text) if s.strip()]
    parsed_accounts: List[dict] = []
    for idx, seg in enumerate(segments):
        if re.search(r"^(?:月薪|月收入|收入|薪水|固定開銷|月開銷|支出|花費|生活費)", seg):
            continue
        amt_match = re.search(r"(\d+(?:,\d{3})*(?:\.\d+)?)\s*(萬|k|K|元)?", seg)
        if not amt_match:
            continue
        # Ensure we don't confuse APY% with balance
        seg_no_pct = re.sub(r"\d+(?:\.\d+)?\s*%", "", seg)
        amt_match = re.search(r"(\d+(?:,\d{3})*(?:\.\d+)?)\s*(萬|k|K|元)?", seg_no_pct)
        if not amt_match:
            continue
        balance = _parse_ntd_amount(amt_match.group(1), amt_match.group(2))
        pct_match = re.search(r"(\d+(?:\.\d+)?)\s*%", seg)
        apy = float(pct_match.group(1)) if pct_match else (7.5 if re.search(r"(00\d{2,4}|VOO|VT|ETF)", seg, re.I) else 0.05)

        name_part = re.sub(r"(\d+(?:,\d{3})*(?:\.\d+)?)\s*(萬|k|K|元|%)", "", seg).strip(" :：-")
        if not name_part:
            name_part = f"帳戶 {idx + 1}"

        kind = "checking"
        if re.search(r"(00\d{2,4}|VOO|VT|ETF|股票|證券)", seg, re.I):
            kind = "etf"
        elif apy >= 1.0 or re.search(r"(Richart|Line|DAWHO|將來|聯邦|樂天|高利|定存)", seg, re.I):
            kind = "high_yield"

        parsed_accounts.append(
            {
                "id": f"parsed_{idx}",
                "name": name_part,
                "kind": kind,
                "balance_ntd": balance,
                "apy_pct": apy,
                "is_primary_debit": idx == 0 and kind == "checking",
            }
        )

    if parsed_accounts:
        updated["accounts"] = parsed_accounts

    return updated
