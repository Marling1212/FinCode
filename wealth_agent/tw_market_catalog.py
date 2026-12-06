"""Taiwan financial instruments catalog for Capital Alter-Ego.

All rates and caps are structured data with explicit metadata so users can
inspect, verify, or override promo rates as bank offers change.
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import List


@dataclass(frozen=True)
class HighYieldAccountOption:
    id: str
    bank_name: str
    account_name: str
    apy_pct: float
    cap_ntd: int
    condition_note: str
    tier_type: str  # "existing" | "new_user_promo"
    last_verified: str


@dataclass(frozen=True)
class InvestmentVehicle:
    ticker: str
    name: str
    category: str  # "tw_growth_etf" | "tw_dividend_etf" | "us_global_etf" | "cash_reserve"
    expected_annual_return_pct: float
    expense_ratio_pct: float
    risk_level: str  # "low" | "medium" | "high"
    liquidity_days: int
    why_or_why_not: str


# Representative Taiwan digital high-yield savings options (editable/verifiable)
HIGH_YIELD_ACCOUNTS: List[HighYieldAccountOption] = [
    HighYieldAccountOption(
        id="newnewbank",
        bank_name="聯邦銀行",
        account_name="New New Bank 數位帳戶",
        apy_pct=2.0,
        cap_ntd=100_000,
        condition_note="既有戶需完成指定任務（如刷卡/換匯）享約 2% 活存；新戶短期加碼更高。",
        tier_type="existing",
        last_verified="2026-Q4",
    ),
    HighYieldAccountOption(
        id="nextbank",
        bank_name="將來銀行",
        account_name="NEXT BANK 主帳戶",
        apy_pct=1.5,
        cap_ntd=200_000,
        condition_note="無複雜任務門檻，適合當作第二層緊急預備金停泊。",
        tier_type="existing",
        last_verified="2026-Q4",
    ),
    HighYieldAccountOption(
        id="linebank_pocket",
        bank_name="LINE Bank",
        account_name="口袋帳戶",
        apy_pct=1.5,
        cap_ntd=50_000,
        condition_note="免任務即享活存利率，上限 5 萬，轉帳即時免手續費次數多。",
        tier_type="existing",
        last_verified="2026-Q4",
    ),
    HighYieldAccountOption(
        id="dawho",
        bank_name="永豐銀行",
        account_name="大戶 DAWHO（大戶等級）",
        apy_pct=1.5,
        cap_ntd=300_000,
        condition_note="月均資產達 10 萬即可享 30 萬內 1.5%，且可無縫串接永豐大戶投定期定額。",
        tier_type="existing",
        last_verified="2026-Q4",
    ),
    HighYieldAccountOption(
        id="richart",
        bank_name="台新銀行",
        account_name="Richart 數位帳戶",
        apy_pct=1.3,
        cap_ntd=300_000,
        condition_note="達成小任務（如外幣/ACH/刷卡）可享高利活存，介面穩定。",
        tier_type="existing",
        last_verified="2026-Q4",
    ),
]


INVESTMENT_VEHICLES: List[InvestmentVehicle] = [
    InvestmentVehicle(
        ticker="006208",
        name="富邦台50",
        category="tw_growth_etf",
        expected_annual_return_pct=8.5,
        expense_ratio_pct=0.24,
        risk_level="medium",
        liquidity_days=2,
        why_or_why_not="追蹤台灣市值前 50 大企業，內扣費用比 0050 更低，適合長期資產成長與定期定額。",
    ),
    InvestmentVehicle(
        ticker="VT",
        name="Vanguard 全世界股票 ETF",
        category="us_global_etf",
        expected_annual_return_pct=8.0,
        expense_ratio_pct=0.07,
        risk_level="medium",
        liquidity_days=3,
        why_or_why_not="一次分散全球股市（美股約 60%），避免單押台股風險；可透過台股券商複委託定期定額。",
    ),
    InvestmentVehicle(
        ticker="00878",
        name="國泰永續高股息",
        category="tw_dividend_etf",
        expected_annual_return_pct=6.5,
        expense_ratio_pct=0.42,
        risk_level="medium",
        liquidity_days=2,
        why_or_why_not="短影音最常推的高股息，但配息是從淨值扣除（左手換右手），累積期總報酬通常落後市值型 006208。",
    ),
    InvestmentVehicle(
        ticker="NTD_TD",
        name="台幣 1 年期定存 / 高利活存",
        category="cash_reserve",
        expected_annual_return_pct=1.7,
        expense_ratio_pct=0.0,
        risk_level="low",
        liquidity_days=1,
        why_or_why_not="零波動保本，僅適合緊急預備金與 1 年內確定要花的錢，無法對抗長期通膨。",
    ),
]


def get_catalog_dict() -> dict:
    return {
        "high_yield_accounts": [asdict(a) for a in HIGH_YIELD_ACCOUNTS],
        "investment_vehicles": [asdict(v) for v in INVESTMENT_VEHICLES],
    }
