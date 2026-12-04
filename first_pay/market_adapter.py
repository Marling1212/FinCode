"""Market Data Adapter, deterministic portfolio valuation, and AI Investment helpers.

Rules enforced:
- LLM NEVER generates market prices.
- Different currencies (TWD vs USD) are NEVER summed without an explicit FX rate.
- Demo/simulated market quotes are explicitly tagged `is_demo=True` and `data_source="demo_market_data"`.
- Industry discovery is educational only and never infers investment suitability from spending alone.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

# Explicitly labeled Demo Market Data (TW & US)
DEMO_QUOTES: dict[str, dict[str, Any]] = {
    "0050": {
        "symbol": "0050",
        "market": "TW",
        "company_name": "元大台灣50 ETF",
        "currency": "TWD",
        "latest_price": 192.5,
        "change_pct": 1.15,
        "industry": "Taiwan Large Cap ETF",
        "history": [186.0, 187.5, 189.0, 188.2, 190.4, 191.0, 192.5],
    },
    "2330": {
        "symbol": "2330",
        "market": "TW",
        "company_name": "台積電",
        "currency": "TWD",
        "latest_price": 1045.0,
        "change_pct": 1.95,
        "industry": "Semiconductors",
        "history": [995.0, 1005.0, 1015.0, 1010.0, 1025.0, 1030.0, 1045.0],
    },
    "9910": {
        "symbol": "9910",
        "market": "TW",
        "company_name": "豐泰",
        "currency": "TWD",
        "latest_price": 138.0,
        "change_pct": -0.72,
        "industry": "Sportswear",
        "history": [141.0, 140.5, 139.8, 139.0, 138.5, 139.0, 138.0],
    },
    "AAPL": {
        "symbol": "AAPL",
        "market": "US",
        "company_name": "Apple Inc.",
        "currency": "USD",
        "latest_price": 234.8,
        "change_pct": 0.86,
        "industry": "Consumer Tech",
        "history": [228.5, 229.0, 230.2, 231.5, 232.0, 233.4, 234.8],
    },
    "NKE": {
        "symbol": "NKE",
        "market": "US",
        "company_name": "NIKE, Inc.",
        "currency": "USD",
        "latest_price": 78.4,
        "change_pct": 0.51,
        "industry": "Sportswear",
        "history": [76.2, 76.8, 77.0, 77.5, 77.9, 78.0, 78.4],
    },
    "VOO": {
        "symbol": "VOO",
        "market": "US",
        "company_name": "Vanguard S&P 500 ETF",
        "currency": "USD",
        "latest_price": 552.0,
        "change_pct": 0.64,
        "industry": "US Broad Market ETF",
        "history": [541.0, 543.5, 545.0, 546.8, 548.5, 550.1, 552.0],
    },
}

DEMO_NEWS_POOL: list[dict[str, Any]] = [
    {
        "title": "晶圓代工先進製程產能利用率維持高檔，AI 晶片需求支撐第四季營收展望",
        "summary": "市場法人關注 3 奈米與 CoWoS 封裝擴產進度，半導體供應鏈資本支出仍是本季財報焦點。",
        "related_symbols": ["2330", "0050"],
        "industry": "Semiconductors",
        "relevance_reason": "與你持有的「2330 台積電」及「0050 台灣50 ETF」高度相關",
        "possible_impact": "有助理解半導體權值股對大盤與 ETF 波動的影響",
        "uncertainty": "實際營收與毛利率仍須視法說會公告與全球總體需求而定",
        "source_url": "https://example.com/demo-news/semiconductor-outlook",
        "published_at": "2026-12-04T08:00:00+08:00",
    },
    {
        "title": "大型運動品牌公布庫存去化進展，機能性鞋款與亞洲市場成為關注重點",
        "summary": "全球運動用品業者持續調整通路庫存，高毛利專業運動裝備需求相對穩健。",
        "related_symbols": ["NKE", "9910"],
        "industry": "Sportswear",
        "relevance_reason": "對應你關注的運動用品產業與生活興趣主題",
        "possible_impact": "可觀察供應鏈代工廠（如製鞋）與品牌商之間的營收連動",
        "uncertainty": "消費景氣與匯率變動可能影響單季獲利表現",
        "source_url": "https://example.com/demo-news/sportswear-inventory",
        "published_at": "2026-12-04T07:30:00+08:00",
    },
    {
        "title": "消費性電子與行動支付生態系持續整合，服務營收比重成法說觀察指標",
        "summary": "硬體換機週期之外，軟體訂閱與電子支付手續費正逐漸成為科技大廠穩定現金流來源。",
        "related_symbols": ["AAPL", "VOO"],
        "industry": "Consumer Tech",
        "relevance_reason": "與你關注的「AAPL Apple」及美國大型科技權值股相關",
        "possible_impact": "了解企業如何透過服務訂閱降低單一硬體銷售波動的風險",
        "uncertainty": "各國反壟斷監管政策與新產品銷售反應仍具變數",
        "source_url": "https://example.com/demo-news/tech-services",
        "published_at": "2026-12-03T22:15:00+08:00",
    },
    {
        "title": "年底 ETF 配息與成分股調整季將至，投資人留意追蹤誤差與費用率",
        "summary": "市值型與高股息 ETF 在年底常進行權重微調，長期持有時總費用率與分散度是重要評估基礎。",
        "related_symbols": ["0050", "VOO"],
        "industry": "Broad Market ETF",
        "relevance_reason": "與你持有的指數型 ETF（0050 / VOO）直接相關",
        "possible_impact": "幫助釐清定期定額與再平衡機制在長期資產配置中的角色",
        "uncertainty": "配息金額與成分股調整不代表未來必然正報酬",
        "source_url": "https://example.com/demo-news/etf-rebalance",
        "published_at": "2026-12-03T18:00:00+08:00",
    },
]


def get_quote(symbol: str) -> dict[str, Any]:
    """Fetch quote from Market Data Adapter (explicitly marked as Demo Data)."""
    sym = symbol.strip().upper()
    now_iso = datetime.now().isoformat(timespec="seconds")
    if sym in DEMO_QUOTES:
        q = DEMO_QUOTES[sym]
        return {
            "symbol": q["symbol"],
            "market": q["market"],
            "company_name": q["company_name"],
            "currency": q["currency"],
            "latest_price": q["latest_price"],
            "change_pct": q["change_pct"],
            "industry": q["industry"],
            "price_updated_at": now_iso,
            "data_source": "demo_market_data",
            "is_demo": True,
        }
    is_tw = sym.isdigit()
    return {
        "symbol": sym,
        "market": "TW" if is_tw else "US",
        "company_name": sym,
        "currency": "TWD" if is_tw else "USD",
        "latest_price": 100.0,
        "change_pct": 0.0,
        "industry": "General",
        "price_updated_at": now_iso,
        "data_source": "demo_market_data",
        "is_demo": True,
    }


def get_history(symbol: str) -> dict[str, Any]:
    """Return 7-point historical price trend for a symbol (Demo Data)."""
    sym = symbol.strip().upper()
    q = DEMO_QUOTES.get(sym)
    prices = q["history"] if q else [98.0, 99.0, 99.5, 100.0, 99.8, 100.2, 100.0]
    return {
        "symbol": sym,
        "currency": q["currency"] if q else ("TWD" if sym.isdigit() else "USD"),
        "prices": prices,
        "labels": ["D-6", "D-5", "D-4", "D-3", "D-2", "D-1", "今日"],
        "data_source": "demo_market_data",
        "is_demo": True,
    }


def compute_portfolio_summary(portfolio: dict[str, Any]) -> dict[str, Any]:
    """Compute position values and unrealized PnL strictly separated by currency."""
    holdings_raw = portfolio.get("holdings", [])
    watchlist_raw = portfolio.get("watchlist", [])

    enriched_holdings: list[dict[str, Any]] = []
    totals_by_currency: dict[str, dict[str, float]] = {}

    for h in holdings_raw:
        quote = get_quote(h["symbol"])
        qty = float(h.get("quantity", 0))
        avg_cost = float(h.get("average_cost", 0))
        latest_price = float(quote["latest_price"])
        currency = h.get("currency") or quote["currency"]

        cost_basis = qty * avg_cost
        market_value = qty * latest_price
        unrealized_pnl = market_value - cost_basis
        pnl_pct = round((unrealized_pnl / cost_basis) * 100.0, 2) if cost_basis > 0 else 0.0

        enriched = {
            **h,
            "company_name": h.get("company_name") or quote["company_name"],
            "market": h.get("market") or quote["market"],
            "currency": currency,
            "latest_price": latest_price,
            "change_pct": quote["change_pct"],
            "price_updated_at": quote["price_updated_at"],
            "data_source": quote["data_source"],
            "is_demo": True,
            "market_value": round(market_value, 2),
            "cost_basis": round(cost_basis, 2),
            "unrealized_pnl": round(unrealized_pnl, 2),
            "unrealized_pnl_pct": pnl_pct,
        }
        enriched_holdings.append(enriched)

        bucket = totals_by_currency.setdefault(
            currency, {"market_value": 0.0, "cost_basis": 0.0, "unrealized_pnl": 0.0, "pnl_pct": 0.0}
        )
        bucket["market_value"] += market_value
        bucket["cost_basis"] += cost_basis
        bucket["unrealized_pnl"] += unrealized_pnl

    for cur, bucket in totals_by_currency.items():
        bucket["market_value"] = round(bucket["market_value"], 2)
        bucket["cost_basis"] = round(bucket["cost_basis"], 2)
        bucket["unrealized_pnl"] = round(bucket["unrealized_pnl"], 2)
        bucket["pnl_pct"] = round((bucket["unrealized_pnl"] / bucket["cost_basis"]) * 100.0, 2) if bucket["cost_basis"] > 0 else 0.0

    enriched_watchlist = [get_quote(w["symbol"] if isinstance(w, dict) else w) for w in watchlist_raw]

    return {
        "holdings": enriched_holdings,
        "watchlist": enriched_watchlist,
        "totals_by_currency": totals_by_currency,
        "data_source": "demo_market_data",
        "is_demo": True,
        "disclaimer": "目前顯示為模擬行情（Demo Data），不同幣別分開計算、未直接加總。",
    }


# Plain-language copy (no jargon, no figures, no buy/sell advice). Used when AI is unavailable
# and as the baseline the AI explanation must stay consistent with.
PLAIN_TEXT_BY_INDUSTRY: dict[str, str] = {
    "Semiconductors": "做晶片的公司最近訂單還是很多，工廠都忙得很滿。你持有的台積電和 0050 會受這類消息影響，但訂單多不代表股價一定會漲，也可能下跌。",
    "Sportswear": "運動品牌最近在清掉賣不完的庫存。這會影響品牌和幫它們做鞋的工廠能賺多少。這是幫你認識這個行業，不是叫你買或賣。",
    "Consumer Tech": "手機、手錶這類產品，賺的錢有一部分來自每月訂閱的服務。你持有的 Apple 可能受這種變化影響，影響多大目前還很難說。",
    "Broad Market ETF": "年底很多基金會調整它們買的股票，也會發放配息。你持有的 0050 可能受影響。這是每年例行的調整，短期上下波動很常見。",
}
DEFAULT_PLAIN_TEXT = "這則消息可能影響你關注的公司，但實際影響多大還不確定，建議先當成認識市場的參考。"

DISCOVERY_LESSONS: dict[str, list[str]] = {
    "disc_sportswear": [
        "運動品牌像是負責設計和行銷的公司，很多鞋子其實是別的工廠幫忙做的。",
        "庫存就是還沒賣掉的貨。堆太多就得打折，賺的錢會變少。",
        "景氣不好時大家會少買運動用品，所以這個行業有起有落，不是穩定一路向上。",
    ],
    "disc_consumer": [
        "日常吃的喝的，不管景氣好壞大家都要買，所以收入通常比較穩定。",
        "有名的品牌可以賣得比較貴，這叫做有定價能力。",
        "喜歡某個品牌，不等於它的股票適合你，這是兩件不同的事。",
    ],
    "disc_etf": [
        "ETF 像一籃子股票，買一份就同時持有很多家公司。",
        "不把雞蛋放在同一個籃子，單一公司出問題時，對你的影響比較小。",
        "分散不等於不會虧，整個市場下跌時，ETF 也會跟著下跌。",
    ],
    "disc_semi": [
        "手機、電腦、汽車裡都有晶片，所以晶片公司的生意跟很多產業連在一起。",
        "蓋晶片工廠要花非常多錢，所以只有少數幾家公司做得起。",
        "晶片需求會有淡旺季，賺得多的時候和少的時候落差可能很大。",
    ],
    "disc_tech": [
        "現在很多科技公司除了賣產品，也靠訂閱和服務持續收錢。",
        "收入來源越分散，單一產品賣不好時受的衝擊越小。",
        "科技公司的消息變化很快，價格上下波動也可能比較大。",
    ],
}

def build_investment_brief(state: dict[str, Any]) -> dict[str, Any]:
    """Build up to 3 curated investment brief items based on holdings, watchlist & interests."""
    portfolio = state.get("portfolio", {})
    dismissed = set(portfolio.get("dismissed_industries", []))
    followed = set(portfolio.get("followed_industries", []))
    held_symbols = {h.get("symbol", "").upper() for h in portfolio.get("holdings", [])}
    watch_symbols = {
        (w.get("symbol", "") if isinstance(w, dict) else str(w)).upper()
        for w in portfolio.get("watchlist", [])
    }
    all_symbols = held_symbols | watch_symbols

    scored: list[tuple[int, dict[str, Any]]] = []
    seen_titles: set[str] = set()
    for item in DEMO_NEWS_POOL:
        if item["title"] in seen_titles or item["industry"] in dismissed:
            continue
        seen_titles.add(item["title"])
        overlap = len(set(item["related_symbols"]) & all_symbols)
        score = overlap * 10 + (5 if item["industry"] in followed else 0)
        scored.append((score, item))

    scored.sort(key=lambda x: x[0], reverse=True)
    top_items = [
        {**x[1], "plain_text": PLAIN_TEXT_BY_INDUSTRY.get(x[1]["industry"], DEFAULT_PLAIN_TEXT)}
        for x in scored[:3]
    ]
    return {
        "type": "investment_brief",
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "is_demo": True,
        "disclaimer": "此處為市場資訊預報與事件提醒，非保證未來股價或報酬之價格預測。",
        "items": top_items,
    }


def generate_investment_discovery(state: dict[str, Any]) -> dict[str, Any]:
    """Generate up to 3 educational industry topics from lifestyle interests (Learning by Living)."""
    goals = state.get("goals", [])
    txs = state.get("transactions", [])
    memories = state.get("agent_memory", {}).get("confirmed_preferences", [])
    joined_text = " ".join(
        [g.get("goal_name", "") for g in goals]
        + [t.get("category", "") + " " + t.get("note", "") for t in txs]
        + [m.get("value", "") for m in memories]
    )

    topics: list[dict[str, Any]] = []
    if any(k in joined_text for k in ("網球", "運動", "比賽", "訓練")):
        topics.append(
            {
                "topic_id": "disc_sportswear",
                "title": "運動用品產業如何獲利？",
                "industry": "Sportswear",
                "category": "產業分析",
                "reason": "與你目前的運動興趣與生活目標相關（僅作產業學習，不代表投資適合度）",
                "related_companies": ["9910 豐泰", "NKE NIKE"],
                "learning_objectives": ["理解品牌商與代工廠營收結構", "認識庫存週期與毛利率", "認識產業競爭與景氣風險"],
                "estimated_minutes": 5,
            }
        )

    if any(k in joined_text for k in ("吃", "飲食", "健康", "早餐", "午餐", "咖啡")):
        topics.append(
            {
                "topic_id": "disc_consumer",
                "title": "日常消費品牌如何建立護城河？",
                "industry": "Consumer Staples",
                "category": "企業財務報表",
                "reason": "從日常飲食與生活消費出發，認識民生消費產業特性",
                "related_companies": ["1216 統一", "AAPL Apple"],
                "learning_objectives": ["認識穩定現金流與定價能力", "看懂營業利益率", "區分消費偏好與投資風險"],
                "estimated_minutes": 5,
            }
        )

    topics.append(
        {
            "topic_id": "disc_etf",
            "title": "新手的第一堂課：市值型 ETF 與分散風險",
            "industry": "Broad Market ETF",
            "category": "股票與 ETF",
            "reason": "建立基礎投資風險觀念，不必猜測單一公司股價",
            "related_companies": ["0050 台灣50", "VOO S&P 500"],
            "learning_objectives": ["理解指數分散與費用率", "認識市場波動與長期紀律", "區分緊急預備金與投資資金"],
            "estimated_minutes": 5,
        }
    )
    fillers = [
        {
            "topic_id": "disc_semi",
            "title": "晶片公司是怎麼賺錢的？",
            "industry": "Semiconductors",
            "category": "產業分析",
            "reason": "你的模擬持倉裡有台積電，可以從它認識這個產業（僅作學習，不代表投資建議）",
            "related_companies": ["2330 台積電"],
            "learning_objectives": ["晶片為什麼到處都用得到", "為什麼只有少數公司做得起", "淡旺季會讓賺錢起伏"],
            "estimated_minutes": 5,
        },
        {
            "topic_id": "disc_tech",
            "title": "手機公司為什麼也在做訂閱服務？",
            "industry": "Consumer Tech",
            "category": "企業財務報表",
            "reason": "你的模擬持倉裡有 Apple，可以從日常用的產品認識公司（僅作學習，不代表投資建議）",
            "related_companies": ["AAPL Apple"],
            "learning_objectives": ["產品收入與服務收入的差別", "收入來源分散的好處", "科技股波動為什麼比較大"],
            "estimated_minutes": 5,
        },
    ]
    have = {t["topic_id"] for t in topics}
    for f in fillers:
        if len(topics) >= 3:
            break
        if f["topic_id"] not in have:
            topics.append(f)
    topics = topics[:3]
    for t in topics:
        t["lesson"] = DISCOVERY_LESSONS.get(t["topic_id"], [])
    return {
        "topics": topics,
        "compliance_note": "消費興趣僅作為金融學習切入點，不構成個人投資適合度評估或買賣建議。",
    }
