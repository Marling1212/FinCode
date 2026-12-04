"""Deterministic financial calculation engine for First Pay V1.0.

All monetary math, budget allocations, goal gap/progress calculations,
daily cashflow sequencing checks, and weather forecast statuses live here.
AI never performs arithmetic; it only extracts intent or explains results.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any


def parse_iso_date(value: str | None, fallback: date | None = None) -> date:
    """Parse an ISO YYYY-MM-DD string into a date object safely."""
    if not value:
        return fallback or date.today()
    try:
        return datetime.strptime(value[:10], "%Y-%m-%d").date()
    except ValueError:
        return fallback or date.today()


def round_currency(amount: float) -> int:
    """Round TWD/integer-friendly amounts consistently."""
    return int(round(amount))


def compute_goal_metrics(goal: dict[str, Any], today: date | None = None) -> dict[str, Any]:
    """Compute remaining gap, progress %, and monthly required savings for a goal."""
    today = today or date.today()
    target = max(0.0, float(goal.get("target_amount", 0)))
    current = max(0.0, float(goal.get("current_amount", 0)))
    gap = max(0.0, target - current)
    progress_pct = round(min(100.0, (current / target) * 100.0), 1) if target > 0 else 100.0

    duration_months = goal.get("duration_months")
    target_date_str = goal.get("target_date")
    if target_date_str:
        target_d = parse_iso_date(target_date_str, today + timedelta(days=30))
        days_left = max(1, (target_d - today).days)
        months_left = max(1.0, days_left / 30.0)
    elif duration_months:
        months_left = max(1.0, float(duration_months))
        days_left = int(round(months_left * 30))
    else:
        months_left = 3.0
        days_left = 90

    monthly_required = round_currency(gap / months_left) if gap > 0 else 0
    daily_required = round_currency(gap / max(1, days_left)) if gap > 0 else 0

    return {
        **goal,
        "target_amount": round_currency(target),
        "current_amount": round_currency(current),
        "remaining_gap": round_currency(gap),
        "progress_pct": progress_pct,
        "monthly_required": monthly_required,
        "daily_required": daily_required,
        "days_left": days_left,
        "is_completed": gap <= 0,
    }


def _period_bounds(budget_period: str, today: date, next_income_date: date | None) -> tuple[date, date]:
    """Determine forecast window [start, end] from budget period and next income date."""
    if budget_period == "weekly":
        days_until_sunday = 6 - today.weekday()
        end = today + timedelta(days=max(1, days_until_sunday))
        return today, end
    if budget_period == "payday" and next_income_date and next_income_date > today:
        return today, next_income_date
    # Default monthly: end of current month
    if today.month == 12:
        next_month = date(today.year + 1, 1, 1)
    else:
        next_month = date(today.year, today.month + 1, 1)
    return today, next_month - timedelta(days=1)


def _category_window_start(budget_period: str, today: date, next_income_date: date | None) -> date:
    """First day of the active budget period, used for per-category spend totals."""
    if budget_period == "weekly":
        return today - timedelta(days=today.weekday())
    if budget_period == "payday" and next_income_date and next_income_date > today:
        return next_income_date - timedelta(days=30)
    return today.replace(day=1)


def _check_daily_cashflow_sequence(
    start_balance: float,
    start_date: date,
    end_date: date,
    scheduled_incomes: list[dict[str, Any]],
    essential_expenses: list[dict[str, Any]],
    avg_daily_discretionary: float,
) -> dict[str, Any]:
    """Check day-by-day cashflow order to catch mid-period shortfalls."""
    running = start_balance
    min_balance = start_balance
    min_balance_date = start_date.isoformat()
    first_shortfall_date: str | None = None
    timeline: list[dict[str, Any]] = []

    income_by_date: dict[str, float] = {}
    for inc in scheduled_incomes:
        d = inc.get("date", "")
        income_by_date[d] = income_by_date.get(d, 0.0) + float(inc.get("amount", 0))

    expense_by_date: dict[str, float] = {}
    for exp in essential_expenses:
        d = exp.get("date", "")
        expense_by_date[d] = expense_by_date.get(d, 0.0) + float(exp.get("amount", 0))

    total_days = max(1, (end_date - start_date).days + 1)
    for offset in range(total_days):
        cur = start_date + timedelta(days=offset)
        cur_str = cur.isoformat()
        day_inc = income_by_date.get(cur_str, 0.0)
        day_exp = expense_by_date.get(cur_str, 0.0)
        # Apply scheduled income & essential bills first, then estimated daily discretionary
        running = running + day_inc - day_exp - avg_daily_discretionary
        if running < min_balance:
            min_balance = running
            min_balance_date = cur_str
        if running < 0 and first_shortfall_date is None:
            first_shortfall_date = cur_str
        timeline.append(
            {
                "date": cur_str,
                "income": round_currency(day_inc),
                "essential_expense": round_currency(day_exp),
                "projected_balance": round_currency(running),
            }
        )

    return {
        "min_projected_balance": round_currency(min_balance),
        "min_balance_date": min_balance_date,
        "first_shortfall_date": first_shortfall_date,
        "has_mid_period_gap": first_shortfall_date is not None,
        "timeline": timeline,
    }


_PERIOD_LABELS = {"monthly": "本月", "weekly": "本週", "payday": "本期"}
_PERIOD_END_WORDS = {"monthly": "月底", "weekly": "週末", "payday": "下次入帳日"}


def _effective_period_type(budget_period: str, today: date, next_income_date: date | None) -> str:
    """Mirror the fallbacks in _period_bounds so labels match the window actually used."""
    if budget_period == "weekly":
        return "weekly"
    if budget_period == "payday" and next_income_date and next_income_date > today:
        return "payday"
    return "monthly"


def _determine_weather(
    free_budget: float,
    daily_budget: float,
    has_mid_period_gap: bool,
    recent_daily_avg_spend: float,
    missing_fields: list[str],
    period_type: str = "monthly",
) -> tuple[str, str, str]:
    """Return (weather_code, label, summary) without judgmental language."""
    label_prefix = _PERIOD_LABELS.get(period_type, "本月")
    end_word = _PERIOD_END_WORDS.get(period_type, "月底")
    if missing_fields:
        return (
            "cloudy",
            "資料待補充",
            f"還缺少「{'、'.join(missing_fields)}」，補齊後預報會更精準。",
        )
    if free_budget < 0 or has_mid_period_gap:
        return (
            "rainy",
            f"{label_prefix}雨天｜資金吃緊",
            "近期必要支出或目標預留較多，建議先放慢非必要消費步調。",
        )
    if daily_budget > 0 and recent_daily_avg_spend > daily_budget * 1.15:
        return (
            "cloudy",
            f"{label_prefix}多雲｜留意花費",
            "最近 7 天平均花費略高於每日可花額度，稍微節制就能回到晴天。",
        )
    return (
        "sunny",
        f"{label_prefix}晴天｜資金寬裕",
        f"照目前步調，撐到{end_word}沒問題，可以安心花。",
    )


def compute_forecast(state: dict[str, Any], mode: str | None = None, today: date | None = None) -> dict[str, Any]:
    """Compute Financial Forecast (F05) across Daily, Travel, Goal, and My AI modes.

    Core formula: B = A + I - E - G
      A: available_balance
      I: confirmed expected income within forecast window
      E: unpaid essential expenses within window
      G: reserved goal funds
      B: remaining free-to-spend budget
    """
    today = today or date.today()
    profile = state.get("profile", {})
    budgets = state.get("budgets", {})
    transactions = state.get("transactions", [])
    goals = state.get("goals", [])
    active_mode = mode or state.get("active_mode", "daily")

    # Travel mode has its own dedicated trip window and currency, sharing the same ledger
    if active_mode == "travel":
        return _compute_travel_forecast(state, today)

    available_balance = profile.get("available_balance")
    expected_income_val = profile.get("expected_income")
    next_income_str = profile.get("next_income_date")
    budget_period = profile.get("budget_period", "monthly")

    missing_fields: list[str] = []
    if available_balance is None:
        missing_fields.append("可動用資金")
    if not next_income_str and expected_income_val:
        missing_fields.append("下次入帳日")

    A = float(available_balance or 0.0)
    next_income_date = parse_iso_date(next_income_str) if next_income_str else None
    start_date, end_date = _period_bounds(budget_period, today, next_income_date)
    remaining_days = max(1, (end_date - today).days + 1)
    period_type = _effective_period_type(budget_period, today, next_income_date)

    # Confirmed expected income within [today, end_date]
    scheduled_incomes: list[dict[str, Any]] = []
    I = 0.0
    if expected_income_val and next_income_date and today <= next_income_date <= end_date:
        inc_amt = float(expected_income_val)
        I += inc_amt
        scheduled_incomes.append({"date": next_income_date.isoformat(), "amount": inc_amt, "label": "預計入帳"})

    # Unpaid essential expenses (explicitly stored, never guessed)
    essential_items = budgets.get("essential_expenses", [])
    unpaid_essentials = [
        item
        for item in essential_items
        if not item.get("paid", False)
        and start_date <= parse_iso_date(item.get("date"), today) <= end_date
    ]
    E = sum(float(item.get("amount", 0)) for item in unpaid_essentials)

    # Active goal monthly/period reserve G
    active_goals = [compute_goal_metrics(g, today) for g in goals if g.get("status", "active") == "active"]
    G = sum(float(g.get("monthly_required", 0)) for g in active_goals)
    # Also include piggy bank virtual allocation if set
    piggy_bank_balance = float(budgets.get("piggy_bank_balance", 0.0))

    # Core deterministic formula: B = A + I - E - G
    B = A + I - E - G

    # Today's spent in non-travel mode (shared ledger filtered by today)
    today_str = today.isoformat()
    today_spent = sum(
        float(tx.get("amount", 0))
        for tx in transactions
        if tx.get("type") == "expense"
        and tx.get("mode") != "travel"
        and str(tx.get("timestamp", "")).startswith(today_str)
    )
    # A is already reduced by today's logged expenses, so add them back before splitting
    # the budget across days; otherwise today's spend is subtracted twice from today_remaining.
    B_today_base = B + today_spent
    daily_available = round_currency(B_today_base / remaining_days) if B_today_base > 0 else 0
    today_remaining = round_currency(daily_available - today_spent)

    # Recent 7-day average daily spend (excluding today if partial, or including all 7 days)
    seven_days_ago = (today - timedelta(days=6)).isoformat()
    recent_expenses = [
        float(tx.get("amount", 0))
        for tx in transactions
        if tx.get("type") == "expense"
        and tx.get("mode") != "travel"
        and str(tx.get("timestamp", ""))[:10] >= seven_days_ago
    ]
    recent_daily_avg = (sum(recent_expenses) / 7.0) if recent_expenses else 0.0

    # Day-by-day cashflow check
    cashflow_check = _check_daily_cashflow_sequence(
        start_balance=A,
        start_date=today,
        end_date=end_date,
        scheduled_incomes=scheduled_incomes,
        essential_expenses=unpaid_essentials,
        avg_daily_discretionary=recent_daily_avg,
    )

    weather, weather_label, weather_summary = _determine_weather(
        free_budget=B,
        daily_budget=daily_available,
        has_mid_period_gap=cashflow_check["has_mid_period_gap"],
        recent_daily_avg_spend=recent_daily_avg,
        missing_fields=missing_fields,
        period_type=period_type,
    )

    # Live average per remaining day (includes today). Unlike daily_available_budget, this
    # drops as soon as an expense is logged, because B already reflects today's spending.
    avg_daily_spendable = round_currency(B / remaining_days) if B > 0 else 0

    # Proactive mascot feedback messages
    proactive_tips = _build_proactive_tips(
        today=today,
        today_remaining=today_remaining,
        next_income_date=next_income_date,
        expected_income_val=float(expected_income_val or 0),
        active_goals=active_goals,
        free_budget=B,
        recent_daily_avg=recent_daily_avg,
        daily_available=daily_available,
        missing_fields=missing_fields,
        transactions=transactions,
    )

    # Category spend breakdown for current period
    category_totals: dict[str, int] = {}
    cat_start = _category_window_start(budget_period, today, next_income_date).isoformat()
    cat_end = end_date.isoformat()
    for tx in transactions:
        if (
            tx.get("type") == "expense"
            and tx.get("mode") != "travel"
            and cat_start <= str(tx.get("timestamp", ""))[:10] <= cat_end
        ):
            cat = tx.get("category") or "其他"
            category_totals[cat] = category_totals.get(cat, 0) + round_currency(float(tx.get("amount", 0)))

    return {
        "mode": active_mode,
        "currency": "TWD",
        "period_type": period_type,
        "period_label": _PERIOD_LABELS[period_type],
        "period_start": start_date.isoformat(),
        "period_end": end_date.isoformat(),
        "remaining_days": remaining_days,
        "avg_daily_spendable": avg_daily_spendable,
        "formula": {
            "A_available_balance": round_currency(A),
            "I_confirmed_income": round_currency(I),
            "E_unpaid_essentials": round_currency(E),
            "G_goal_reserve": round_currency(G),
            "B_free_budget": round_currency(B),
        },
        "daily_available_budget": daily_available,
        "today_spent": round_currency(today_spent),
        "today_remaining_budget": today_remaining,
        "recent_daily_avg_spend": round_currency(recent_daily_avg),
        "piggy_bank_balance": round_currency(piggy_bank_balance),
        "next_income_date": next_income_str,
        "expected_income": round_currency(float(expected_income_val or 0)),
        "weather": weather,
        "weather_label": weather_label,
        "weather_summary": weather_summary,
        "missing_fields": missing_fields,
        "cashflow_check": cashflow_check,
        "goals": active_goals,
        "category_totals": category_totals,
        "proactive_tips": proactive_tips,
    }


def _compute_travel_forecast(state: dict[str, Any], today: date) -> dict[str, Any]:
    """Compute Travel Mode forecast from the shared transaction ledger."""
    budgets = state.get("budgets", {})
    travel = budgets.get("travel", {})
    transactions = state.get("transactions", [])

    total_budget = float(travel.get("budget_amount", 30000))
    currency = travel.get("currency", "JPY")
    start_d = parse_iso_date(travel.get("start_date"), today)
    end_d = parse_iso_date(travel.get("end_date"), today + timedelta(days=4))
    if end_d < start_d:
        end_d = start_d

    total_days = max(1, (end_d - start_d).days + 1)
    remaining_days = max(1, (end_d - max(today, start_d)).days + 1) if today <= end_d else 0

    travel_spent = sum(
        float(tx.get("amount", 0))
        for tx in transactions
        if tx.get("type") == "expense"
        and tx.get("mode") == "travel"
        and str(tx.get("timestamp", ""))[:10] >= start_d.isoformat()  # only this trip's spending
    )
    remaining_budget = total_budget - travel_spent

    today_str = today.isoformat()
    today_spent = sum(
        float(tx.get("amount", 0))
        for tx in transactions
        if tx.get("type") == "expense"
        and tx.get("mode") == "travel"
        and str(tx.get("timestamp", "")).startswith(today_str)
    )
    # travel_spent already includes today's spend; add it back so today_remaining is not double-counted
    daily_allowance = round_currency(max(0.0, remaining_budget + today_spent) / max(1, remaining_days))

    if remaining_budget < 0:
        weather, label, summary = ("rainy", "雨天｜旅費超支", "目前旅費已超過設定上限，建議調整後續行程花費。")
    elif remaining_days > 0 and travel_spent > total_budget * 0.8 and remaining_days > total_days * 0.4:
        weather, label, summary = ("cloudy", "多雲｜留意花費", "旅費消耗速度比預期快一些，可以稍微控制每日額度。")
    else:
        weather, label, summary = ("sunny", "晴天｜旅費充裕", f"剩下的 {remaining_days} 天，每天還有 {currency} {daily_allowance:,} 可以使用。")

    return {
        "mode": "travel",
        "period_type": "travel",
        "period_label": "",
        "avg_daily_spendable": round_currency(remaining_budget / remaining_days) if remaining_budget > 0 and remaining_days > 0 else 0,
        "currency": currency,
        "destination": travel.get("destination", "日本旅行"),
        "period_start": start_d.isoformat(),
        "period_end": end_d.isoformat(),
        "total_days": total_days,
        "remaining_days": remaining_days,
        "formula": {
            "A_available_balance": round_currency(total_budget),
            "I_confirmed_income": 0,
            "E_unpaid_essentials": round_currency(travel_spent),
            "G_goal_reserve": 0,
            "B_free_budget": round_currency(remaining_budget),
        },
        "travel_budget_total": round_currency(total_budget),
        "travel_spent": round_currency(travel_spent),
        "daily_available_budget": daily_allowance,
        "today_spent": round_currency(today_spent),
        "today_remaining_budget": round_currency(daily_allowance - today_spent),
        "weather": weather,
        "weather_label": label,
        "weather_summary": summary,
        "missing_fields": [],
        "proactive_tips": [
            {
                "trigger": "travel_daily",
                "message": f"{travel.get('destination', '旅行')}模式進行中：剩餘 {remaining_days} 天，今日旅費額度為 {currency} {daily_allowance:,}。",
            }
        ],
    }


def _build_proactive_tips(
    today: date,
    today_remaining: int,
    next_income_date: date | None,
    expected_income_val: float,
    active_goals: list[dict[str, Any]],
    free_budget: float,
    recent_daily_avg: float,
    daily_available: int,
    missing_fields: list[str],
    transactions: list[dict[str, Any]],
) -> list[dict[str, str]]:
    """Generate deterministic, non-judgmental proactive feedback cards."""
    tips: list[dict[str, str]] = []
    if missing_fields:
        tips.append(
            {
                "trigger": "missing_data",
                "message": f"我還沒有收到你的「{'、'.join(missing_fields)}」，補上這個資訊，就能讓預報更完整。",
            }
        )
    tips.append(
        {
            "trigger": "daily_morning",
            "message": f"今天預計還有 NT$ {max(0, today_remaining):,} 可以自由使用。",
        }
    )
    if next_income_date and 0 <= (next_income_date - today).days <= 3 and expected_income_val > 0:
        days_to_inc = (next_income_date - today).days
        when = "今天" if days_to_inc == 0 else f"{days_to_inc} 天後"
        tips.append(
            {
                "trigger": "upcoming_income",
                "message": f"{when}預計收到 NT$ {round_currency(expected_income_val):,}，要一起看看下週預算嗎？",
            }
        )
    if daily_available > 0 and recent_daily_avg > daily_available * 1.15:
        food_total = sum(
            float(tx.get("amount", 0))
            for tx in transactions
            if tx.get("type") == "expense" and "飲" in str(tx.get("category", "")) or "吃" in str(tx.get("category", ""))
        )
        if food_total > 0:
            tips.append(
                {
                    "trigger": "spending_increase",
                    "message": "最近飲食支出比較多，是生活安排有改變嗎？",
                }
            )
    for g in active_goals:
        if 75.0 <= g["progress_pct"] < 100.0:
            tips.append(
                {
                    "trigger": "near_goal",
                    "message": f"你的「{g['goal_name']}」計畫已完成 {g['progress_pct']}%！",
                }
            )
    if free_budget < 0:
        tips.append(
            {
                "trigger": "shortfall",
                "message": f"如果維持目前的花費速度，期末可能會少 NT$ {abs(round_currency(free_budget)):,}。要不要看看不同的安排？",
            }
        )
    return tips


def compute_reviews(state: dict[str, Any], today: date | None = None) -> dict[str, Any]:
    """Compute Daily, Weekly, and Monthly Review summaries (F09)."""
    today = today or date.today()
    transactions = [t for t in state.get("transactions", []) if t.get("mode") != "travel"]  # travel has its own ledger view
    goals = state.get("goals", [])
    forecast = compute_forecast(state, mode="daily", today=today)

    today_str = today.isoformat()
    week_start = (today - timedelta(days=6)).isoformat()
    month_prefix = today.strftime("%Y-%m")

    def _summarize(tx_list: list[dict[str, Any]]) -> dict[str, Any]:
        income = sum(float(t.get("amount", 0)) for t in tx_list if t.get("type") == "income")
        expense = sum(float(t.get("amount", 0)) for t in tx_list if t.get("type") == "expense")
        by_cat: dict[str, int] = {}
        for t in tx_list:
            if t.get("type") == "expense":
                cat = t.get("category") or "其他"
                by_cat[cat] = by_cat.get(cat, 0) + round_currency(float(t.get("amount", 0)))
        top_cat = max(by_cat.items(), key=lambda kv: kv[1])[0] if by_cat else None
        return {
            "total_income": round_currency(income),
            "total_expense": round_currency(expense),
            "net": round_currency(income - expense),
            "count": len(tx_list),
            "by_category": by_cat,
            "top_category": top_cat,
        }

    daily_tx = [t for t in transactions if str(t.get("timestamp", "")).startswith(today_str)]
    weekly_tx = [t for t in transactions if str(t.get("timestamp", ""))[:10] >= week_start]
    monthly_tx = [t for t in transactions if str(t.get("timestamp", "")).startswith(month_prefix)]

    daily_summary = _summarize(daily_tx)
    daily_summary["today_remaining_budget"] = forecast["today_remaining_budget"]
    daily_summary["daily_available_budget"] = forecast["daily_available_budget"]

    weekly_summary = _summarize(weekly_tx)
    monthly_summary = _summarize(monthly_tx)
    monthly_summary["goals"] = [compute_goal_metrics(g, today) for g in goals]
    monthly_summary["piggy_bank_balance"] = forecast["piggy_bank_balance"]

    return {
        "date": today_str,
        "daily": daily_summary,
        "weekly": weekly_summary,
        "monthly": monthly_summary,
    }
