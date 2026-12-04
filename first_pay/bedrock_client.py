"""AWS Bedrock Converse API client + deterministic local fallback for First Pay V1.0.

AI Responsibility:
  - Understand natural language (expense drafts, goal drafts, preference extraction)
  - Propose dashboard widget/category configurations with transparent reasons
  - Explain deterministic forecast numbers in warm, non-judgmental language
AI NEVER performs arithmetic or writes unconfirmed financial records directly.
"""

from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from finance_engine import compute_goal_metrics
from store import WIDGET_CATALOG


def _load_env_file() -> None:
    """Load key=value pairs from .env if not already in environment."""
    candidates = [
        Path(__file__).resolve().parent / ".env",
        Path(__file__).resolve().parent.parent / ".env",
    ]
    for env_path in candidates:
        if not env_path.exists():
            continue
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and k not in os.environ and v:
                os.environ[k] = v


_load_env_file()

VALID_WIDGET_IDS = set(WIDGET_CATALOG.keys())


def _parse_chinese_number(text: str) -> int | None:
    """Parse amounts like '15,000', '15000', '3千', '1.5萬' into integer TWD."""
    cleaned = text.replace(",", "").strip()
    m_wan = re.search(r"(\d+(?:\.\d+)?)\s*萬", cleaned)
    if m_wan:
        return int(round(float(m_wan.group(1)) * 10000))
    m_qian = re.search(r"(\d+(?:\.\d+)?)\s*千", cleaned)
    if m_qian:
        return int(round(float(m_qian.group(1)) * 1000))
    m_num = re.search(r"\d+(?:\.\d+)?", cleaned)
    if m_num:
        return int(round(float(m_num.group(0))))
    return None


def _extract_duration_months(text: str) -> int:
    """Extract duration in months from natural language."""
    cn_map = {"一": 1, "二": 2, "兩": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10, "十二": 12}
    m = re.search(r"([一二兩三四五六七八九十\d]+)\s*個?\s*月", text)
    if m:
        raw = m.group(1)
        if raw.isdigit():
            return max(1, int(raw))
        return cn_map.get(raw, 3)
    m_yr = re.search(r"([一二兩三\d]+)\s*年", text)
    if m_yr:
        raw = m_yr.group(1)
        yrs = int(raw) if raw.isdigit() else cn_map.get(raw, 1)
        return max(1, yrs * 12)
    return 3


def _call_bedrock_converse(system_prompt: str, user_prompt: str) -> str | None:
    """Call AWS Bedrock Converse REST API using AWS_BEARER_TOKEN_BEDROCK if configured."""
    token = os.environ.get("AWS_BEARER_TOKEN_BEDROCK", "").strip()
    region = os.environ.get("AWS_REGION", "us-west-2").strip()
    model_id = os.environ.get("BEDROCK_MODEL_ID", "anthropic.claude-sonnet-5-5").strip()
    if not token:
        return None

    url = f"https://bedrock-runtime.{region}.amazonaws.com/model/{model_id}/converse"
    payload = {
        "system": [{"text": system_prompt}],
        "messages": [{"role": "user", "content": [{"text": user_prompt}]}],
        "inferenceConfig": {"maxTokens": 600, "temperature": 0.2},
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        content = data.get("output", {}).get("message", {}).get("content", [])
        texts = [c.get("text", "") for c in content if isinstance(c, dict) and "text" in c]
        return "\n".join(texts).strip() or None
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError):
        return None


def _extract_json_block(raw: str | None) -> dict[str, Any] | None:
    """Extract a JSON object from LLM response text safely."""
    if not raw:
        return None
    match = re.search(r"\{[\s\S]*\}", raw)
    if not match:
        return None
    try:
        parsed = json.loads(match.group(0))
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


def _fallback_chat_nlu(message: str, state: dict[str, Any]) -> dict[str, Any]:
    """Deterministic NLU fallback for offline / zero-token reliability."""
    msg = message.strip()

    # 1. Goal intent: e.g. "我想在三個月後買一支15,000元的網球拍，目前已經存了3,000元"
    if any(k in msg for k in ("存", "買", "目標", "計畫", "準備")) and re.search(r"\d|萬|千", msg):
        # Look for current saved amount
        saved = 0
        m_saved = re.search(r"(?:已經存了|已存|目前存了|存了|已有)\s*([\d,\.]+\s*[萬千]?)", msg)
        if m_saved:
            saved = _parse_chinese_number(m_saved.group(1)) or 0

        # Target amount: prefer number near 買/目標/需要/要 or largest number
        all_nums = [_parse_chinese_number(m.group(0)) for m in re.finditer(r"[\d,]+(?:\.\d+)?\s*[萬千]?", msg)]
        nums = [n for n in all_nums if n is not None and n >= 100]
        target = max(nums) if nums else 10000
        if target == saved and len(nums) > 1:
            target = max(nums)

        duration_months = _extract_duration_months(msg)
        goal_name = "生活目標"
        m_name = re.search(r"(?:買|購買|存錢買|存|完成)\s*(?:一支|一台|一個|一雙|一趟)?\s*[\d,\.萬千元]*的?\s*([^\s，,。！!]+)", msg)
        if m_name:
            candidate = re.sub(r"[\d,\.萬千元]+", "", m_name.group(1)).strip()
            if candidate:
                goal_name = f"購買{candidate}" if "買" in msg else candidate

        draft = {
            "goal_name": goal_name,
            "target_amount": target,
            "current_amount": saved,
            "duration_months": duration_months,
            "currency": "TWD",
            "status": "pending_confirmation",
        }
        computed = compute_goal_metrics(draft)
        return {
            "intent": "goal_draft",
            "reply": (
                f"我幫你整理好了「{computed['goal_name']}」目標草稿：\n"
                f"目標金額 NT$ {computed['target_amount']:,}、已準備 NT$ {computed['current_amount']:,}，"
                f"還需要 NT$ {computed['remaining_gap']:,}（約每月 NT$ {computed['monthly_required']:,}）。\n"
                "確認沒問題的話，點一下就可以加入你的目標與財務預報！"
            ),
            "goal_draft": computed,
            "provider": "deterministic_fallback",
        }

    # 2. Dashboard adaptation / category preference intent (Global across all 4 modes)
    if any(k in msg for k in ("比賽", "運動", "飲食", "分開", "首頁", "儀表板", "分類", "調整", "訓練", "畢業", "投資", "學理財")):
        if any(k in msg for k in ("投資", "股票", "ETF", "學理財", "產業")):
            proposal = {
                "active_mode": "investment",
                "widgets": ["portfolio_summary", "investment_brief", "industry_discovery", "learning_progress", "agent_insight"],
                "categories": state.get("profile", {}).get("category_preferences", ["吃的", "穿的", "其他"]),
                "adaptation_reason": "使用者開始探索投資與產業知識，已為你組合投資追蹤與學習卡片",
                "reason": "使用者開始探索投資與產業知識，已為你組合投資追蹤與學習卡片",
                "trial_days": 3,
                "requires_confirmation": True,
            }
            return {
                "intent": "dashboard_proposal",
                "reply": "好的！我幫你把 AI 投資模式整理成最適合入門的組合（投資預報、產業探索與學習進度），確認後即可試用 3 天，隨時都能復原。",
                "proposal": proposal,
                "memory_patch": {"key": "學習與投資偏好", "value": proposal["adaptation_reason"]},
                "provider": "deterministic_fallback",
            }
        if "畢業" in msg or "薪資" in msg:
            proposal = {
                "active_mode": state.get("active_mode", "daily"),
                "widgets": ["daily_budget", "income_schedule", "goal_progress", "cashflow_forecast", "agent_insight"],
                "categories": ["房租與生活", "飲食", "儲蓄規劃", "其他"],
                "adaptation_reason": "偵測到準備畢業與生活階段轉換，將儀表板調整為薪資與未來規劃重心",
                "reason": "偵測到準備畢業與生活階段轉換，將儀表板調整為薪資與未來規劃重心",
                "trial_days": 3,
                "requires_confirmation": True,
            }
            return {
                "intent": "dashboard_proposal",
                "reply": "恭喜即將邁入新階段！我幫你把原本的訓練預算收斂，換上入帳排程與未來生活目標卡片，確認後先試用 3 天看看。",
                "proposal": proposal,
                "memory_patch": {"key": "人生階段轉換", "value": "準備畢業與後續生活薪資規劃"},
                "provider": "deterministic_fallback",
            }

        new_cats = ["飲食與營養", "運動與訓練", "其他生活"] if ("運動" in msg or "比賽" in msg or "訓練" in msg) else ["吃的", "生活必需", "其他"]
        reason = "使用者目前以準備比賽為生活重心，希望將飲食與運動預算分開檢視" if ("比賽" in msg or "運動" in msg) else "依近期對話調整首頁分類與重點卡片"
        target_mode = state.get("active_mode", "daily")
        proposal = {
            "active_mode": target_mode,
            "widgets": ["daily_budget", "expense_categories", "goal_progress", "agent_insight"],
            "categories": new_cats,
            "adaptation_reason": reason,
            "reason": reason,
            "trial_days": 3,
            "requires_confirmation": True,
        }
        return {
            "intent": "dashboard_proposal",
            "reply": f"了解！那我幫你把「{new_cats[0]}」與「{new_cats[1]}」預算放在首頁，每日可用預算也會保留。我們先試用 3 天看看，不習慣隨時可以復原。",
            "proposal": proposal,
            "memory_patch": {"key": "生活與分類偏好", "value": reason},
            "provider": "deterministic_fallback",
        }

    # 3. Quick expense NLU intent: e.g. "午餐120元" or "咖啡 85"
    amount = _parse_chinese_number(msg)
    if amount and amount > 0 and len(msg) <= 24:
        cat = "吃的"
        if any(k in msg for k in ("衣", "鞋", "帽", "穿", "褲", "襯衫")):
            cat = "穿的"
        elif any(k in msg for k in ("車", "捷運", "高鐵", "公車", "計程車", "交通")):
            cat = "其他"
        elif any(k in msg for k in ("網球", "運動", "健身")):
            cat = state.get("profile", {}).get("category_preferences", ["吃的", "穿的", "其他"])[-1]
        note = re.sub(r"[\d,\.萬千元塊]+", "", msg).strip() or cat
        return {
            "intent": "expense_draft",
            "reply": f"幫你記好草稿了：{note}（{cat}）NT$ {amount:,}，確認後就會立即更新今日剩餘預算。",
            "expense_draft": {"type": "expense", "amount": amount, "category": cat, "note": note},
            "provider": "deterministic_fallback",
        }

    # 4. General conversational response
    return {
        "intent": "chat",
        "reply": (
            "我在這裡！你可以直接對我說：\n"
            "• 「午餐 120 元」→ 幫你快速記帳\n"
            "• 「三個月後想買 15,000 元網球拍，已存 3,000」→ 建立生活目標\n"
            "• 「最近在準備比賽，想把飲食跟運動預算分開看」→ 幫你設計專屬儀表板"
        ),
        "provider": "deterministic_fallback",
    }


def process_agent_chat(message: str, state: dict[str, Any]) -> dict[str, Any]:
    """Process user natural language using Bedrock Converse API with deterministic fallback."""
    system_prompt = (
        "你是 First Pay 的溫柔理財吉祥物，採用「AI 理解語意、程式計算金額」原則。\n"
        "請判斷使用者輸入屬於以下哪一種 intent，並只回傳一個 JSON 物件：\n"
        '1) "expense_draft": {"intent":"expense_draft","reply":"...","expense_draft":{"type":"expense","amount":120,"category":"吃的","note":"午餐"}}\n'
        '2) "goal_draft": {"intent":"goal_draft","reply":"...","goal_draft":{"goal_name":"...","target_amount":15000,"current_amount":3000,"duration_months":3,"currency":"TWD","status":"pending_confirmation"}}\n'
        '3) "dashboard_proposal": {"intent":"dashboard_proposal","reply":"...","proposal":{"mode":"ai_custom","widgets":["daily_budget","expense_categories","goal_progress","agent_insight"],"categories":["飲食與營養","運動與訓練","其他生活"],"reason":"...","trial_days":3,"requires_confirmation":true},"memory_patch":{"key":"...","value":"..."}}\n'
        '4) "chat": {"intent":"chat","reply":"..."}\n'
        f"可用 Widget ID 僅限：{sorted(VALID_WIDGET_IDS)}。"
    )
    user_context = {
        "active_mode": state.get("active_mode"),
        "categories": state.get("profile", {}).get("category_preferences", []),
        "memories": [m.get("value") for m in state.get("agent_memory", {}).get("confirmed_preferences", [])],
        "user_message": message,
    }
    raw = _call_bedrock_converse(system_prompt, json.dumps(user_context, ensure_ascii=False))
    parsed = _extract_json_block(raw)
    if parsed and parsed.get("intent") in {"expense_draft", "goal_draft", "dashboard_proposal", "chat"}:
        if parsed["intent"] == "goal_draft" and isinstance(parsed.get("goal_draft"), dict):
            parsed["goal_draft"] = compute_goal_metrics(parsed["goal_draft"])
        if parsed["intent"] == "dashboard_proposal" and isinstance(parsed.get("proposal"), dict):
            widgets = [w for w in parsed["proposal"].get("widgets", []) if w in VALID_WIDGET_IDS]
            parsed["proposal"]["widgets"] = widgets or ["daily_budget", "expense_categories", "goal_progress", "agent_insight"]
            mode = parsed["proposal"].get("active_mode") or parsed["proposal"].get("mode") or state.get("active_mode", "daily")
            if mode not in ("daily", "travel", "goal", "investment"):
                mode = state.get("active_mode", "daily")
            parsed["proposal"]["active_mode"] = mode
            reason = parsed["proposal"].get("adaptation_reason") or parsed["proposal"].get("reason") or "依近期對話調整儀表板"
            parsed["proposal"]["adaptation_reason"] = reason
            parsed["proposal"]["reason"] = reason
            parsed["proposal"]["requires_confirmation"] = True
            parsed["proposal"].setdefault("trial_days", 3)
        parsed["provider"] = "aws_bedrock"
        return parsed

    return _fallback_chat_nlu(message, state)


def propose_dashboard_adaptation(state: dict[str, Any], focus_hint: str = "") -> dict[str, Any]:
    """Generate a weekly or on-demand adaptive dashboard proposal (A03/A04)."""
    if focus_hint.strip():
        res = process_agent_chat(focus_hint, state)
        if res.get("proposal"):
            return res["proposal"]

    # Deterministic check on recent spending & goals
    txs = state.get("transactions", [])
    cat_counts: dict[str, int] = {}
    for tx in txs:
        if tx.get("type") == "expense":
            c = tx.get("category", "其他")
            cat_counts[c] = cat_counts.get(c, 0) + 1

    top_cat = max(cat_counts.items(), key=lambda kv: kv[1])[0] if cat_counts else "吃的"
    has_goals = len([g for g in state.get("goals", []) if g.get("status", "active") == "active"]) > 0

    active_mode = state.get("active_mode", "daily")
    if active_mode == "investment":
        return {
            "active_mode": "investment",
            "widgets": ["portfolio_summary", "investment_brief", "industry_discovery", "learning_progress", "agent_insight"],
            "categories": state.get("profile", {}).get("category_preferences", ["吃的", "穿的", "其他"]),
            "adaptation_reason": "依你目前的投資持倉與生活興趣，聚焦市場預報、產業探索與學習進度",
            "reason": "依你目前的投資持倉與生活興趣，聚焦市場預報、產業探索與學習進度",
            "trial_days": 3,
            "requires_confirmation": True,
        }

    widgets = ["daily_budget", "expense_categories"]
    if has_goals:
        widgets.append("goal_progress")
    widgets.append("cashflow_forecast")
    widgets.append("agent_insight")

    reason = f"近期「{top_cat}」紀錄頻率最高，且你有進行中的生活目標，建議把焦點集中在這幾張卡片"
    return {
        "active_mode": active_mode,
        "widgets": widgets,
        "categories": ["飲食與營養", "運動與訓練", "其他生活"] if top_cat in ("吃的", "飲食與營養") else state.get("profile", {}).get("category_preferences", ["吃的", "穿的", "其他"]),
        "adaptation_reason": reason,
        "reason": reason,
        "trial_days": 3,
        "requires_confirmation": True,
    }
