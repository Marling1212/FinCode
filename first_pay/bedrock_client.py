"""AWS Bedrock Converse API client + deterministic local fallback for First Pay V1.0.

AI Responsibility:
  - Understand natural language (expense drafts, goal drafts, preference extraction)
  - Propose dashboard widget/category configurations with transparent reasons
  - Explain deterministic forecast numbers in warm, non-judgmental language
AI NEVER performs arithmetic or writes unconfirmed financial records directly.
"""

from __future__ import annotations

import datetime
import hashlib
import hmac
import json
import os
import re
import time
import urllib.error
import urllib.parse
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


DEFAULT_MODEL_ID = "us.anthropic.claude-sonnet-5-5"
REQUEST_TIMEOUT_SEC = 15
SLOW_TIMEOUT_SEC = 25  # longer outputs (investment wording)
COOLDOWN_SEC = 45  # after a failure, skip Bedrock for a while so the UI never waits on a dead upstream
SHORT_COOLDOWN_SEC = 15  # a slow answer is not a dead upstream

_breaker: dict[str, Any] = {"until": 0.0}
_last_call: dict[str, Any] = {"ok": None, "reason": "not_called", "at": None}


def _bedrock_config() -> dict[str, str]:
    return {
        "region": os.environ.get("AWS_REGION", "").strip() or "us-west-2",
        "model_id": os.environ.get("BEDROCK_MODEL_ID", "").strip() or DEFAULT_MODEL_ID,
        "bearer": os.environ.get("AWS_BEARER_TOKEN_BEDROCK", "").strip(),
        "access_key": os.environ.get("AWS_ACCESS_KEY_ID", "").strip(),
        "secret_key": os.environ.get("AWS_SECRET_ACCESS_KEY", "").strip(),
        "session_token": os.environ.get("AWS_SESSION_TOKEN", "").strip(),
    }


def ai_disabled() -> bool:
    """Kill switch: FIRST_PAY_DISABLE_AI=1 forces the deterministic local path."""
    return os.environ.get("FIRST_PAY_DISABLE_AI", "").strip().lower() in ("1", "true", "yes")


def bedrock_status() -> dict[str, Any]:
    """Non-secret status for /api/health and demo-day debugging."""
    cfg = _bedrock_config()
    if ai_disabled():
        mode = "disabled"
    elif cfg["bearer"]:
        mode = "bearer"
    elif cfg["access_key"] and cfg["secret_key"]:
        mode = "sigv4"
    else:
        mode = "no_credentials"
    cooling = max(0, int(_breaker["until"] - time.monotonic()))
    return {
        "auth_mode": mode,
        "model_id": cfg["model_id"],
        "region": cfg["region"],
        "cooldown_remaining_sec": cooling,
        "last_call_ok": _last_call["ok"],
        "last_call_reason": _last_call["reason"],
    }


def _sigv4_headers(cfg: dict[str, str], host: str, canonical_uri: str, body: bytes) -> dict[str, str]:
    def _hmac(key: bytes, msg: str) -> bytes:
        return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()

    now = datetime.datetime.now(datetime.timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    signed = {"content-type": "application/json", "host": host, "x-amz-date": amz_date}
    if cfg["session_token"]:
        signed["x-amz-security-token"] = cfg["session_token"]
    names = sorted(signed)
    canonical_headers = "".join(f"{k}:{signed[k]}\n" for k in names)
    signed_headers = ";".join(names)
    canonical_request = (
        f"POST\n{canonical_uri}\n\n{canonical_headers}\n{signed_headers}\n"
        + hashlib.sha256(body).hexdigest()
    )
    scope = f"{date_stamp}/{cfg['region']}/bedrock/aws4_request"
    to_sign = f"AWS4-HMAC-SHA256\n{amz_date}\n{scope}\n" + hashlib.sha256(canonical_request.encode("utf-8")).hexdigest()
    k = _hmac(("AWS4" + cfg["secret_key"]).encode("utf-8"), date_stamp)
    k = _hmac(k, cfg["region"])
    k = _hmac(k, "bedrock")
    k = _hmac(k, "aws4_request")
    signature = hmac.new(k, to_sign.encode("utf-8"), hashlib.sha256).hexdigest()
    headers = {
        "Content-Type": "application/json",
        "x-amz-date": amz_date,
        "Authorization": (
            f"AWS4-HMAC-SHA256 Credential={cfg['access_key']}/{scope}, "
            f"SignedHeaders={signed_headers}, Signature={signature}"
        ),
    }
    if cfg["session_token"]:
        headers["x-amz-security-token"] = cfg["session_token"]
    return headers


def _record(ok: bool, reason: str) -> None:
    _last_call.update({"ok": ok, "reason": reason, "at": time.time()})
    if ok:
        _breaker["until"] = 0.0
    elif reason != "empty_response":  # an empty answer is not an outage; do not lock Bedrock out
        slow = "timeout" in reason.lower() or reason == "URLError"
        _breaker["until"] = time.monotonic() + (SHORT_COOLDOWN_SEC if slow else COOLDOWN_SEC)


def _call_bedrock_converse(
    system_prompt: str, user_prompt: str, max_tokens: int = 1500, timeout: int = REQUEST_TIMEOUT_SEC
) -> str | None:
    """Call Bedrock Converse (Bearer token or SigV4 temp credentials). Returns None on ANY failure."""
    if ai_disabled():
        return None
    cfg = _bedrock_config()
    if not (cfg["bearer"] or (cfg["access_key"] and cfg["secret_key"])):
        _last_call.update({"ok": None, "reason": "no_credentials"})
        return None
    if time.monotonic() < _breaker["until"]:
        return None  # cooling down after a recent failure: go straight to local fallback

    host = f"bedrock-runtime.{cfg['region']}.amazonaws.com"
    canonical_uri = f"/model/{urllib.parse.quote(cfg['model_id'], safe='')}/converse"
    body = json.dumps(
        {
            "system": [{"text": system_prompt}],
            "messages": [{"role": "user", "content": [{"text": user_prompt}]}],
            "inferenceConfig": {"maxTokens": max_tokens},  # `temperature` is rejected by this model,
        },
        ensure_ascii=False,
    ).encode("utf-8")
    try:
        if cfg["bearer"]:
            headers = {"Content-Type": "application/json", "Authorization": f"Bearer {cfg['bearer']}"}
        else:
            headers = _sigv4_headers(cfg, host, canonical_uri, body)
        req = urllib.request.Request(f"https://{host}{canonical_uri}", data=body, headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        content = data.get("output", {}).get("message", {}).get("content", [])
        text = "\n".join(c.get("text", "") for c in content if isinstance(c, dict) and "text" in c).strip()
        if not text:
            _record(False, "empty_response")
            return None
        _record(True, "ok")
        return text
    except urllib.error.HTTPError as exc:
        _record(False, f"http_{exc.code}")
    except (OSError, ValueError, KeyError, AttributeError) as exc:  # URLError/timeout/SSL are OSError
        _record(False, type(exc).__name__)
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


def _goal_reply(computed: dict[str, Any]) -> str:
    """Goal-draft wording built ONLY from deterministic numbers (never from LLM text)."""
    return (
        f"我幫你整理好了「{computed['goal_name']}」目標草稿：\n"
        f"目標金額 NT$ {computed['target_amount']:,}、已準備 NT$ {computed['current_amount']:,}，"
        f"還需要 NT$ {computed['remaining_gap']:,}（約每月 NT$ {computed['monthly_required']:,}）。\n"
        "確認沒問題的話，點一下就可以加入你的目標與財務預報！"
    )


def _expense_reply(note: str, cat: str, amount: int) -> str:
    return f"幫你記好草稿了：{note}（{cat}）NT$ {amount:,}，確認後就會立即更新本月生活費與收支紀錄。"


_CN_DIGITS = {"一": 1, "二": 2, "兩": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10}
_TRAVEL_WORDS = ("旅行", "旅遊", "出國", "自由行", "出遊", "度假")
_DESTINATIONS = ("日本", "東京", "大阪", "京都", "沖繩", "韓國", "首爾", "泰國", "新加坡", "歐洲", "美國")
_JAPAN = ("日本", "東京", "大阪", "京都", "沖繩")
_TRAVEL_WIDGETS = ["travel_budget", "cashflow_forecast", "expense_categories", "daily_summary", "agent_insight"]
_TRAVEL_CATS = ["交通", "住宿", "餐飲", "購物", "其他"]
_SPORT_WORDS = ("比賽", "運動", "訓練", "飲食")
_LAYOUT_WORDS = ("分開", "首頁", "儀表板", "預算", "分類")


def _cn_int(raw: str) -> int | None:
    raw = raw.strip()
    if raw.isdigit():
        return int(raw)
    if raw in _CN_DIGITS:
        return _CN_DIGITS[raw]
    if raw.startswith("十") and len(raw) == 2 and raw[1] in _CN_DIGITS:
        return 10 + _CN_DIGITS[raw[1]]
    if len(raw) == 2 and raw[1] == "十" and raw[0] in _CN_DIGITS:
        return _CN_DIGITS[raw[0]] * 10
    return None


def _goal_from_message(msg: str) -> dict[str, Any] | None:
    """Deterministic goal extraction + computation from one sentence (None when no goal is present)."""
    if not (any(k in msg for k in ("存", "買", "目標", "計畫", "準備")) and re.search(r"\d|萬|千", msg)):
        return None
    saved = 0
    m_saved = re.search(r"(?:已經存了|已存|目前存了|存了|已有)\s*([\d,\.]+\s*[萬千]?)", msg)
    if m_saved:
        saved = _parse_chinese_number(m_saved.group(1)) or 0
    all_nums = [_parse_chinese_number(m.group(0)) for m in re.finditer(r"[\d,]+(?:\.\d+)?\s*[萬千]?", msg)]
    nums = [n for n in all_nums if n is not None and n >= 100]
    target = max(nums) if nums else 10000
    goal_name = "生活目標"
    m_name = re.search(r"(?:買|購買|存錢買|存|完成)\s*(?:一支|一台|一個|一雙|一趟)?\s*[\d,\.萬千元]*的?\s*([^\s，,。！!]+)", msg)
    if m_name:
        candidate = re.sub(r"[\d,\.萬千元]+", "", m_name.group(1)).strip()
        if candidate:
            goal_name = f"購買{candidate}" if "買" in msg else candidate
    return compute_goal_metrics(
        {
            "goal_name": goal_name,
            "target_amount": target,
            "current_amount": saved,
            "duration_months": _extract_duration_months(msg),
            "currency": "TWD",
            "status": "pending_confirmation",
        }
    )


def _is_compound(msg: str) -> bool:
    """A lifestyle/layout change AND a savings goal in the same sentence."""
    return (
        any(k in msg for k in _SPORT_WORDS)
        and any(k in msg for k in _LAYOUT_WORDS)
        and _goal_from_message(msg) is not None
    )


def _goal_sentence(computed: dict[str, Any]) -> str:
    return (
        f"另外也算好了「{computed['goal_name']}」目標草稿：還需要 NT$ {computed['remaining_gap']:,}"
        f"（約每月 NT$ {computed['monthly_required']:,}），確認後才會加入。"
    )


def _attach_goal(result: dict[str, Any], msg: str) -> dict[str, Any]:
    goal = _goal_from_message(msg)
    if goal:
        result["goal_draft"] = goal
        result["reply"] = f"{result['reply']}\n{_goal_sentence(goal)}"
    return result


def _travel_currency(msg: str, has_budget: bool) -> str | None:
    """Currency is only set when the user said it (or gave a budget): never guessed from the destination."""
    if re.search(r"日圓|日幣|円|JPY", msg, re.I):
        return "JPY"
    return "TWD" if has_budget else None


def _is_travel_message(msg: str) -> bool:
    if any(k in msg for k in _TRAVEL_WORDS):
        return True
    return any(d in msg for d in _DESTINATIONS) and bool(re.search(r"[一二兩三四五六七八九十\d]+\s*(?:天|日)", msg))


def _fallback_travel(msg: str, state: dict[str, Any]) -> dict[str, Any] | None:
    if not _is_travel_message(msg):
        return None
    m_days = re.search(r"([一二兩三四五六七八九十\d]+)\s*(?:天|日)", msg)
    days = _cn_int(m_days.group(1)) if m_days else None
    days = max(1, min(days or 5, 60))
    dest = next((d for d in _DESTINATIONS if d in msg), "")
    travel: dict[str, Any] = {"destination": f"{dest}{days}天旅行", "days": days}
    m_budget = re.search(r"預算\s*([\d,\.]+\s*[萬千]?)", msg)
    budget = _parse_chinese_number(m_budget.group(1)) if m_budget else None
    if budget and 1 <= budget <= MAX_AMOUNT:
        travel["budget_amount"] = budget
    currency = _travel_currency(msg, "budget_amount" in travel)
    if currency:
        travel["currency"] = currency
    cfg = state.get("dashboard", {}).get("mode_configs", {}).get("travel", {})
    reason = f"你提到要去{dest or ''}旅行 {days} 天，已為你換上旅行預算與每日額度卡片"
    proposal = {
        "active_mode": "travel",
        "widgets": list(_TRAVEL_WIDGETS),
        "categories": list(cfg.get("categories") or _TRAVEL_CATS),
        "adaptation_reason": reason,
        "reason": reason,
        "trial_days": 3,
        "requires_confirmation": True,
        "travel": travel,
    }
    return {
        "intent": "dashboard_proposal",
        "reply": f"好的！我幫你切換成旅行模式，行程 {days} 天。每天可以花多少，會由程式依剩餘旅費精準算出。確認後馬上套用，不喜歡隨時可以復原。",
        "proposal": proposal,
        "memory_patch": {"key": "旅行計畫", "value": f"{dest or ''}旅行 {days} 天"},
        "provider": "deterministic_fallback",
    }


def _validate_goal(g: Any, message: str) -> dict[str, Any] | None:
    if not isinstance(g, dict):
        return None
    target = _to_int(g.get("target_amount"))
    current = _to_int(g.get("current_amount")) or 0
    months = _to_int(g.get("duration_months")) or _extract_duration_months(message)
    if target is None or not (100 <= target <= MAX_AMOUNT) or not (0 <= current <= target):
        return None
    if not _grounded(target, message) or (current and not _grounded(current, message)):
        return None
    return compute_goal_metrics(
        {
            "goal_name": _clean_text(g.get("goal_name"), 30) or "生活目標",
            "target_amount": target,
            "current_amount": current,
            "duration_months": max(1, min(months, 120)),
            "currency": "TWD",
            "status": "pending_confirmation",
        }
    )


def _validate_travel(t: Any, message: str) -> dict[str, Any] | None:
    if not isinstance(t, dict):
        return None
    days = _to_int(t.get("days"))
    if days is None or not (1 <= days <= 60):
        return None
    out: dict[str, Any] = {"destination": _clean_text(t.get("destination"), 20) or f"{days}天旅行", "days": days}
    budget = _to_int(t.get("budget_amount"))
    if budget and 1 <= budget <= MAX_AMOUNT and _grounded(budget, message) and _numbers_in(message):
        out["budget_amount"] = budget  # only when the user literally said it
    currency = _travel_currency(message, "budget_amount" in out)
    if currency:
        out["currency"] = currency
    return out


def _fallback_chat_nlu(message: str, state: dict[str, Any]) -> dict[str, Any]:
    """Deterministic NLU fallback for offline / zero-token reliability."""
    msg = message.strip()

    travel_res = _fallback_travel(msg, state)
    if travel_res:
        return travel_res

    # 1. Goal intent: e.g. "我想在三個月後買一支15,000元的網球拍，目前已經存了3,000元"
    goal_computed = _goal_from_message(msg)
    if goal_computed and not _is_compound(msg):
        return {
            "intent": "goal_draft",
            "reply": _goal_reply(goal_computed),
            "goal_draft": goal_computed,
            "provider": "deterministic_fallback",
        }

    # 2. Dashboard adaptation / category preference intent (Global across all 4 modes)
    if any(k in msg for k in ("比賽", "運動", "飲食", "分開", "首頁", "儀表板", "分類", "調整", "訓練", "畢業", "投資", "學理財")):
        if any(k in msg for k in ("投資", "股票", "ETF", "學理財", "產業")):
            proposal = {
                "active_mode": "investment",
                "widgets": ["portfolio_summary", "investment_brief", "industry_discovery", "learning_progress", "agent_insight"],
                "categories": state.get("profile", {}).get("category_preferences", ["食", "衣", "住", "行"]),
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
        return _attach_goal(
            {
                "intent": "dashboard_proposal",
                "reply": f"了解！那我幫你把「{new_cats[0]}」與「{new_cats[1]}」預算放在首頁，每日可用預算也會保留。我們先試用 3 天看看，不習慣隨時可以復原。",
                "proposal": proposal,
                "memory_patch": {"key": "生活與分類偏好", "value": reason},
                "provider": "deterministic_fallback",
            },
            msg,
        )

    # 3. Quick expense NLU intent: e.g. "午餐120元" or "咖啡 85"
    amount = _parse_chinese_number(msg)
    if amount and amount > 0 and len(msg) <= 24:
        cat = "食"
        if any(k in msg for k in ("衣", "鞋", "帽", "穿", "褲", "襯衫", "外套", "襪")):
            cat = "衣"
        elif any(k in msg for k in ("住", "房租", "水電", "電費", "瓦斯", "管理費", "網路", "家具")):
            cat = "住"
        elif any(k in msg for k in ("行", "車", "捷運", "高鐵", "台鐵", "火車", "公車", "計程車", "油錢", "停車", "車資", "悠遊卡", "TPASS", "交通")):
            cat = "行"
        elif any(k in msg for k in ("網球", "運動", "健身")):
            cat = state.get("profile", {}).get("category_preferences", ["食", "衣", "住", "行"])[-1]
        note = re.sub(r"[\d,\.萬千元塊]+", "", msg).strip() or cat
        return {
            "intent": "expense_draft",
            "reply": _expense_reply(note, cat, amount),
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


MAX_AMOUNT = 10_000_000
DEFAULT_CATEGORIES = ["食", "衣", "住", "行"]
DEFAULT_WIDGETS = ["daily_budget", "expense_categories", "goal_progress", "agent_insight"]
_BANNED_TEXT = re.compile(r"保證獲利|穩賺|不賠|代客下單|自動買進|明牌|\b\d{4}\.TW\b")
_MONEY_IN_TEXT = re.compile(r"NT\$|\d[\d,]*\s*(?:元|塊|萬)")


def _to_int(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return int(round(value)) if value == value else None
    if isinstance(value, str):
        return _parse_chinese_number(value)
    return None


def _numbers_in(message: str) -> set[int]:
    found: set[int] = set()
    for m in re.finditer(r"[\d,]+(?:\.\d+)?\s*[萬千]?", message):
        n = _parse_chinese_number(m.group(0))
        if n is not None:
            found.add(n)
    return found


def _grounded(amount: int, message: str) -> bool:
    """An AI-extracted amount must literally come from the user's message (when it contains digits)."""
    nums = _numbers_in(message)
    return (not nums) or amount in nums


def _clean_text(value: Any, limit: int) -> str:
    return str(value or "").strip()[:limit]


def _validate_ai_result(parsed: dict[str, Any], message: str, state: dict[str, Any]) -> dict[str, Any] | None:
    """Return a sanitized result, or None when the AI output cannot be trusted."""
    intent = parsed.get("intent")
    cats = state.get("profile", {}).get("category_preferences") or DEFAULT_CATEGORIES

    if intent == "goal_draft":
        computed = _validate_goal(parsed.get("goal_draft"), message)
        if not computed:
            return None
        return {"intent": intent, "reply": _goal_reply(computed), "goal_draft": computed}

    if intent == "expense_draft":
        e = parsed.get("expense_draft")
        if not isinstance(e, dict):
            return None
        amount = _to_int(e.get("amount"))
        if amount is None or not (1 <= amount <= MAX_AMOUNT) or not _grounded(amount, message):
            return None
        cat = e.get("category") if e.get("category") in cats else ("其他" if "其他" in cats else cats[-1])
        note = _clean_text(e.get("note"), 30) or cat
        return {
            "intent": intent,
            "reply": _expense_reply(note, cat, amount),
            "expense_draft": {"type": "expense", "amount": amount, "category": cat, "note": note},
        }

    if intent == "dashboard_proposal":
        prop = parsed.get("proposal")
        if not isinstance(prop, dict):
            return None
        widgets = [w for w in (prop.get("widgets") or []) if w in VALID_WIDGET_IDS]
        mode = prop.get("active_mode") or prop.get("mode") or state.get("active_mode", "daily")
        if mode not in ("daily", "travel", "goal", "investment"):
            mode = state.get("active_mode", "daily")
        categories = [_clean_text(c, 12) for c in (prop.get("categories") or []) if _clean_text(c, 12)][:6]
        reason = _clean_text(prop.get("adaptation_reason") or prop.get("reason"), 120) or "依近期對話調整儀表板"
        reply = _clean_text(parsed.get("reply"), 300)
        if not reply or _BANNED_TEXT.search(reply + reason):
            return None
        patch = parsed.get("memory_patch") if isinstance(parsed.get("memory_patch"), dict) else None
        out: dict[str, Any] = {
            "intent": intent,
            "reply": reply,
            "proposal": {
                "active_mode": mode,
                "widgets": widgets or list(DEFAULT_WIDGETS),
                "categories": categories or list(cats),
                "adaptation_reason": reason,
                "reason": reason,
                "trial_days": 3,
                "requires_confirmation": True,
            },
        }
        if patch and _clean_text(patch.get("value"), 80):
            out["memory_patch"] = {
                "key": _clean_text(patch.get("key"), 20) or "偏好紀錄",
                "value": _clean_text(patch.get("value"), 80),
            }
        goal = _validate_goal(parsed.get("goal_draft"), message) if parsed.get("goal_draft") else None
        if goal:
            out["goal_draft"] = goal
            out["reply"] = f"{out['reply']}\n{_goal_sentence(goal)}"
        travel = _validate_travel(prop.get("travel"), message)
        if travel:
            out["proposal"]["travel"] = travel
            out["proposal"]["active_mode"] = "travel"
            if not widgets:
                out["proposal"]["widgets"] = list(_TRAVEL_WIDGETS)
        return out

    if intent == "chat":
        reply = _clean_text(parsed.get("reply"), 300)
        if not reply or _BANNED_TEXT.search(reply) or _MONEY_IN_TEXT.search(reply):
            return None  # chat replies must not carry LLM-made figures
        return {"intent": intent, "reply": reply}
    return None


def process_agent_chat(message: str, state: dict[str, Any]) -> dict[str, Any]:
    """Step 1: natural language -> structured draft. Bedrock when healthy, deterministic otherwise.

    Never raises: any AI/network/validation problem degrades to the local NLU.
    """
    system_prompt = (
        "你是 First Pay 的溫柔理財吉祥物，採用「AI 理解語意、程式計算金額」原則。\n"
        "規則：金額欄位只能填使用者訊息中出現過的數字；不可自行加減乘除、不可推算餘額；"
        "reply 內不要寫出任何金額或數字；不可推薦個股、不可說保證獲利。\n"
        "請判斷使用者輸入屬於以下哪一種 intent，並只回傳一個 JSON 物件：\n"
        '1) "expense_draft": {"intent":"expense_draft","reply":"...","expense_draft":{"type":"expense","amount":120,"category":"吃的","note":"午餐"}}\n'
        '2) "goal_draft": {"intent":"goal_draft","reply":"...","goal_draft":{"goal_name":"...","target_amount":15000,"current_amount":3000,"duration_months":3,"currency":"TWD","status":"pending_confirmation"}}\n'
        '3) "dashboard_proposal": {"intent":"dashboard_proposal","reply":"...","proposal":{"mode":"ai_custom","widgets":["daily_budget","expense_categories","goal_progress","agent_insight"],"categories":["飲食與營養","運動與訓練","其他生活"],"reason":"...","trial_days":3,"requires_confirmation":true},"memory_patch":{"key":"...","value":"..."}}\n'
        '4) "chat": {"intent":"chat","reply":"..."}\n'
        "若使用者同時提到生活變化與存錢目標，dashboard_proposal 可另附 goal_draft（格式同上）；"
        "若提到旅行，proposal 可附 travel:{\"destination\":\"日本7天旅行\",\"days\":7}，mode 設為 travel，"
        "budget_amount 只有使用者明說時才填。\n"
        f"可用 Widget ID 僅限：{sorted(VALID_WIDGET_IDS)}。"
    )
    message = str(message or "")
    try:
        user_context = {
            "active_mode": state.get("active_mode"),
            "categories": state.get("profile", {}).get("category_preferences", []),
            "memories": [m.get("value") for m in state.get("agent_memory", {}).get("confirmed_preferences", [])],
            "user_message": message,
        }
        raw = _call_bedrock_converse(system_prompt, json.dumps(user_context, ensure_ascii=False))
        parsed = _extract_json_block(raw)
        result = _validate_ai_result(parsed, message, state) if parsed else None
        if result:
            result["provider"] = "aws_bedrock"
        else:
            result = _fallback_chat_nlu(message, state)
            if ai_disabled():
                result["fallback_reason"] = "ai_disabled"
            elif raw is None:
                result["fallback_reason"] = _last_call["reason"]
            else:
                result["fallback_reason"] = "invalid_ai_output"
    except Exception as exc:  # last line of defence: the UI must always get an answer
        result = _fallback_chat_nlu(message, state)
        result["fallback_reason"] = f"error_{type(exc).__name__}"
    if result.get("proposal") and result.get("memory_patch"):
        # Carried inside the proposal so memory is written only after the user confirms it (Step 4).
        result["proposal"]["memory_patch"] = result["memory_patch"]
    return result


_brief_cache: dict[str, list[str]] = {}
_BRIEF_BANNED = re.compile(r"保證|穩賺|不賠|代客|明牌|建議買|建議賣|買進|賣出|加碼|停損|一定會漲|一定會跌")


def explain_investment_brief(items: list[dict[str, Any]]) -> dict[str, Any]:
    """Step 3 for the investment mode: plain-language wording of the day's market events.

    The AI only rephrases the given events (no figures, no advice). Cached per event set, and any failure
    returns the deterministic plain_text shipped with each item.
    """
    local = [str(it.get("plain_text") or "") for it in items]
    if not items:
        return {"plain": [], "provider": "deterministic_fallback", "fallback_reason": "no_items"}
    key = hashlib.sha1("|".join(str(it.get("title")) for it in items).encode("utf-8")).hexdigest()
    if key in _brief_cache:
        return {"plain": _brief_cache[key], "provider": "aws_bedrock", "cached": True}
    system_prompt = (
        "你是 First Pay 的理財吉祥物。請把每則市場事件改寫成國中生也聽得懂的白話，"
        "說明它可能怎麼影響使用者持有的標的，並提醒結果不確定。\n"
        "規則：不可出現任何數字或價格預測、不可建議買賣、不可說保證或一定、不使用專有名詞（如毛利率、資本支出、追蹤誤差）。"
        "每則 40 到 90 字。只回傳 JSON：{\"items\":[\"第1則白話\",\"第2則白話\"]}，順序與輸入相同。"
    )
    payload = [
        {"title": it.get("title"), "summary": it.get("summary"), "relevance": it.get("relevance_reason"), "uncertainty": it.get("uncertainty")}
        for it in items
    ]
    try:
        raw = _call_bedrock_converse(system_prompt, json.dumps(payload, ensure_ascii=False), max_tokens=2500, timeout=SLOW_TIMEOUT_SEC)
        parsed = _extract_json_block(raw)
        texts = parsed.get("items") if parsed else None
        ok = (
            isinstance(texts, list)
            and len(texts) == len(items)
            and all(isinstance(t, str) and 15 <= len(t.strip()) <= 160 for t in texts)
            and not any(re.search(r"\d", t) or _BRIEF_BANNED.search(t) for t in texts)
        )
        if ok:
            clean = [t.strip() for t in texts]
            _brief_cache[key] = clean
            return {"plain": clean, "provider": "aws_bedrock"}
        reason = "ai_disabled" if ai_disabled() else (_last_call["reason"] if raw is None else "invalid_ai_output")
    except Exception as exc:  # noqa: BLE001
        reason = f"error_{type(exc).__name__}"
    return {"plain": local, "provider": "deterministic_fallback", "fallback_reason": reason}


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
            "categories": state.get("profile", {}).get("category_preferences", ["食", "衣", "住", "行"]),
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
        "categories": ["飲食與營養", "運動與訓練", "其他生活"] if top_cat in ("吃的", "飲食與營養") else state.get("profile", {}).get("category_preferences", ["食", "衣", "住", "行"]),
        "adaptation_reason": reason,
        "reason": reason,
        "trial_days": 3,
        "requires_confirmation": True,
    }
