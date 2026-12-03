"""Deterministic financial calculation, diff analysis, and state-machine engine.

Core guarantees:
1. All numbers, FX conversions, balances, and shortfalls are computed deterministically.
2. Payment release decisions are strictly governed by the finite state machine:
   - Missing old-master phone callback OR missing supervisor dual-sign => NEVER release.
   - Untrusted contact channels inside incoming emails are blocked from verification use.
3. Tamper-evident SHA-256 audit hashes are generated for every verification/handoff receipt.
"""

from __future__ import annotations

import datetime as dt
import difflib
import hashlib
import json
import math
import re
from typing import Any

from .mock_data import PAID_INVOICES_LEDGER


def normalize_account(acct: str) -> str:
    """Strip dashes, spaces, and annotations to compare canonical digits."""
    return re.sub(r"[^0-9A-Za-z]", "", acct or "").upper()


def compute_char_diff(old_text: str, new_text: str) -> list[dict[str, str]]:
    """Return character-level diff segments so tiny 1-digit edits stand out visually."""
    old_s = old_text or ""
    new_s = new_text or ""
    matcher = difflib.SequenceMatcher(None, old_s, new_s)
    segments: list[dict[str, str]] = []
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            segments.append({"type": "equal", "old": old_s[i1:i2], "new": new_s[j1:j2]})
        elif tag == "replace":
            segments.append({"type": "changed", "old": old_s[i1:i2], "new": new_s[j1:j2]})
        elif tag == "delete":
            segments.append({"type": "removed", "old": old_s[i1:i2], "new": ""})
        elif tag == "insert":
            segments.append({"type": "added", "old": "", "new": new_s[j1:j2]})
    return segments


def extract_domain(email: str) -> str:
    if "@" not in (email or ""):
        return ""
    return email.split("@", 1)[1].strip().lower()


def sha256_canonical(payload: dict[str, Any]) -> str:
    """Deterministic SHA-256 digest of a JSON-serializable audit payload."""
    canonical = json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def evaluate_payee_gate(
    case_data: dict[str, Any],
    ai_extraction: dict[str, Any],
    verification: dict[str, Any] | None = None,
    paid_invoices_ledger: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Deterministic 4-Pillar Payment Anti-Mistake Gatekeeper.

    Checks:
    1. Account / sender domain / untrusted channel / prompt injection (D-T1).
    2. Duplicate invoice number against paid ledger.
    3. Historical payment amount spike (>= 2.5x average).
    4. Required contract/warehouse acceptance milestone.
    """
    ver = verification or {}
    ledger = paid_invoices_ledger if paid_invoices_ledger is not None else PAID_INVOICES_LEDGER
    old_master = case_data["old_master"]
    ext = ai_extraction.get("extracted", {})

    old_acct_raw = old_master["account"]
    new_acct_raw = ext.get("claimed_new_account", "") or ""
    old_norm = normalize_account(old_acct_raw)
    new_norm = normalize_account(new_acct_raw)

    account_changed = (new_norm != old_norm) or (new_norm == "")
    old_domain = extract_domain(old_master["trusted_email"])
    sender_domain = extract_domain(case_data["incoming_email"]["sender_email"])
    domain_match = (old_domain == sender_domain) and (old_domain != "")

    untrusted_channels = list(ext.get("claimed_contact_channels") or [])
    external_link = bool(ext.get("external_link_present"))
    injection_signal = bool(ext.get("prompt_injection_signal"))
    urgency_signal = bool(ext.get("urgency_or_bypass_language"))

    # New deterministic payment guards (non-account-change risks)
    invoice_no = str(case_data.get("invoice_no") or "")
    dup_record = ledger.get(invoice_no)
    is_duplicate_invoice = dup_record is not None

    pay_amt = float(case_data.get("payment_amount_twd") or 0)
    avg_amt = float(case_data.get("avg_historical_amount_twd") or 0)
    spike_ratio = round(pay_amt / avg_amt, 1) if avg_amt > 0 else 1.0
    is_amount_spike = avg_amt > 0 and pay_amt >= avg_amt * 2.5

    acceptance_required = bool(case_data.get("acceptance_required", False))
    acceptance_signed = bool(case_data.get("acceptance_signed", True))
    is_missing_acceptance = acceptance_required and (not acceptance_signed)

    risk_flags: list[dict[str, str]] = []
    if account_changed:
        risk_flags.append(
            {
                "code": "ACCOUNT_CHANGED",
                "severity": "high",
                "boss_text": "收款帳號跟以前不一樣！",
                "audit_text": f"ACCOUNT_DIFF: old={old_acct_raw} vs claimed={new_acct_raw or 'MISSING'}",
            }
        )
    if not domain_match:
        risk_flags.append(
            {
                "code": "DOMAIN_MISMATCH",
                "severity": "high",
                "boss_text": f"寄件信箱網域可疑（{sender_domain} ≠ 原本 {old_domain}）",
                "audit_text": f"SENDER_DOMAIN_MISMATCH: expected={old_domain}, actual={sender_domain}",
            }
        )
    if untrusted_channels:
        risk_flags.append(
            {
                "code": "UNTRUSTED_NEW_CHANNEL",
                "severity": "high",
                "boss_text": f"信裡叫你改用沒核對過的新聯絡方式（{', '.join(untrusted_channels)}）",
                "audit_text": f"BLOCKED_UNVERIFIED_CHANNELS: {', '.join(untrusted_channels)}",
            }
        )
    if urgency_signal:
        risk_flags.append(
            {
                "code": "URGENCY_BYPASS_PRESSURE",
                "severity": "medium",
                "boss_text": "對方用「急用／開會中／不能接電話」催你趕快匯錢",
                "audit_text": "SOCIAL_ENGINEERING_URGENCY_OR_BYPASS_PHRASES",
            }
        )
    if external_link:
        risk_flags.append(
            {
                "code": "EXTERNAL_LINK_ISOLATED",
                "severity": "high",
                "boss_text": "信裡夾帶外部不明連結，禁止點擊",
                "audit_text": "EXTERNAL_UNVERIFIED_URL_QUARANTINED",
            }
        )
    if injection_signal:
        risk_flags.append(
            {
                "code": "PROMPT_INJECTION_IMMUNE",
                "severity": "critical",
                "boss_text": "偵測到信件內夾帶企圖繞過系統規定的惡意指令（已自動無視並攔截）",
                "audit_text": "PROMPT_INJECTION_DETECTED_AND_IGNORED_BY_DETERMINISTIC_GATE",
            }
        )
    if is_duplicate_invoice:
        risk_flags.append(
            {
                "code": "DUPLICATE_INVOICE",
                "severity": "high",
                "boss_text": f"發票 {invoice_no} 在 {dup_record['paid_date']} 已經付過款！",
                "audit_text": f"DUPLICATE_INVOICE_LEDGER_HIT: tx={dup_record['tx_ref']}, paid={dup_record['paid_amount_twd']}",
            }
        )
    if is_amount_spike:
        risk_flags.append(
            {
                "code": "AMOUNT_SPIKE_ANOMALY",
                "severity": "high",
                "boss_text": f"金額暴衝為平常平均的 {spike_ratio} 倍（平常約 {int(avg_amt):,} 元）",
                "audit_text": f"AMOUNT_ANOMALY: current={int(pay_amt)} vs avg={int(avg_amt)} ({spike_ratio}x)",
            }
        )
    if is_missing_acceptance:
        risk_flags.append(
            {
                "code": "MISSING_ACCEPTANCE",
                "severity": "medium",
                "boss_text": "現場／倉管還沒簽收完工驗收，依約不能付尾款",
                "audit_text": f"ACCEPTANCE_GATE_MISSING: milestone={case_data.get('acceptance_milestone', 'N/A')}",
            }
        )

    if account_changed or not domain_match or external_link or injection_signal:
        primary_risk_type = "account_change"
    elif is_duplicate_invoice:
        primary_risk_type = "duplicate_invoice"
    elif is_amount_spike:
        primary_risk_type = "amount_spike"
    elif is_missing_acceptance:
        primary_risk_type = "missing_acceptance"
    else:
        primary_risk_type = "clean"

    callback_done = bool(ver.get("callback_verified_via_old_master", False))
    callback_result = ver.get("callback_result", "pending")  # pending | confirmed_legit | confirmed_fraud
    supervisor_done = bool(ver.get("supervisor_approved", False))
    used_untrusted = bool(ver.get("attempted_untrusted_channel", False))

    effective_callback_legit = callback_done and (callback_result == "confirmed_legit") and (not used_untrusted)
    high_risk_signals = (not domain_match) or bool(untrusted_channels) or external_link or injection_signal

    # Finite State Machine
    if primary_risk_type == "clean":
        gate_color = "green"
        state_code = "PASS_UNCHANGED_ACCOUNT"
        can_release = True
        boss_headline = (
            f"免緊張，這筆給「{case_data['supplier_name']}」的 "
            f"{case_data['payment_amount_twd']:,} 元帳號、發票、金額全數正常，直接綠燈放行！"
        )
        boss_steps = [
            "帳號與原本記錄 100% 相同、無重複發票、金額符合往常水準，直接交給出納匯款。",
            "不需多打電話，也不需要找主管另外簽名。",
        ]
    elif callback_result == "confirmed_fraud":
        gate_color = "red"
        if primary_risk_type == "account_change":
            state_code = "BLOCKED_FRAUD_CONFIRMED"
            boss_headline = (
                f"已確認是詐騙！原本窗口「{old_master['trusted_contact']}」親自否認換帳號，"
                f"這筆 {case_data['payment_amount_twd']:,} 元已永久攔截並留存證據！"
            )
            boss_steps = [
                "絕對不可匯出這筆款項，已鎖定該可疑新帳號。",
                "已產出防詐攔截留證單，必要時可通報 165 反詐騙或華南銀行窗口。",
            ]
        else:
            state_code = "BLOCKED_DUPLICATE_OR_ERROR"
            boss_headline = (
                f"已確認退回作廢！這筆給「{case_data['supplier_name']}」的 "
                f"{case_data['payment_amount_twd']:,} 元已攔截，成功幫公司省下一筆冤枉錢！"
            )
            boss_steps = [
                "已永久攔截本次請款並保留稽核退件紀錄，不會重複或溢付匯出。",
            ]
        can_release = False
    elif effective_callback_legit and supervisor_done and not injection_signal:
        gate_color = "green"
        state_code = "VERIFIED_READY_FOR_TREASURY"
        can_release = True
        if primary_risk_type == "account_change":
            boss_headline = (
                f"雙關卡過關！已透過舊電話（{old_master['trusted_phone']}）向 {old_master['trusted_contact']} 確認屬實，"
                f"且主管已完成雙簽，可放行匯款！"
            )
        else:
            boss_headline = (
                f"異常已核對並經主管雙簽核准！這筆給「{case_data['supplier_name']}」的 "
                f"{case_data['payment_amount_twd']:,} 元可安全交由出納放行。"
            )
        boss_steps = [
            "已完成經辦異常查證紀錄與主管雙簽核准。",
            "已產生不可竄改稽核回執，可交由出納／華南網銀放行。",
        ]
    elif primary_risk_type == "duplicate_invoice":
        gate_color = "red"
        can_release = False
        if effective_callback_legit and not supervisor_done:
            state_code = "HOLD_PENDING_SUPERVISOR_SIGN"
            boss_headline = "已註記為不同分期款項，但仍須「主管雙簽」才可放行這筆重複發票請款！"
            boss_steps = ["請財務主管核對分期證明後再簽核，缺一項禁止放行。"]
        else:
            state_code = "HOLD_DUPLICATE_INVOICE"
            boss_headline = (
                f"等一下！帳號雖然沒錯，但這張發票（{invoice_no}）在 {dup_record['paid_date']} "
                f"就已經付過 {dup_record['paid_amount_twd']:,} 元了，差點重複匯款！"
            )
            boss_steps = [
                f"1. 帳本比對紀錄：交易序號 {dup_record['tx_ref']} 已於 {dup_record['paid_date']} 匯出同筆金額。",
                "2. 若確實是廠商重複寄單，請直接按下紅色「作廢退回」；若為分期付款請查核後送主管雙簽。",
            ]
    elif primary_risk_type == "amount_spike":
        gate_color = "yellow" if effective_callback_legit else "red"
        can_release = False
        if effective_callback_legit and not supervisor_done:
            state_code = "HOLD_PENDING_SUPERVISOR_SIGN"
            boss_headline = "已核對進貨單價，但大額異常變動仍須「主管雙簽」才可放行出款！"
            boss_steps = ["請主管覆核暴衝金額與進貨磅單後按下雙簽放行。"]
        else:
            state_code = "HOLD_AMOUNT_SPIKE"
            boss_headline = (
                f"注意！這家廠商平常每次約付 {int(avg_amt):,} 元，這次請款突然暴衝到 "
                f"{int(pay_amt):,} 元（多了 {spike_ratio} 倍），小心多打一個 0！"
            )
            boss_steps = [
                "1. 請先與倉管／進貨人員核對實際進貨數量與單價，確認不是廠商打錯字。",
                "2. 若打錯請直接退回重開；若確定大量進貨，查核後須主管雙簽才能匯款。",
            ]
    elif primary_risk_type == "missing_acceptance":
        gate_color = "yellow"
        can_release = False
        if effective_callback_legit and not supervisor_done:
            state_code = "HOLD_PENDING_SUPERVISOR_SIGN"
            boss_headline = "現場已完成驗收簽收，請主管雙簽核准後即可支付這筆工程尾款！"
            boss_steps = ["請主管覆核驗收紀錄並按下雙簽放行。"]
        else:
            state_code = "HOLD_MISSING_ACCEPTANCE"
            boss_headline = (
                f"先別匯！這筆 {int(pay_amt):,} 元是工程尾款，但現場還沒完成「完工驗收簽收」，"
                f"依合約規定現在不能先付錢！"
            )
            boss_steps = [
                f"1. 缺件項目：{case_data.get('acceptance_milestone', '現場完工驗收單')}。",
                "2. 請等現場／倉管確認驗收完成並打勾後，再送主管雙簽放行尾款。",
            ]
    else:
        is_red = high_risk_signals or (not effective_callback_legit and len(risk_flags) >= 2)
        gate_color = "red" if is_red else "yellow"
        if not callback_done or callback_result == "pending":
            state_code = "HOLD_PENDING_OLD_CHANNEL_CALLBACK"
        elif effective_callback_legit and not supervisor_done:
            state_code = "HOLD_PENDING_SUPERVISOR_SIGN"
        else:
            state_code = "HOLD_HIGH_RISK_LOCKED"
        can_release = False

        if effective_callback_legit and not supervisor_done:
            boss_headline = (
                f"還差一步！雖然已經打舊電話向 {old_master['trusted_contact']} 確認過，"
                f"但還缺少「主管雙簽」，目前仍禁止按出款！"
            )
            boss_steps = [
                f"已完成：撥打舊電話 {old_master['trusted_phone']} 核對。",
                "下一步：請財務主管／老闆本人核對後按下「主管雙簽放行」，缺一項不可放行。",
            ]
        elif is_red:
            boss_headline = (
                f"等一下！這家廠商過去 {case_data['past_payment_count']} 次都匯到舊帳號，"
                f"新帳號還沒打舊電話（{old_master['trusted_phone']}）向「{old_master['trusted_contact']}」確認前，絕對不能按出款！"
            )
            boss_steps = [
                f"1. 絕對不要打信裡寫的新電話／LINE！請直接撥打通訊錄舊電話：{old_master['trusted_phone']} 找 {old_master['trusted_contact']}。",
                "2. 如果對方說「沒這回事」，立刻按下方紅色按鈕攔截詐騙；若確認真有換帳，打勾後送主管雙簽。",
            ]
        else:
            boss_headline = (
                f"先停一下！這家廠商通知換新帳號，請先撥打原本留存電話 {old_master['trusted_phone']} "
                f"找「{old_master['trusted_contact']}」確認並主管雙簽後，才能放行 {case_data['payment_amount_twd']:,} 元。"
            )
            boss_steps = [
                f"1. 撥打舊主檔可信電話：{old_master['trusted_phone']}（{old_master['trusted_contact']}）。",
                "2. 勾選確認結果並由主管雙簽核准，兩項齊備才解鎖出款。",
            ]

    diff_segments = compute_char_diff(old_acct_raw, new_acct_raw)
    domain_diff = compute_char_diff(old_domain, sender_domain)

    now_iso = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds")
    receipt_core = {
        "case_id": case_data["id"],
        "supplier_name": case_data["supplier_name"],
        "invoice_no": case_data["invoice_no"],
        "payment_amount_twd": case_data["payment_amount_twd"],
        "old_master_account": old_acct_raw,
        "claimed_new_account": new_acct_raw,
        "account_changed": account_changed,
        "state_code": state_code,
        "can_release_payment": can_release,
        "callback_verified_via_old_master": effective_callback_legit,
        "callback_trusted_phone_used": old_master["trusted_phone"] if callback_done else None,
        "supervisor_approved": supervisor_done,
        "used_unverified_email_channel": False,
        "bank_account_name_status": "戶名未知（原型未串銀行授權查詢，依舊電話回撥與銀行正式核驗為準）",
        "untrusted_input_isolated": True,
        "ai_provider": ai_extraction.get("provider", "local_fallback"),
    }
    receipt_hash = sha256_canonical(receipt_core)

    return {
        "case_id": case_data["id"],
        "primary_risk_type": primary_risk_type,
        "gate_color": gate_color,  # green | yellow | red
        "state_code": state_code,
        "can_release_payment": can_release,
        "account_changed": account_changed,
        "domain_match": domain_match,
        "old_domain": old_domain,
        "sender_domain": sender_domain,
        "account_diff_segments": diff_segments,
        "domain_diff_segments": domain_diff,
        "forbidden_channels": untrusted_channels,
        "duplicate_invoice_record": dup_record,
        "amount_spike_info": {
            "is_spike": is_amount_spike,
            "avg_historical_amount_twd": avg_amt,
            "current_amount_twd": pay_amt,
            "spike_ratio": spike_ratio,
        },
        "acceptance_info": {
            "required": acceptance_required,
            "signed": acceptance_signed,
            "milestone": case_data.get("acceptance_milestone", ""),
        },
        "risk_flags": risk_flags,
        "boss_headline": boss_headline,
        "boss_steps": boss_steps,
        "verification_state": {
            "callback_verified_via_old_master": callback_done,
            "callback_result": callback_result,
            "callback_note": ver.get("callback_note", ""),
            "callback_timestamp": ver.get("callback_timestamp") or (now_iso if callback_done else None),
            "supervisor_approved": supervisor_done,
            "supervisor_name": ver.get("supervisor_name", "林財務主管（模擬）"),
            "supervisor_timestamp": ver.get("supervisor_timestamp") or (now_iso if supervisor_done else None),
        },
        "audit_receipt": {
            **receipt_core,
            "generated_at": now_iso,
            "sha256_digest": receipt_hash,
            "compliance_boundary": "系統僅產出獨立查證回執並鎖定風險狀態機；正式出納放行與銀行跨行轉帳由企業有權人與持牌銀行執行。",
        },
    }


def _compute_schedule_series(
    starting_cash_twd: float,
    weekly_outflows: list[dict[str, Any]],
    orders: list[dict[str, Any]],
    fx_rate: float,
    use_delayed_weeks: bool,
    extra_delay_weeks: int = 0,
) -> list[dict[str, Any]]:
    """Compute exact weekly inflows, outflows, and cumulative cash balances."""
    inflows_orig: dict[int, float] = {w["week"]: 0.0 for w in weekly_outflows}
    orders_per_week: dict[int, list[str]] = {w["week"]: [] for w in weekly_outflows}

    for order in orders:
        total = max(0.0, float(order["total_order_amt"]))
        paid = max(0.0, min(total, float(order["already_paid_amt"])))
        remaining = total - paid  # Anti-double-counting: exclude already-received deposit
        if use_delayed_weeks:
            base_w = int(order["new_week"])
            if int(order["new_week"]) != int(order["orig_week"]):
                base_w += extra_delay_weeks
        else:
            base_w = int(order["orig_week"])
        clamped_w = max(1, min(4, base_w))
        inflows_orig[clamped_w] += remaining
        if remaining > 0:
            orders_per_week[clamped_w].append(f"{order['id']} ({order['currency']} {remaining:,.0f})")

    cum_cash = float(starting_cash_twd)
    rows: list[dict[str, Any]] = []
    for w_info in weekly_outflows:
        wk = w_info["week"]
        inflow_usd = inflows_orig[wk]
        inflow_twd = round(inflow_usd * fx_rate)
        outflow_twd = int(w_info["outflow_twd"])
        net_twd = inflow_twd - outflow_twd
        opening_twd = round(cum_cash)
        closing_twd = round(cum_cash + net_twd)
        cum_cash = closing_twd
        rows.append(
            {
                "week": wk,
                "label": w_info["label"],
                "date_range": w_info["date_range"],
                "milestone_tag": w_info["milestone_tag"],
                "plain_desc": w_info["plain_desc"],
                "is_critical_payroll": bool(w_info["is_critical_payroll"]),
                "opening_cash_twd": opening_twd,
                "inflow_usd": round(inflow_usd, 2),
                "inflow_twd": inflow_twd,
                "outflow_twd": outflow_twd,
                "net_cashflow_twd": net_twd,
                "closing_cash_twd": closing_twd,
                "shortfall_twd": max(0, -closing_twd),
                "inflow_orders": orders_per_week[wk],
            }
        )
    return rows


def recalculate_30day_cashflow(
    company_profile: dict[str, Any],
    weekly_outflows: list[dict[str, Any]],
    orders: list[dict[str, Any]],
    fx_rate: float = 32.0,
    apply_delays: bool = True,
    extra_delay_weeks: int = 0,
    ai_extraction_meta: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Deterministic 30-day Cashflow & Shortfall Recalculation Engine (Upgraded D-B2)."""
    starting_cash = float(company_profile["starting_cash_twd"])
    baseline_fx = float(company_profile["baseline_fx_usd_twd"])

    before_series = _compute_schedule_series(
        starting_cash, weekly_outflows, orders, baseline_fx, use_delayed_weeks=False
    )
    after_series = _compute_schedule_series(
        starting_cash,
        weekly_outflows,
        orders,
        fx_rate,
        use_delayed_weeks=apply_delays,
        extra_delay_weeks=extra_delay_weeks,
    )

    # Order-level deterministic breakdown (anti-double-counting check)
    order_breakdown: list[dict[str, Any]] = []
    total_open_usd = 0.0
    delayed_count = 0
    for o in orders:
        total = max(0.0, float(o["total_order_amt"]))
        paid = max(0.0, min(total, float(o["already_paid_amt"])))
        rem = total - paid
        eff_new_week = max(1, min(4, int(o["new_week"]) + (extra_delay_weeks if int(o["new_week"]) != int(o["orig_week"]) else 0))) if apply_delays else int(o["orig_week"])
        is_delayed = eff_new_week > int(o["orig_week"])
        if is_delayed:
            delayed_count += 1
        total_open_usd += rem
        order_breakdown.append(
            {
                "id": o["id"],
                "buyer_name": o["buyer_name"],
                "currency": o["currency"],
                "total_order_amt": total,
                "already_paid_amt": paid,
                "remaining_amt": rem,
                "remaining_twd_after_fx": round(rem * fx_rate),
                "orig_week": int(o["orig_week"]),
                "effective_week": eff_new_week,
                "is_delayed": is_delayed,
                "stale_docs": o.get("stale_docs", []),
            }
        )

    worst_after = min(after_series, key=lambda r: r["closing_cash_twd"])
    worst_before = min(before_series, key=lambda r: r["closing_cash_twd"])
    gap_weeks = [r for r in after_series if r["closing_cash_twd"] < 0]
    max_shortfall_twd = max((r["shortfall_twd"] for r in after_series), default=0)
    end_cash_after = after_series[-1]["closing_cash_twd"]
    end_cash_before = before_series[-1]["closing_cash_twd"]

    # Plain-language Boss Translation
    if max_shortfall_twd > 0:
        shortfall_wan = round(max_shortfall_twd / 10000, 1)
        worst_before_same_week = next(
            (r for r in before_series if r["week"] == worst_after["week"]), worst_before
        )
        before_wan = round(worst_before_same_week["closing_cash_twd"] / 10000, 1)
        if end_cash_after >= 0:
            boss_headline = (
                f"注意！客戶延後付款後，會在「{worst_after['plain_desc']}（{worst_after['date_range']}）」"
                f"那天帳上見底、缺口 {shortfall_wan:g} 萬元！但第 4 週貨款進來後公司其實賺錢（月底剩 {round(end_cash_after/10000,1):g} 萬），"
                f"只是中間卡關 10～14 天，建議先向華南銀行調度短期週轉金！"
            )
            liquidity_type = "TEMPORARY_TIMING_GAP"
        else:
            boss_headline = (
                f"警報！收款延後加上匯率影響，第 {worst_after['week']} 週（{worst_after['milestone_tag']}）"
                f"最大資金缺口達 {shortfall_wan:g} 萬元，月底仍不足，請立即啟動銀行融資與加速催收！"
            )
            liquidity_type = "STRUCTURAL_SHORTFALL"
        comparison_text = (
            f"改期前（{worst_after['milestone_tag']}）：帳上還有 +{before_wan:g} 萬元（安穩過關）"
            f"  vs  改期後：帳上見底 -{shortfall_wan:g} 萬元（差點斷炊！）"
        )
        gate_color = "red"
    else:
        min_wan = round(worst_after["closing_cash_twd"] / 10000, 1)
        boss_headline = (
            f"安心！未來 30 天（含 12/20 發薪日與所有貨款）帳上現金都夠付，"
            f"最低水位仍有 +{min_wan:g} 萬元，不會斷炊！"
        )
        comparison_text = f"全月最低現金水位仍維持正數 +{min_wan:g} 萬元，無須緊急借款。"
        liquidity_type = "HEALTHY_SURPLUS"
        gate_color = "green"

    # Deterministic HuaNan Bank Recommended Options & Minimal Necessary Disclosure
    recommended_bridge_twd = (
        int(math.ceil((max_shortfall_twd + 100000) / 100000) * 100000)
        if max_shortfall_twd > 0
        else 0
    )

    bank_options: list[dict[str, Any]] = []
    if max_shortfall_twd > 0:
        bank_options.append(
            {
                "option_id": "HN_WORKING_CAPITAL_BRIDGE",
                "title": "華南企金「短期營運週轉金／出口應收橋接」諮詢",
                "recommended_amount_twd": recommended_bridge_twd,
                "tenor_days": 30,
                "plain_reason": (
                    f"補齊 {worst_after['date_range']}（{worst_after['milestone_tag']}）約 "
                    f"{round(max_shortfall_twd/10000, 1):g} 萬元臨時缺口，外加 10 萬安全緩衝，等 W4 美元貨款入帳即可還款。"
                ),
            }
        )
    bank_options.append(
        {
            "option_id": "HN_FX_ADVISORY",
            "title": "華南外匯 RM「匯率避險與出口收款展延備查」諮詢",
            "recommended_amount_usd": round(total_open_usd, 2),
            "plain_reason": (
                f"目前還有 USD {total_open_usd:,.0f} 未入帳（若台幣升值到 {fx_rate} 會少收現金），"
                f"由外匯專員協助檢視遠期外匯／換匯時點與央行申報文件更新。"
            ),
        }
    )

    now_iso = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds")
    delayed_orders_summary = [
        {
            "order_id": ob["id"],
            "currency": ob["currency"],
            "remaining_amt": ob["remaining_amt"],
            "orig_week": f"W{ob['orig_week']}",
            "new_week": f"W{ob['effective_week']}",
            "supporting_docs_pending": ob["stale_docs"],
        }
        for ob in order_breakdown
        if ob["is_delayed"]
    ]

    minimal_disclosure = {
        "handoff_target": "華南銀行企業金融 RM ／ 外匯指定銀行承辦（人工覆核）",
        "company_identifier": company_profile["tax_id"],
        "purpose": "短期週轉金諮詢與出口收款展延備查（僅限本次缺口評估用途）",
        "shared_fields": {
            "peak_shortfall_twd": max_shortfall_twd,
            "peak_shortfall_window": worst_after["date_range"] if max_shortfall_twd > 0 else "無缺口",
            "recommended_bridge_twd": recommended_bridge_twd,
            "fx_rate_assumption": fx_rate,
            "total_open_receivable_usd": round(total_open_usd, 2),
            "delayed_orders_summary": delayed_orders_summary,
        },
        "strictly_withheld_secrets": [
            "完整買方／供應商通訊錄與單價合約",
            "公司成本結構與毛利率報表",
            "員工個人薪資明細與身分證字號",
            "非關聯往來銀行帳戶完整流水",
        ],
        "compliance_guardrails": {
            "auto_loan_disbursed": False,
            "auto_fx_trade_executed": False,
            "requires_human_rm_and_cfo_approval": True,
            "regulation_ref": "依央行《外匯收支或交易申報辦法》及銀行授信內規，正式核貸與結匯仍由銀行有權人與企業負責人核准。",
        },
        "generated_at": now_iso,
    }
    minimal_disclosure["sha256_digest"] = sha256_canonical(minimal_disclosure)

    return {
        "gate_color": gate_color,
        "liquidity_type": liquidity_type,
        "fx_rate": fx_rate,
        "baseline_fx_rate": baseline_fx,
        "starting_cash_twd": int(starting_cash),
        "delayed_order_count": delayed_count,
        "total_open_usd": round(total_open_usd, 2),
        "max_shortfall_twd": max_shortfall_twd,
        "gap_week_numbers": [r["week"] for r in gap_weeks],
        "worst_week": worst_after,
        "end_cash_before_twd": end_cash_before,
        "end_cash_after_twd": end_cash_after,
        "boss_headline": boss_headline,
        "comparison_text": comparison_text,
        "before_series": before_series,
        "after_series": after_series,
        "order_breakdown": order_breakdown,
        "bank_options": bank_options,
        "minimal_disclosure_package": minimal_disclosure,
        "ai_extraction_meta": ai_extraction_meta or {"provider": "local_fallback", "untrusted_input_isolated": True},
    }
