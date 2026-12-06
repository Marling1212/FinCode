"""Financial Alter-Ego Analyst.

Answers user questions (e.g., Reels claims, 0050 vs 00878, USD vs NTD,
how much cash is too much) using the user's exact deterministic numbers.
Uses AWS Bedrock if credentials are configured in .env, otherwise falls back
to a sharp, number-aware local analyst.
"""

from __future__ import annotations

import json
import os
import urllib.request
from pathlib import Path
from typing import Any, Dict, Optional


def _load_env() -> None:
    for candidate in (
        Path(__file__).resolve().parent / ".env",
        Path(__file__).resolve().parent.parent / ".env",
    ):
        if not candidate.exists():
            continue
        for line in candidate.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k, v = k.strip(), v.strip().strip('"').strip("'")
            if k and k not in os.environ:
                os.environ[k] = v


def _call_bedrock(system_prompt: str, user_prompt: str) -> Optional[str]:
    _load_env()
    token = os.environ.get("AWS_BEARER_TOKEN_BEDROCK", "").strip()
    region = os.environ.get("AWS_REGION", "us-west-2").strip()
    model_id = os.environ.get("BEDROCK_MODEL_ID", "anthropic.claude-sonnet-5-5").strip()
    if not token:
        return None

    url = f"https://bedrock-runtime.{region}.amazonaws.com/model/{model_id}/converse"
    payload = {
        "system": [{"text": system_prompt}],
        "messages": [{"role": "user", "content": [{"text": user_prompt}]}],
        "inferenceConfig": {"maxTokens": 700, "temperature": 0.3},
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
        with urllib.request.urlopen(req, timeout=18) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        content = data.get("output", {}).get("message", {}).get("content", [])
        texts = [c.get("text", "") for c in content if "text" in c]
        return "\n".join(texts).strip() or None
    except Exception:
        return None


def _local_alter_ego_answer(question: str, opt: Dict[str, Any]) -> str:
    s = opt["summary"]
    p = opt["projections"]
    q = question.lower()

    idle = s["lazy_cash_ntd"]
    floor = s["liquidity_floor_ntd"]
    surplus = s["deployable_surplus_ntd"]
    missed_rf = s["risk_free_annual_missed_ntd"]
    missed_total = s["total_annual_opportunity_cost_ntd"]
    monthly_dca = max(0, s["monthly_surplus_ntd"])
    gap_5y = p["wealth_gap_5y_ntd"]

    if any(k in q for k in ("00878", "0056", "高股息", "0050", "006208", "dividend", "etf")):
        return (
            f"直接講結論：以你現在 **可投入餘裕 NT${surplus:,}** + **每月可定期定額 NT${monthly_dca:,}** 來看，你還在資產累積期，**不要把主力放在 00878 / 0056 等高股息**。\n\n"
            f"1. **為什麼短影音一直推高股息？** 因為「每月領息」聽起來很爽，但配息是從 ETF 淨值扣掉的（左手換右手），而且你還要繳二代健保補充保費門檻風險與較高的內扣費用（00878 約 0.42% vs 006208 約 0.24%）。\n"
            f"2. **對你比較有利的做法：** 你不需要靠配息付房租，你有月薪 NT${s['monthly_income_ntd']:,} 支撐生活費。把核心放在 **006208（富邦台50）+ VT（全球分散）**，把每一塊錢留在市場裡複利。\n"
            f"3. **數字差距：** 把目前閒置的資金轉進這套配置，5 年後預估比維持現狀多出 **NT${gap_5y:,}**。"
        )

    if any(k in q for k in ("美金", "美元", "usd", "定存", "匯率", "高利")):
        return (
            f"針對「美元高利定存（約 4%–4.5%）」對你的真實效益：\n\n"
            f"1. **別只看表面 4.5%：** 換匯有買賣價差（約 0.3%–0.5%），且如果台幣升值 3%，你一年的利息就直接被匯損吃光。\n"
            f"2. **先解決確定穩賺的：** 你目前有 **NT${idle:,}** 躺在低利活存，光轉進台幣高利數位帳戶（1.5%–2.0%）就能**零匯率風險**多賺 **NT${missed_rf:,}/年**。\n"
            f"3. **如果你想配置美元資產：** 與其鎖在美元定存，不如透過複委託買 **VT（全世界股票 ETF）**，既拿到美元資產分散效果，長期預期報酬（~8%）也遠高於定存。"
        )

    if any(k in q for k in ("現金", "留多少", "緊急", "預備金", "cash", "buffer")):
        return (
            f"你不需要靠感覺決定要留多少現金，直接看你的帳本數字：\n\n"
            f"- **你的每月固定開銷：** NT${s['monthly_burn_ntd']:,}\n"
            f"- **建議安全水位（{s['emergency_months']} 個月）：** **NT${floor:,}**（其中 NT${s['operating_buffer_ntd']:,} 留主帳戶自動扣款，其餘 NT${max(0, floor - s['operating_buffer_ntd']):,} 放 1.5%–2.0% 數位活存）。\n"
            f"- **你現在超留的閒置現金：** **NT${surplus:,}**。這筆錢繼續放銀行只會被通膨稀釋，是目前最該移往長期核心 ETF 的資金。"
        )

    return (
        f"如果我是「懂金融的你」，看到你現在的帳戶結構，我會立刻做這 3 件事（不談記帳、不說教）：\n\n"
        f"1. **先止血「零風險機會成本」：** 你目前有 **NT${idle:,}** 放在不到 1% 的活存帳戶，這筆錢只要搬到 1.5%–2.0% 高利數位帳戶，**每年無痛多出 NT${missed_rf:,}**，而且隨時能領。\n"
        f"2. **把超過安全水位的錢趕出去工作：** 你的 {s['emergency_months']} 個月緊急預備金只需要 **NT${floor:,}**，多出來的 **NT${surplus:,}** 是可以承擔長期波動的資金。按你目前配置，每年潛在少賺約 **NT${missed_total:,}**。\n"
        f"3. **設定發薪日自動扣款：** 你每月固定結餘 **NT${monthly_dca:,}**，直接設發薪隔天自動買進 **006208 + VT**，5 年預估可多累積 **NT${gap_5y:,}**。"
    )


def ask_alter_ego(question: str, optimization_result: Dict[str, Any]) -> Dict[str, Any]:
    """Answer user's financial question grounded in their exact optimization numbers."""
    s = optimization_result["summary"]
    p = optimization_result["projections"]
    actions_brief = [
        f"- {a['from_label']} -> {a['to_label']}: NT${a['amount_ntd']:,} (+NT${a['annual_benefit_ntd']:,}/yr)"
        for a in optimization_result.get("actions", [])
    ]

    system_prompt = (
        "你是使用者的『金融知識強化版分身（Financial Alter-Ego）』，熟悉台灣數位銀行高利活存、台股 ETF（006208/0050/00878）、"
        "美股複委託（VT/VOO）與資產配置邏輯。\n"
        "鐵律：\n"
        "1. 絕對不要分析或說教使用者的日常消費習慣（不要叫他少喝咖啡、不要記帳）。\n"
        "2. 必須直接引用以下確定性引擎算出的使用者真實數字，給出銳利、白話、可執行的金融判斷。\n"
        "3. 幫使用者過濾短影音/Reels 的金融雜訊，直接講清楚優缺點、機會成本與下一步。\n"
        "4. 使用繁體中文，條列清晰，控制在 250–350 字內。"
    )

    context_block = (
        f"【使用者即時資產數據】\n"
        f"- 總現金：NT${s['total_cash_ntd']:,}（加權平均活存利率 {s['weighted_cash_apy_pct']}%）\n"
        f"- 閒置低利現金（<1%）：NT${s['lazy_cash_ntd']:,}\n"
        f"- 每月收入 / 固定開銷 / 淨結餘：NT${s['monthly_income_ntd']:,} / NT${s['monthly_burn_ntd']:,} / NT${s['monthly_surplus_ntd']:,}\n"
        f"- 緊急預備金安全水位（{s['emergency_months']}個月）：NT${s['liquidity_floor_ntd']:,}\n"
        f"- 超過安全水位的自由可投資現金：NT${s['deployable_surplus_ntd']:,}\n"
        f"- 每年白白流失的零風險利息：NT${s['risk_free_annual_missed_ntd']:,}\n"
        f"- 5 年後資產差距（執行 vs 不作為）：+NT${p['wealth_gap_5y_ntd']:,}\n"
        f"【系統建議動作】\n" + "\n".join(actions_brief)
    )

    user_prompt = f"{context_block}\n\n【使用者的問題】\n{question}"
    llm_reply = _call_bedrock(system_prompt, user_prompt)
    if llm_reply:
        return {"answer": llm_reply, "source": "bedrock_llm"}
    return {"answer": _local_alter_ego_answer(question, optimization_result), "source": "local_analyst"}
