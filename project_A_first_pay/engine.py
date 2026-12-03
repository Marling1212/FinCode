"""
Deterministic Financial, Three-Bucket, Allocation, Simulation, and 3-Gate Fraud Engines.
Rule: AI NEVER guesses or invents financial numbers. All calculations are 100% auditable.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from mock_data import (
    AUTHORIZATION_FIELDS,
    DCA_RISK_EXPLANATION,
    FIRST_PAY_STAGES,
    LIFE_MACRO_SCENARIOS,
    PERSONAL_MEMORIES,
    PERSONAS,
)

FORBIDDEN_COMPLIANCE_PATTERNS = [
    re.compile(r"\b\d{4}\.TW\b", re.IGNORECASE),
    re.compile(r"(代客下單|自動買進|自動賣出|保證獲利|穩賺不賠|明牌)"),
]


def _clamp(val: float, low: float, high: float) -> float:
    return max(low, min(high, val))


def _fmt_ntd(val: int | float) -> str:
    return f"NT${int(round(val)):,}"


def calculate_buckets(
    monthly_income: int,
    monthly_fixed_expense: int,
    current_savings: int,
    safety_months_target: int = 3,
    near_term_items: Optional[List[Dict[str, Any]]] = None,
    near_term_total_override: Optional[int] = None,
    monthly_flex_living: Optional[int] = None,
    fraud_shield_enabled: bool = True,
) -> Dict[str, Any]:
    """Deterministically split savings into 3 buckets and produce hand-auditable equations."""
    income = max(0, int(monthly_income))
    fixed = max(1, int(monthly_fixed_expense))
    savings = max(0, int(current_savings))
    target_months = max(1, min(12, int(safety_months_target)))

    items = near_term_items or []
    if near_term_total_override is not None:
        near_term_target = max(0, int(near_term_total_override))
    else:
        near_term_target = sum(max(0, int(item.get("amount", 0))) for item in items)

    disposable = max(0, income - fixed)
    if monthly_flex_living is None:
        flex_living = min(disposable, round(disposable * 0.45))
    else:
        flex_living = min(disposable, max(0, int(monthly_flex_living)))

    monthly_saved = max(0, disposable - flex_living)
    savings_rate = round((monthly_saved / income) * 100, 1) if income > 0 else 0.0

    safety_target = fixed * target_months
    safety_bucket = min(savings, safety_target)
    safety_gap = max(0, safety_target - safety_bucket)
    safety_completion_pct = round((safety_bucket / safety_target) * 100, 1) if safety_target > 0 else 100.0

    remaining_after_safety = max(0, savings - safety_bucket)
    near_term_bucket = min(remaining_after_safety, near_term_target)
    near_term_gap = max(0, near_term_target - near_term_bucket)

    spare_bucket = max(0, remaining_after_safety - near_term_bucket)

    total_coverage_months = round(savings / fixed, 1)
    pure_safety_months = round(safety_bucket / fixed, 1)

    total_gap = safety_gap + near_term_gap
    months_to_fill_gap = round(total_gap / monthly_saved, 1) if (total_gap > 0 and monthly_saved > 0) else (0.0 if total_gap == 0 else None)

    # Deterministic Peace of Mind Score (1.0 - 10.0)
    safety_ratio = min(1.0, safety_bucket / safety_target) if safety_target > 0 else 1.0
    near_ratio = min(1.0, near_term_bucket / near_term_target) if near_term_target > 0 else 1.0
    spare_ratio = min(1.0, spare_bucket / max(1, fixed * 2))
    shield_bonus = 1.2 if fraud_shield_enabled else 0.0
    peace_score = round(_clamp(2.0 + safety_ratio * 4.3 + near_ratio * 1.0 + spare_ratio * 1.5 + shield_bonus, 1.0, 10.0), 1)

    audit_steps = [
        f"1. 本月可支配餘額 = 每月進帳 {_fmt_ntd(income)} − 固定必要開銷 {_fmt_ntd(fixed)} = {_fmt_ntd(disposable)}",
        f"2. 每月實際可存 = 可支配餘額 {_fmt_ntd(disposable)} − 彈性生活預留 {_fmt_ntd(flex_living)} = {_fmt_ntd(monthly_saved)}（儲蓄率 {savings_rate}%）",
        f"3. 第一鍋【保命錢目標】 = 固定開銷 {_fmt_ntd(fixed)} × {target_months} 個月 = {_fmt_ntd(safety_target)}；已鎖定 {_fmt_ntd(safety_bucket)}（達成率 {safety_completion_pct}%）",
        f"4. 第二鍋【近期要花】 = 近期計畫總額 {_fmt_ntd(near_term_target)}；扣除保命鍋後剩餘 {_fmt_ntd(remaining_after_safety)}，已備妥 {_fmt_ntd(near_term_bucket)}",
        f"5. 第三鍋【真的多出來的閒錢】 = 目前存款 {_fmt_ntd(savings)} − 保命鍋 {_fmt_ntd(safety_bucket)} − 近期鍋 {_fmt_ntd(near_term_bucket)} = {_fmt_ntd(spare_bucket)}",
        f"6. 主觀安全感指數 = 基礎 2.0 + 保命比({safety_ratio:.2f}×4.3) + 近期比({near_ratio:.2f}×1.0) + 閒錢緩衝({spare_ratio:.2f}×1.5) + 護錢閘門({shield_bonus:.1f}) = {peace_score} / 10",
    ]

    return {
        "inputs": {
            "monthly_income": income,
            "monthly_fixed_expense": fixed,
            "monthly_flex_living": flex_living,
            "current_savings": savings,
            "safety_months_target": target_months,
            "near_term_target": near_term_target,
            "fraud_shield_enabled": fraud_shield_enabled,
        },
        "cashflow": {
            "monthly_disposable": disposable,
            "monthly_flex_living": flex_living,
            "monthly_saved": monthly_saved,
            "savings_rate_pct": savings_rate,
        },
        "buckets": {
            "safety": {
                "name": "第一鍋：保命錢（安全鎖定區）",
                "target": safety_target,
                "allocated": safety_bucket,
                "gap": safety_gap,
                "completion_pct": safety_completion_pct,
                "months_covered": pure_safety_months,
            },
            "near_term": {
                "name": "第二鍋：近期要花",
                "target": near_term_target,
                "allocated": near_term_bucket,
                "gap": near_term_gap,
                "items": items,
            },
            "spare": {
                "name": "第三鍋：真的多出來的錢（可運用閒錢）",
                "allocated": spare_bucket,
            },
        },
        "metrics": {
            "total_coverage_months": total_coverage_months,
            "pure_safety_months": pure_safety_months,
            "savings_rate_pct": savings_rate,
            "safety_completion_pct": safety_completion_pct,
            "spare_cash": spare_bucket,
            "peace_of_mind_score": peace_score,
            "months_to_fill_gap": months_to_fill_gap,
        },
        "audit_steps": audit_steps,
    }


def compare_two_periods(prev_res: Dict[str, Any], curr_res: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Build two-period before/after comparison metrics."""
    pm = prev_res["metrics"]
    cm = curr_res["metrics"]
    rows = [
        {
            "metric": "總存款覆蓋固定支出月數",
            "before": f"{pm['total_coverage_months']} 個月",
            "after": f"{cm['total_coverage_months']} 個月",
            "delta": round(cm["total_coverage_months"] - pm["total_coverage_months"], 1),
            "unit": "個月",
        },
        {
            "metric": "保命鍋達成率",
            "before": f"{pm['safety_completion_pct']}%",
            "after": f"{cm['safety_completion_pct']}%",
            "delta": round(cm["safety_completion_pct"] - pm["safety_completion_pct"], 1),
            "unit": "%",
        },
        {
            "metric": "每月儲蓄率",
            "before": f"{pm['savings_rate_pct']}%",
            "after": f"{cm['savings_rate_pct']}%",
            "delta": round(cm["savings_rate_pct"] - pm["savings_rate_pct"], 1),
            "unit": "%",
        },
        {
            "metric": "可安心運用閒錢（第三鍋）",
            "before": _fmt_ntd(pm["spare_cash"]),
            "after": _fmt_ntd(cm["spare_cash"]),
            "delta": cm["spare_cash"] - pm["spare_cash"],
            "unit": "元",
        },
        {
            "metric": "主觀安全感指數",
            "before": f"{pm['peace_of_mind_score']} / 10",
            "after": f"{cm['peace_of_mind_score']} / 10",
            "delta": round(cm["peace_of_mind_score"] - pm["peace_of_mind_score"], 1),
            "unit": "分",
        },
    ]
    return rows


def classify_transactions(
    persona_id: str,
    one_off_answers: Optional[Dict[str, bool]] = None,
) -> Dict[str, Any]:
    """
    Path B: Zero-burden transaction import.
    - Auto-classifies income, fixed expenses, living, and lump-sum ATM cash.
    - Only asks Yes/No ('Is this one-off?') for large anomalous transactions.
    """
    persona = PERSONAS.get(persona_id, PERSONAS["fresh_grad"])
    txs = persona["bank_transactions"]
    answers = one_off_answers or {}

    income_total = 0
    fixed_total = 0
    living_total = 0
    cash_lump_total = 0
    recurring_anomaly_total = 0
    excluded_one_off_total = 0
    anomaly_questions = []

    classified_list = []
    for tx in txs:
        amt = int(tx["amount"])
        tx_copy = dict(tx)
        if tx["type"] == "income":
            income_total += amt
        elif tx["type"] == "fixed":
            fixed_total += abs(amt)
        elif tx["type"] == "living":
            living_total += abs(amt)
        elif tx["type"] == "cash_lump":
            cash_lump_total += abs(amt)
        elif tx["type"] == "anomaly":
            is_one_off = answers.get(tx["id"], tx.get("default_one_off", True))
            tx_copy["user_is_one_off"] = is_one_off
            if is_one_off:
                excluded_one_off_total += abs(amt)
                tx_copy["resolved_note"] = "已標記為一次性支出（不灌水每月固定開銷）"
            else:
                recurring_anomaly_total += abs(amt)
                tx_copy["resolved_note"] = "已納入每月固定必要支出"
            anomaly_questions.append({
                "tx_id": tx["id"],
                "merchant": tx["merchant"],
                "amount": abs(amt),
                "question": tx.get("question", "這是一次性的嗎？"),
                "is_one_off": is_one_off,
            })
        classified_list.append(tx_copy)

    # Cash lump sum is rolled into living expense without forcing receipt-level tracking
    estimated_fixed = fixed_total + recurring_anomaly_total
    estimated_flex_living = living_total + cash_lump_total

    bucket_result = calculate_buckets(
        monthly_income=income_total,
        monthly_fixed_expense=estimated_fixed,
        current_savings=persona["current_savings"],
        safety_months_target=persona["safety_months_target"],
        near_term_items=persona["near_term_items"],
        monthly_flex_living=estimated_flex_living,
        fraud_shield_enabled=True,
    )

    return {
        "persona_id": persona_id,
        "summary": {
            "income_total": income_total,
            "fixed_total": estimated_fixed,
            "cash_lump_total": cash_lump_total,
            "living_plus_cash_total": estimated_flex_living,
            "excluded_one_off_total": excluded_one_off_total,
        },
        "transactions": classified_list,
        "anomaly_questions": anomaly_questions,
        "bucket_result": bucket_result,
    }


def _interest_satellite_copy(interest: str, sat_amount: int) -> Dict[str, str]:
    sat_low = _fmt_ntd(round(sat_amount * 0.85))
    sat_mid_low = _fmt_ntd(round(sat_amount * 1.08))
    sat_mid_high = _fmt_ntd(round(sat_amount * 1.24))
    sat_str = _fmt_ntd(sat_amount)

    mapping = {
        "科技趨勢": {
            "title": "小額科技趨勢衛星（多元科技指數型基金概念）",
            "what_it_is": f"把不影響生活的 {sat_str}（僅佔閒錢 20%）分散投入一籃子全球大型科技企業，不用自己猜哪一家公司會贏。",
            "horizon_1_3y": f"放 1–3 年若遇產業成長順風，{sat_str} 有機會成長到 {sat_mid_low} ~ {sat_mid_high}；但中途價格會上下跳動，建議抱著看年度不看單日。",
            "worst_case": f"若遇到科技股大回檔，帳面短期可能縮水約 15%~25%（{sat_str} 可能暫時變成 {sat_low}），但因為保命錢完全沒動，你不必在低點被迫賣出。",
        },
        "綠能永續": {
            "title": "小額永續轉型衛星（再生能源與低碳轉型分散概念）",
            "what_it_is": f"用 {sat_str}（佔閒錢 20%）參與能源轉型、電網升級與節能減碳相關的分散型產品概念，支持看得懂的長期趨勢。",
            "horizon_1_3y": f"放 1–3 年隨政策與基礎建設推進，{sat_str} 大約可能在 {sat_mid_low} ~ {sat_mid_high} 區間震盪成長。",
            "worst_case": f"政策補貼變動或利率偏高時，帳面可能出現 15%~20% 波動（約降至 {sat_low} 左右），只建議用 3 年內確定不急用的閒錢參與。",
        },
        "高股息現金流": {
            "title": "穩健現金流衛星（分散型高息股／息收資產概念）",
            "what_it_is": f"拿 {sat_str}（佔閒錢 20%）配置在配息較穩定、現金流相對充裕的一籃子企業概念，目標是偶爾多一筆零用現金流。",
            "horizon_1_3y": f"放 1–3 年大約可預期每年約 4%~5% 左右的現金配息感受（{sat_str} 年配約 {_fmt_ntd(round(sat_amount * 0.045))}），同時本金隨市場小幅浮動。",
            "worst_case": f"市場大跌時配息金額可能縮水、股價也會跟著跌約 12%~18%（暫時跌至 {sat_low} 左右），且配息並非「保證只賺不賠」。",
        },
    }
    return mapping.get(interest, mapping["科技趨勢"])


def build_deterministic_plans(
    bucket_result: Dict[str, Any],
    interests: List[str],
    persona_id: str = "fresh_grad",
) -> Dict[str, Any]:
    """
    Generate 2-3 plain-language financial options following:
    - Core Steady + Small Interest Satellite
    - Strict compliance: NO single stock picks, NO auto-order execution.
    """
    buckets = bucket_result["buckets"]
    safety = buckets["safety"]
    near_term = buckets["near_term"]
    spare = buckets["spare"]["allocated"]
    safety_pct = safety["completion_pct"]

    primary_interest = interests[0] if interests else ("高股息現金流" if persona_id == "senior" else "科技趨勢")
    cards: List[Dict[str, Any]] = []

    if safety_pct < 100.0 or spare <= 0:
        # Safety first: 0% volatile investment allowed
        gap_str = _fmt_ntd(safety["gap"] + near_term["gap"])
        cards.append({
            "id": "plan-safety-first",
            "badge": "優先護本 · 100% 安全停泊",
            "ratio_pct": 100,
            "allocated_amount": safety["allocated"] + near_term["allocated"],
            "title": "先把「保命鍋與近期鍋」安全鎖在看得到、領得到的地方",
            "what_it_is": "你現在還差 " + gap_str + " 才滿安全水位，這筆錢的任務是「隨時要救命或繳費時 100% 拿得出來」，不適合拿去市場冒險。",
            "horizon_1_3y": f"放在高利數位活存或可隨時解約的階梯短天期定存，每年大約穩穩多賺 1.5%~2% 的小利息，本金不會因為股市下跌而少一塊錢。",
            "worst_case": "最壞情況只是利息賺得比通貨膨脹慢一點，但你永遠不會因為急用錢而被迫賠錢賣股票。",
        })
        cards.append({
            "id": "plan-micro-habit",
            "badge": "零壓力存錢節奏",
            "ratio_pct": 0,
            "allocated_amount": bucket_result["cashflow"]["monthly_saved"],
            "title": "每月先自動存下結餘，等滿水位再啟動興趣衛星",
            "what_it_is": f"只要照著目前每月存 {_fmt_ntd(bucket_result['cashflow']['monthly_saved'])} 的節奏，把安全鎖定區補滿後，下一分多出來的錢就能安心啟動投資。",
            "horizon_1_3y": "先把基地蓋穩再加碼，通常在 6–12 個月內就會明顯感受到「遇事不慌」的餘裕。",
            "worst_case": "若某個月突然有意外開銷，只要先把這個月停存即可，不會違約或卡死。",
        })
        strategy_summary = "保命水位尚未滿 100%（或尚無第三鍋閒錢）：強制 100% 鎖定高流動性現金保護，不推薦任何波動商品。"
    else:
        # Core Steady (80%) + Small Interest Satellite (20%)
        core_amount = round(spare * 0.80)
        sat_amount = spare - core_amount
        core_cash_half = round(core_amount * 0.5)
        core_global_half = core_amount - core_cash_half

        if persona_id == "senior":
            cards.append({
                "id": "plan-senior-ladder",
                "badge": "核心穩健 50% · 本金零波動",
                "ratio_pct": 50,
                "allocated_amount": round(spare * 0.50),
                "title": "「階梯定存」分批鎖利率（保留隨時應急彈性）",
                "what_it_is": f"把閒錢中的 {_fmt_ntd(round(spare * 0.50))} 拆成三筆（例如 3 個月、6 個月、1 年期定存），每幾個月就有一筆到期可用，利息比活存高、本金零風險。",
                "horizon_1_3y": f"放 1–3 年利息穩定入帳，{_fmt_ntd(round(spare * 0.50))} 每年約多領 {_fmt_ntd(round(spare * 0.50 * 0.017))} 利息，完全不用看股市漲跌。",
                "worst_case": "若中途突然臨時需要全部現金，提前解約僅是利息打八折，本金 100% 完整拿回、絕不虧本。",
            })
            cards.append({
                "id": "plan-senior-core-bond",
                "badge": "核心穩健 30% · 低波動抗通膨",
                "ratio_pct": 30,
                "allocated_amount": round(spare * 0.30),
                "title": "極低波動「分散型短天期債券／高評等領息」概念",
                "what_it_is": f"拿 {_fmt_ntd(round(spare * 0.30))} 分散借給許多信用極佳的大型機構或公債，目標是比定存多一點點領息，對抗物價慢慢變貴。",
                "horizon_1_3y": f"放 1–3 年平常穩穩領息，整體價值大約會在 {_fmt_ntd(round(spare * 0.30 * 1.05))} ~ {_fmt_ntd(round(spare * 0.30 * 1.12))} 之間溫和前進。",
                "worst_case": f"遇到央行大幅升息時，帳面價格可能短期小跌 4%~7%（約降至 {_fmt_ntd(round(spare * 0.30 * 0.94))}），只要放滿期限領息就能慢慢補回。",
            })
        else:
            cards.append({
                "id": "plan-fg-core-cash",
                "badge": "核心穩健 40% · 高息零波動預備",
                "ratio_pct": 40,
                "allocated_amount": core_cash_half,
                "title": "高利數位活存／短天期定期停泊",
                "what_it_is": f"把 {_fmt_ntd(core_cash_half)} 放在高利數位活存中，當作隨時可轉換機會的機動現金，兼顧高彈性與穩定利息。",
                "horizon_1_3y": f"放 1–3 年本金完全不會跌，每年約穩領 {_fmt_ntd(round(core_cash_half * 0.018))} 利息，轉職或進修要動用時一秒就能轉出。",
                "worst_case": "最壞情況僅是數位帳戶優惠利率到期調降，本金 100% 不會減少。",
            })
            cards.append({
                "id": "plan-fg-core-global",
                "badge": "核心穩健 40% · 跟著全球經濟長大",
                "ratio_pct": 40,
                "allocated_amount": core_global_half,
                "title": "分散全世界大公司的「全球分散穩健核心」概念",
                "what_it_is": f"用 {_fmt_ntd(core_global_half)} 一次參與全球數千家龍頭企業的成長，不壓單一國家也不壓單一公司，適合懶得每天看盤的人。",
                "horizon_1_3y": f"放 1–3 年多數情況會溫和起伏成長，{_fmt_ntd(core_global_half)} 大約可能變成 {_fmt_ntd(round(core_global_half * 1.07))} ~ {_fmt_ntd(round(core_global_half * 1.20))}。",
                "worst_case": f"遇到全球景氣寒冬時，帳面可能暫時下跌 15%~20%（約剩 {_fmt_ntd(round(core_global_half * 0.82))}），所以這筆錢一定要能放得住 1–3 年。",
            })

        sat_copy = _interest_satellite_copy(primary_interest, sat_amount)
        cards.append({
            "id": "plan-interest-satellite",
            "badge": f"小額興趣衛星 20% · {primary_interest}",
            "ratio_pct": 20,
            "allocated_amount": sat_amount,
            **sat_copy,
        })
        strategy_summary = (
            f"保命錢已達標！第三鍋閒錢共 {_fmt_ntd(spare)}，依「核心穩健 80%（{_fmt_ntd(core_amount)}）＋ "
            f"{primary_interest}小額興趣衛星 20%（{_fmt_ntd(sat_amount)}）」原則配置。"
        )

    return {
        "strategy_summary": strategy_summary,
        "spare_amount": spare,
        "primary_interest": primary_interest,
        "cards": cards,
        "compliance_guardrails": {
            "no_single_stock_pick": True,
            "no_auto_order": True,
            "notice": "合規聲明：本系統僅提供白話財務概念與分散配置比例參考，絕不報個股明牌、亦不代客自動下單。",
        },
    }


def validate_compliance_text(text: str) -> str:
    """Ensure AI-translated text never violates compliance red lines."""
    cleaned = text
    for pat in FORBIDDEN_COMPLIANCE_PATTERNS:
        cleaned = pat.sub("[合規過濾：不提供個股代號或自動下單]", cleaned)
    return cleaned


def simulate_next_month(
    current_inputs: Dict[str, Any],
    near_term_items: List[Dict[str, Any]],
    scenario_id: str,
) -> Dict[str, Any]:
    """Deterministically advance 1 month with a life event + macro news shock."""
    scenario = LIFE_MACRO_SCENARIOS.get(scenario_id, LIFE_MACRO_SCENARIOS["fresh_grad_shock"])

    before_res = calculate_buckets(
        monthly_income=current_inputs["monthly_income"],
        monthly_fixed_expense=current_inputs["monthly_fixed_expense"],
        current_savings=current_inputs["current_savings"],
        safety_months_target=current_inputs["safety_months_target"],
        near_term_items=near_term_items,
        monthly_flex_living=current_inputs.get("monthly_flex_living"),
        fraud_shield_enabled=current_inputs.get("fraud_shield_enabled", True),
    )

    updated_items = [dict(i) for i in near_term_items]
    if scenario.get("extra_near_term"):
        # avoid duplicate insertion if re-run
        extra = scenario["extra_near_term"]
        if not any(i.get("id") == extra["id"] for i in updated_items):
            updated_items.append(dict(extra))

    new_income = current_inputs["monthly_income"] + scenario["delta_income"]
    new_fixed = current_inputs["monthly_fixed_expense"] + scenario["delta_fixed_expense"]
    new_savings = current_inputs["current_savings"] + scenario["delta_savings"]

    after_res = calculate_buckets(
        monthly_income=new_income,
        monthly_fixed_expense=new_fixed,
        current_savings=new_savings,
        safety_months_target=current_inputs["safety_months_target"],
        near_term_items=updated_items,
        monthly_flex_living=current_inputs.get("monthly_flex_living"),
        fraud_shield_enabled=current_inputs.get("fraud_shield_enabled", True),
    )

    before_spare = before_res["buckets"]["spare"]["allocated"]
    after_spare = after_res["buckets"]["spare"]["allocated"]
    after_safety_pct = after_res["buckets"]["safety"]["completion_pct"]
    near_term_gap = after_res["buckets"]["near_term"]["gap"]

    if after_safety_pct < 100 or near_term_gap > 0 or after_spare < before_spare * 0.5:
        verdict_code = "HOLD_CASH"
        verdict_badge = "建議暫停投資 · 先把錢留成現金"
        plain_conclusion = (
            f"因為「{scenario['life_event']}」，你的第三鍋閒錢從 {_fmt_ntd(before_spare)} 降為 {_fmt_ntd(after_spare)}。"
            f"{scenario['recommended_summary']} 同意請按下方【確認調整本月配置】。"
        )
    elif scenario["action_type"] == "ladder_and_protect":
        verdict_code = "LADDER_PROTECT"
        verdict_badge = "建議分批防禦 · 定存續鎖抗通膨"
        plain_conclusion = (
            f"面臨通膨與市場波動加上新增醫療預備，系統已重算保留足夠安全現金。"
            f"{scenario['recommended_summary']} 同意請按確認。"
        )
    else:
        verdict_code = "STAY_THE_COURSE"
        verdict_badge = "本月照舊 · 維持安心節奏"
        plain_conclusion = (
            f"生活與市場變動在你的安全承受範圍內（保命鍋達成 {after_safety_pct}%，閒錢為 {_fmt_ntd(after_spare)}）。"
            f"{scenario['recommended_summary']}"
        )

    return {
        "scenario": scenario,
        "before": before_res,
        "after": after_res,
        "comparison_rows": compare_two_periods(before_res, after_res),
        "verdict": {
            "code": verdict_code,
            "badge": verdict_badge,
            "plain_conclusion": plain_conclusion,
            "updated_inputs": after_res["inputs"],
            "updated_near_term_items": updated_items,
        },
    }


def evaluate_fraud_gate(
    tx_input: Dict[str, Any],
    bucket_result: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Pre-Transfer 3-Gate Behavioral Fraud & Mistake Shield (Evaluates BEFORE money leaves).
    - GREEN: 0 friction for normal merchant / whitelisted contacts.
    - YELLOW: 10-second self-attestation for first-time personal transfer (does not lock up good users).
    - RED: Mandatory pause + 24h cooling delay + family/advisor alert when behavioral red flags stack up.
    """
    source_bucket = tx_input.get("source_bucket", "living")  # living | near_term | spare | safety
    recipient_type = tx_input.get("recipient_type", "verified_merchant")  # verified_merchant | whitelist_contact | new_personal | high_risk_stranger
    recipient_name = tx_input.get("recipient_name", "模擬收款對象")
    amount = max(0, int(tx_input.get("amount", 0)))
    broke_fd = bool(tx_input.get("broke_fd_recently", False))
    rapid_split = bool(tx_input.get("rapid_split_transfers", False))
    memo = tx_input.get("memo", "")

    safety_alloc = bucket_result["buckets"]["safety"]["allocated"]
    monthly_income = max(1, bucket_result["inputs"]["monthly_income"])

    signals: List[Dict[str, Any]] = []
    risk_score = 0

    if source_bucket == "safety":
        risk_score += 35
        signals.append({"flag": "動用【保命錢安全鎖定區】", "severity": "high", "detail": "此筆資金原定鎖定為緊急救命備用金，一般消費不應動用此鍋。"})

    if broke_fd:
        risk_score += 25
        signals.append({"flag": "近期剛提前解約定存", "severity": "high", "detail": "短時間內解約穩健存款轉為活存準備匯出，符合高風險被誘導特徵。"})

    if recipient_type == "high_risk_stranger":
        risk_score += 35
        signals.append({"flag": "收款方為高風險從未往來陌生個人戶", "severity": "high", "detail": "無任何歷史往來紀錄，且帳戶類型符合異常警示特徵。"})
    elif recipient_type == "new_personal":
        risk_score += 25
        signals.append({"flag": "首次轉帳給陌生個人帳戶", "severity": "medium", "detail": "過去未曾與該個人戶往來，須確認交易用途是否真實。"})
    elif recipient_type in ("verified_merchant", "whitelist_contact"):
        risk_score += 0
        signals.append({"flag": "收款方為合法特約商戶或白名單聯絡人", "severity": "ok", "detail": "已通過歷史往來或特約商戶身分核驗。"})

    if rapid_split:
        risk_score += 25
        signals.append({"flag": "短時間連續分批轉出行為", "severity": "high", "detail": "偵測到疑似規避單筆限額或受遠端催促的連續拆單行為。"})

    if amount >= 100000 or amount > monthly_income * 2:
        risk_score += 15
        signals.append({"flag": f"大額資金異動（{_fmt_ntd(amount)}）", "severity": "medium", "detail": f"單筆金額超過每月收入 2 倍或達十萬元以上門檻。"})
    elif amount >= 25000 and recipient_type in ("new_personal", "high_risk_stranger"):
        risk_score += 12
        signals.append({"flag": f"對陌生個人轉出較大金額（{_fmt_ntd(amount)}）", "severity": "medium", "detail": "超過一般日常小額轉帳水準。"})

    # Gate decision
    if risk_score >= 70 or (source_bucket == "safety" and recipient_type == "high_risk_stranger") or (broke_fd and rapid_split and recipient_type in ("new_personal", "high_risk_stranger")):
        gate = "RED"
        gate_label = "紅燈攔截｜強制暫停並啟動冷靜期"
        action_required = "COOLING_LOCK_AND_NOTIFY"
        headline = f"等等！這筆 {_fmt_ntd(amount)} 轉帳在錢出去前被我們緊急擋下了。"
        plain_explanation = (
            f"系統並非亂擋，而是同時偵測到多項危險資金行為（風險分數 {min(100, risk_score)}/100）："
            f"錢正準備轉給「{recipient_name}」。在資金離開帳戶前，已啟動 24 小時冷靜延遲鎖，"
            f"請先傳摘要給家人或銀行專員看一眼，確認沒人催促您再決定。"
        )
        family_alert_text = (
            f"【First Pay 事前護錢警示摘要（模擬通知）】\n"
            f"• 交易狀態：已於轉帳確認前強制暫停（尚未扣款）\n"
            f"• 預計轉出金額：{_fmt_ntd(amount)}（來源：{source_bucket}）\n"
            f"• 對方資訊：{recipient_name}\n"
            f"• 觸發原因：{'、'.join(s['flag'] for s in signals if s['severity'] != 'ok')}\n"
            f"• 建議動作：請家人或行員立刻致電關心確認，勿依不明指示操作。"
        )
    elif risk_score >= 30 or recipient_type == "new_personal":
        gate = "YELLOW"
        gate_label = "黃燈提醒｜10 秒自證用途不卡死"
        action_required = "SELF_ATTEST_10S"
        headline = f"第一次轉 {_fmt_ntd(amount)} 給「{recipient_name}」，花 10 秒確認一下就好！"
        plain_explanation = (
            "因為對方是首次往來的個人帳戶，我們只做 10 秒快速自證（例如買二手機車、裝潢訂金或親友代墊），"
            "點選確認沒有人在電話或群組裡催促你保密轉帳後，系統就會立刻放行，不會把正常交易卡死。"
        )
        family_alert_text = ""
    else:
        gate = "GREEN"
        gate_label = "綠燈秒過｜零干擾正常消費"
        action_required = "PASS_INSTANTLY"
        headline = f"正常消費／白名單轉帳 {_fmt_ntd(amount)} 直接通過！"
        plain_explanation = (
            f"這筆轉給「{recipient_name}」的款項來自日常／近期合法支出規劃，對象已驗證且無異常解約或分批行為，"
            f"系統 0 摩擦直接放行，絕不誤殺你的正常生活消費。"
        )
        family_alert_text = ""

    return {
        "gate": gate,
        "gate_label": gate_label,
        "risk_score": min(100, risk_score),
        "action_required": action_required,
        "headline": headline,
        "plain_explanation": plain_explanation,
        "signals": signals,
        "family_alert_text": family_alert_text,
        "safety_impact_note": (
            f"若這筆 {_fmt_ntd(amount)} 遭詐騙損失，相當於消耗你目前保命錢（{_fmt_ntd(safety_alloc)}）的 "
            f"{round(amount / max(1, safety_alloc) * 100, 1)}%。"
        ),
        "memo": memo,
    }


def analyze_scam_pitch(pitch_text: str, bucket_result: Dict[str, Any]) -> Dict[str, Any]:
    """
    話術照妖鏡: Cross-checks suspicious pitch against market common sense + user's actual 3-bucket cashflow.
    """
    text = (pitch_text or "").strip()
    safety_alloc = bucket_result["buckets"]["safety"]["allocated"]
    spare_alloc = bucket_result["buckets"]["spare"]["allocated"]
    fixed_exp = max(1, bucket_result["inputs"]["monthly_fixed_expense"])

    red_flags = []

    if re.search(r"((?<!不)(?<!並非)保證(?:獲利|收益|配息|每月|穩賺)|穩賺不賠|零風險|只賺不賠|保本高息)", text):
        red_flags.append({
            "title": "違背金融常識：宣稱「保證獲利／穩賺不賠」",
            "reason": "所有合法投資皆有波動風險，台灣法規明確禁止金融機構或投顧宣稱保證獲利。",
        })

    monthly_pct_match = re.search(r"月配\s*(\d+(?:\.\d+)?)\s*%|每月[^\d]*(\d+(?:\.\d+)?)\s*%", text)
    if monthly_pct_match:
        pct_str = monthly_pct_match.group(1) or monthly_pct_match.group(2)
        m_rate = float(pct_str)
        annual_simple = round(m_rate * 12, 1)
        if annual_simple >= 12:
            red_flags.append({
                "title": f"不合理超高報酬：月配 {m_rate}% ＝ 年化高達 {annual_simple}%",
                "reason": f"目前合法銀行定存年利率約 1.5%~1.8%，全球穩健股債長期年化約 5%~8%。「年化 {annual_simple}% 且保證安全」幾乎可確定是龐氏騙局或假投資平台。",
            })

    if re.search(r"(不要跟|別告訴|偵查不公開|保密|不得告知|別問行員)", text):
        red_flags.append({
            "title": "社交工程孤立話術：要求「對家人／銀行保密」",
            "reason": "正常銀行、檢警或合法理財顧問絕對不會要求你對家人隱瞞，或教你用話術欺騙臨櫃行員。",
        })

    if re.search(r"(監管帳戶|安全帳戶|公證帳戶|檢察官|地檢署|洗錢|凍結|解約定存)", text):
        red_flags.append({
            "title": "假檢警／資產清查典型詐騙腳本",
            "reason": "司法機關絕不會要求民眾把錢轉進任何「安全監管個人帳戶」，更不會要求提領或解約定存。",
        })

    if re.search(r"(今天|三點前|最後.*名額|限時|立刻|馬上匯)", text):
        red_flags.append({
            "title": "刻意製造時間緊迫感，阻止你冷靜查證",
            "reason": "詐騙集團最怕你停下來問家人或撥打 165，因此會用「限時名額／立刻凍結」逼你在慌亂中按下轉帳。",
        })

    if not red_flags:
        return {
            "verdict": "SAFE_OR_NORMAL",
            "verdict_label": "未見高風險詐騙話術特徵（仍請透過合法銀行管道查證）",
            "red_flags": [],
            "cashflow_reality_check": (
                f"即使是一般正常理財說明，也請永遠遵守你的三鍋紀律：只用第三鍋閒錢（目前 {_fmt_ntd(spare_alloc)}）評估，"
                f"絕不動用你的 {bucket_result['buckets']['safety']['months_covered']} 個月保命錢（{_fmt_ntd(safety_alloc)}）。"
            ),
        }

    months_at_risk = round(safety_alloc / fixed_exp, 1)
    return {
        "verdict": "HIGH_SCAM_RISK",
        "verdict_label": f"照妖鏡警報：命中 {len(red_flags)} 項詐騙／違規高風險話術！",
        "red_flags": red_flags,
        "cashflow_reality_check": (
            f"結合你的真實財務帳本提醒：你目前的第三鍋真正閒錢只有 {_fmt_ntd(spare_alloc)}，"
            f"若照對方話術去解約定存或把存款轉出，等於把你辛苦存下、能撐 {months_at_risk} 個月生活的保命錢（{_fmt_ntd(safety_alloc)}）暴露在歸零風險中！請立刻停止並撥打 165。"
        ),
    }


def process_onboarding_answers(
    persona_id: str,
    stage_choice: str,
    goal_choice: str,
    interest_choice: str,
    risk_choice: str,
    free_text: str = "",
) -> Dict[str, Any]:
    """Convert 30-60s quick onboarding responses into transparent, user-editable memory cards."""
    memories = [
        {
            "id": "mem-ob-1",
            "content": f"人生階段與主要目標：{stage_choice}，當前最想解決「{goal_choice}」",
            "source": "開場快問",
            "status": "confirmed",
            "category": "人生階段",
        },
        {
            "id": "mem-ob-2",
            "content": f"個人興趣取向偏好「{interest_choice}」，僅用於白話舉例與 20% 內小額衛星參考",
            "source": "開場快問",
            "status": "confirmed",
            "category": "興趣取向",
        },
        {
            "id": "mem-ob-3",
            "content": f"投資波動底線：「{risk_choice}」（明確與日常消費習慣分開計算）",
            "source": "風險隔離確認",
            "status": "confirmed",
            "category": "投資風險屬性",
        },
    ]
    if free_text.strip():
        memories.append({
            "id": "mem-ob-4",
            "content": f"使用者補充需求：{free_text.strip()[:120]}（待確認是否納入近期支出預備）",
            "source": "開場對話推論",
            "status": "pending_confirm",
            "category": "待確認推論",
        })
    elif persona_id == "senior":
        memories.append({
            "id": "mem-ob-4",
            "content": "偏好大字體、高對比與語音白話解說，並開啟大額轉帳提醒給家人看一眼",
            "source": "長輩模式推論",
            "status": "pending_confirm",
            "category": "介面與安全偏好",
        })
    else:
        memories.append({
            "id": "mem-ob-4",
            "content": "推測偏好免手動記帳模式（用 3 個大數字或模擬流水自動對齊）",
            "source": "新鮮人模式推論",
            "status": "pending_confirm",
            "category": "記帳偏好",
        })

    return {
        "memories": memories,
        "recommended_interest": interest_choice,
        "risk_separation_notice": "合規與安全隔離原則：日常「消費習慣」≠「投資風險屬性」，我們永遠先鎖定保命錢再談配置。",
    }


# ============================================================================
# Streamlined First Pay Main Line Engine
# ============================================================================

def build_student_budget_view(
    monthly_allowance: int = 12000,
    spent_so_far: int = 5600,
    days_until_next_income: int = 16,
    categories: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Deterministically compute student living allowance & end-of-month warning state."""
    allowance = max(1, int(monthly_allowance))
    spent = max(0, int(spent_so_far))
    days = max(1, int(days_until_next_income))

    remaining = max(0, allowance - spent)
    daily_safe_spend = round(remaining / days)
    spent_ratio = round((spent / allowance) * 100, 1)

    if remaining <= 0 or daily_safe_spend < 150:
        alert_level = "DANGER"
        alert_label = "月底破產警戒（建議啟動每日限額）"
    elif daily_safe_spend < 300 or spent_ratio >= 75:
        alert_level = "CAUTION"
        alert_label = "接近警戒（放慢非必要支出）"
    else:
        alert_level = "SAFE"
        alert_label = "節奏穩健（可安心花用與儲蓄）"

    cats = categories if categories is not None else FIRST_PAY_STAGES["student"]["categories"]
    processed_cats = []
    for cat in cats:
        budget = max(1, int(cat.get("budget", 1)))
        cat_spent = max(0, int(cat.get("spent", 0)))
        cat_remaining = max(0, budget - cat_spent)
        cat_pct = round(min(100.0, (cat_spent / budget) * 100), 1)
        processed_cats.append({
            "id": cat.get("id", ""),
            "name": cat.get("name", ""),
            "budget": budget,
            "spent": cat_spent,
            "remaining": cat_remaining,
            "used_pct": cat_pct,
        })

    audit_steps = [
        f"1. 剩餘可用預算 = 本月生活費 {_fmt_ntd(allowance)} − 已花 {_fmt_ntd(spent)} = {_fmt_ntd(remaining)}",
        f"2. 每日安心可花 = 剩餘預算 {_fmt_ntd(remaining)} ÷ 距離下次入帳 {days} 天 = {_fmt_ntd(daily_safe_spend)} / 天",
        f"3. 生活費消耗進度 = {_fmt_ntd(spent)} ÷ {_fmt_ntd(allowance)} = {spent_ratio}%（狀態：{alert_label}）",
    ]

    return {
        "monthly_allowance": allowance,
        "spent_so_far": spent,
        "remaining_budget": remaining,
        "days_until_next_income": days,
        "daily_safe_spend": daily_safe_spend,
        "spent_ratio_pct": spent_ratio,
        "alert_level": alert_level,
        "alert_label": alert_label,
        "categories": processed_cats,
        "audit_steps": audit_steps,
    }


def build_stage_snapshot(
    stage_id: str = "student",
    overrides: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Return deterministic snapshot for either 'student' or 'first_pay' stage."""
    ovr = overrides or {}
    st_cfg = FIRST_PAY_STAGES["student"]
    fp_cfg = FIRST_PAY_STAGES["first_pay"]

    # Baseline student buckets for two-period comparison
    student_allowance = int(ovr.get("monthly_allowance", st_cfg["monthly_allowance"]))
    student_spent = int(ovr.get("spent_so_far", st_cfg["spent_so_far"]))
    student_days = int(ovr.get("days_until_next_income", st_cfg["days_until_next_income"]))

    student_buckets = calculate_buckets(
        monthly_income=student_allowance,
        monthly_fixed_expense=st_cfg["monthly_fixed_expense"],
        current_savings=st_cfg["current_savings"],
        safety_months_target=st_cfg["safety_months_target"],
        near_term_items=[],
        monthly_flex_living=st_cfg["monthly_flex_living"],
        fraud_shield_enabled=True,
    )

    if stage_id == "student":
        student_view = build_student_budget_view(
            monthly_allowance=student_allowance,
            spent_so_far=student_spent,
            days_until_next_income=student_days,
        )
        return {
            "stage_id": "student",
            "profile": st_cfg,
            "student_view": student_view,
            "buckets": student_buckets,
            "comparison": [],
            "dca_risk_explanation": DCA_RISK_EXPLANATION,
        }

    # First Pay stage (after graduation & first salary deposit)
    income = int(ovr.get("monthly_income", fp_cfg["monthly_income"]))
    fixed = int(ovr.get("monthly_fixed_expense", fp_cfg["monthly_fixed_expense"]))
    flex = int(ovr.get("monthly_flex_living", fp_cfg["monthly_flex_living"]))
    savings = int(ovr.get("current_savings", fp_cfg["current_savings"]))
    near_items = ovr.get("near_term_items", fp_cfg["near_term_items"])

    fp_buckets = calculate_buckets(
        monthly_income=income,
        monthly_fixed_expense=fixed,
        current_savings=savings,
        safety_months_target=fp_cfg["safety_months_target"],
        near_term_items=near_items,
        monthly_flex_living=flex,
        fraud_shield_enabled=True,
    )
    monthly_saved = fp_buckets["cashflow"]["monthly_saved"]
    recommended_dca = min(monthly_saved, max(3000, round(monthly_saved * 0.42 / 1000) * 1000))

    comparison = compare_two_periods(student_buckets, fp_buckets)
    return {
        "stage_id": "first_pay",
        "profile": {**fp_cfg, "monthly_income": income, "recommended_dca_monthly": recommended_dca},
        "student_view": None,
        "buckets": fp_buckets,
        "comparison": comparison,
        "dca_risk_explanation": DCA_RISK_EXPLANATION,
    }


def build_authorization_handoff(
    selected_field_ids: Optional[List[str]] = None,
    custom_values: Optional[Dict[str, str]] = None,
    memories: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Filter personal context strictly by user-selected fields for Bank RM handoff."""
    selected_set = set(
        selected_field_ids
        if selected_field_ids is not None
        else [f["id"] for f in AUTHORIZATION_FIELDS if f.get("default_checked")]
    )
    overrides = custom_values or {}
    mem_list = memories if memories is not None else PERSONAL_MEMORIES

    authorized_items: List[Dict[str, Any]] = []
    withheld_labels: List[str] = []

    for field in AUTHORIZATION_FIELDS:
        fid = field["id"]
        if fid in selected_set:
            val = validate_compliance_text(str(overrides.get(fid, field["value"])))
            authorized_items.append({
                "id": fid,
                "label": field["label"],
                "value": val,
                "purpose": field["purpose"],
            })
        else:
            withheld_labels.append(field["label"])

    private_memories_hidden_count = sum(1 for m in mem_list if m.get("is_private_only"))

    rm_opening_questions = [
        "確認客戶預計保留 3 個月緊急預備金後，每月可定期定額扣款日（建議發薪後 1–3 日）。",
        "依華南正式 KYC 與商品適合度流程，說明申購手續費與內扣費用結構。",
    ]
    if "life_context_note" in selected_set:
        rm_opening_questions.append("客戶註記兩年後可能有出國進修資金需求，避免配置長閉鎖期商品。")

    summary_line = (
        f"客戶已授權 {len(authorized_items)} 項需求欄位（未授權 {len(withheld_labels)} 項，"
        f"另有 {private_memories_hidden_count} 項個人端私人記憶已隔離未傳送）。"
    )

    return {
        "authorized_count": len(authorized_items),
        "withheld_count": len(withheld_labels),
        "private_memories_hidden_count": private_memories_hidden_count,
        "authorized_items": authorized_items,
        "withheld_labels": withheld_labels,
        "rm_brief": {
            "customer_alias": "林宇翔（首次薪轉潛力戶・合成模擬）",
            "north_star_tag": "首次薪轉轉換漏斗（First Pay）",
            "summary_line": validate_compliance_text(summary_line),
            "suggested_questions": [validate_compliance_text(q) for q in rm_opening_questions],
            "compliance_boundary": "Agent 僅轉交客戶勾選之授權摘要；正式 KYC、風險適合度與商品建議由華南理專依法執行。",
        },
    }
