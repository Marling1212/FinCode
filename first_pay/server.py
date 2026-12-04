"""Zero-dependency HTTP server & REST API for First Pay V1.0.

Implements all 14 V1.0 API endpoints plus static file serving for the frontend.
"""

from __future__ import annotations

import argparse
import copy
import json
from datetime import date, timedelta
import mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from bedrock_client import bedrock_status, explain_investment_brief, process_agent_chat, propose_dashboard_adaptation
from finance_engine import compute_forecast, compute_goal_metrics, compute_reviews
from market_adapter import (
    DEMO_NEWS_POOL,
    build_investment_brief,
    compute_portfolio_summary,
    generate_investment_discovery,
    get_history,
    get_quote,
)
from store import StateStore, WIDGET_CATALOG

STATIC_DIR = Path(__file__).resolve().parent / "static"


def _deep_merge(target: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    """Recursively merge patch dict into target dict."""
    for k, v in patch.items():
        if isinstance(v, dict) and isinstance(target.get(k), dict):
            _deep_merge(target[k], v)
        else:
            target[k] = v
    return target


def _ai_unlock_status(state: dict[str, Any]) -> dict[str, Any]:
    """Check V1.0 AI Custom Mode unlock readiness based on data completeness."""
    has_goal = len(state.get("goals", [])) > 0
    has_tx = len(state.get("transactions", [])) >= 3
    has_prefs = len(state.get("profile", {}).get("category_preferences", [])) > 0
    has_chat = len(state.get("agent_memory", {}).get("chat_history", [])) > 0
    criteria = {
        "has_confirmed_goal": has_goal,
        "has_transactions": has_tx,
        "has_display_prefs": has_prefs,
        "has_interaction": has_chat,
    }
    score = sum(1 for ok in criteria.values() if ok)
    return {
        "unlocked": score >= 3,
        "score": score,
        "total": 4,
        "criteria": criteria,
    }


def build_full_snapshot(store: StateStore, mode_override: str | None = None) -> dict[str, Any]:
    """Return full hydrated application state + deterministic forecast + reviews + portfolio."""
    state = store.read_state()
    mode = mode_override or state.get("active_mode", "daily")
    if mode not in ("daily", "travel", "goal", "investment"):
        mode = "daily"
    forecast = compute_forecast(state, mode=mode)
    reviews = compute_reviews(state)
    goals_computed = [compute_goal_metrics(g) for g in state.get("goals", [])]
    portfolio_summary = compute_portfolio_summary(state.get("portfolio", {}))
    investment_brief = build_investment_brief(state)
    investment_discovery = generate_investment_discovery(state)
    chart_sym = state.get("portfolio", {}).get("selected_chart_symbol", "2330")
    return {
        **state,
        "goals": goals_computed,
        "forecast": forecast,
        "reviews": reviews,
        "portfolio_summary": portfolio_summary,
        "market_history": get_history(chart_sym),
        "investment_brief": investment_brief,
        "investment_discovery": investment_discovery,
        "widget_catalog": WIDGET_CATALOG,
        "ai_unlock": _ai_unlock_status(state),
    }


class FirstPayHandler(BaseHTTPRequestHandler):
    """REST API & static file handler."""

    store: StateStore = StateStore()

    def log_message(self, format: str, *args: Any) -> None:
        return  # Keep console clean during tests/demo

    def _send_json(self, status: int, payload: Any) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        try:
            data = json.loads(raw)
            return data if isinstance(data, dict) else {}
        except json.JSONDecodeError:
            return {}

    def _serve_static(self, rel_path: str) -> None:
        clean = rel_path.lstrip("/") or "index.html"
        file_path = (STATIC_DIR / clean).resolve()
        if not str(file_path).startswith(str(STATIC_DIR.resolve())) or not file_path.is_file():
            file_path = STATIC_DIR / "index.html"
        if not file_path.is_file():
            self._send_json(404, {"error": "Static file not found"})
            return
        ctype, _ = mimetypes.guess_type(str(file_path))
        data = file_path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", f"{ctype or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _guarded(self, route: Any) -> None:
        """Run a route; any unexpected error becomes a JSON 500 instead of a dropped connection."""
        try:
            route()
        except (BrokenPipeError, ConnectionResetError):
            return
        except Exception as exc:  # noqa: BLE001
            try:
                self._send_json(500, {"error": f"server_error:{type(exc).__name__}"})
            except Exception:  # noqa: BLE001
                pass

    def do_GET(self) -> None:
        self._guarded(self._route_GET)

    def do_POST(self) -> None:
        self._guarded(self._route_POST)

    def do_PATCH(self) -> None:
        self._guarded(self._route_PATCH)

    def do_DELETE(self) -> None:
        self._guarded(self._route_DELETE)

    def _route_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path == "/api/health":
            self._send_json(200, {"ok": True, "service": "first_pay_v1", "bedrock": bedrock_status()})
            return
        if path in ("/state", "/api/state"):
            mode = qs.get("mode", [None])[0]
            self._send_json(200, build_full_snapshot(self.store, mode_override=mode))
            return
        if path == "/profile":
            state = self.store.read_state()
            self._send_json(200, {"profile": state["profile"], "onboarding_completed": state["onboarding_completed"]})
            return
        if path == "/transactions":
            state = self.store.read_state()
            self._send_json(200, {"transactions": state["transactions"]})
            return
        if path == "/budgets":
            state = self.store.read_state()
            self._send_json(200, {"budgets": state["budgets"]})
            return
        if path == "/goals":
            state = self.store.read_state()
            self._send_json(200, {"goals": [compute_goal_metrics(g) for g in state["goals"]]})
            return
        if path == "/forecast":
            state = self.store.read_state()
            mode = qs.get("mode", [None])[0]
            self._send_json(200, compute_forecast(state, mode=mode))
            return
        if path == "/agent/memory":
            state = self.store.read_state()
            self._send_json(
                200,
                {
                    "agent_memory": state["agent_memory"],
                    "data_source_policy": state["data_source_policy"],
                },
            )
            return
        if path == "/reviews":
            state = self.store.read_state()
            self._send_json(200, compute_reviews(state))
            return
        if path == "/api/market/quote":
            sym = qs.get("symbol", ["2330"])[0]
            self._send_json(200, get_quote(sym))
            return
        if path == "/api/market/history":
            sym = qs.get("symbol", ["2330"])[0]
            self._send_json(200, get_history(sym))
            return
        if path == "/api/market/news":
            self._send_json(200, {"is_demo": True, "items": DEMO_NEWS_POOL})
            return
        if path == "/api/portfolio":
            state = self.store.read_state()
            self._send_json(200, compute_portfolio_summary(state.get("portfolio", {})))
            return

        # Serve frontend static files
        self._serve_static(path)

    def _route_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        body = self._read_json()

        if path == "/mode":
            mode = body.get("mode", "daily")
            if mode not in ("daily", "travel", "goal", "investment"):
                self._send_json(400, {"error": "Invalid mode"})
                return
            state = self.store.read_state()
            state["active_mode"] = mode
            self.store.write_state(state)
            self._send_json(200, build_full_snapshot(self.store))
            return

        if path == "/transactions":
            amount = float(body.get("amount", 0) or 0)
            if amount <= 0:
                self._send_json(400, {"error": "Amount must be positive"})
                return
            state = self.store.read_state()
            tx_type = body.get("type", "expense")
            mode = body.get("mode") or state.get("active_mode", "daily")
            tx = {
                "id": self.store.new_id("tx"),
                "type": tx_type if tx_type in ("expense", "income") else "expense",
                "amount": int(round(amount)),
                "category": str(body.get("category") or "其他"),
                "note": str(body.get("note") or ""),
                "mode": mode,
                "timestamp": str(body.get("timestamp") or self.store.now_iso()),
                "source": str(body.get("source") or "manual"),
            }
            state["transactions"].insert(0, tx)
            # Update available balance deterministically for non-travel TWD transactions
            if mode != "travel":
                bal = float(state["profile"].get("available_balance") or 0)
                if tx["type"] == "expense":
                    state["profile"]["available_balance"] = max(0, int(round(bal - tx["amount"])))
                else:
                    state["profile"]["available_balance"] = int(round(bal + tx["amount"]))
            self.store.write_state(state)
            self._send_json(201, {"transaction": tx, "snapshot": build_full_snapshot(self.store)})
            return

        if path == "/budgets":
            state = self.store.read_state()
            _deep_merge(state["budgets"], body)
            self.store.write_state(state)
            self._send_json(200, {"budgets": state["budgets"], "snapshot": build_full_snapshot(self.store)})
            return

        if path == "/goals":
            goal_name = str(body.get("goal_name") or "").strip()
            target_amount = float(body.get("target_amount", 0) or 0)
            if not goal_name or target_amount <= 0:
                self._send_json(400, {"error": "goal_name and positive target_amount are required"})
                return
            state = self.store.read_state()
            goal = {
                "id": self.store.new_id("goal"),
                "goal_name": goal_name,
                "target_amount": int(round(target_amount)),
                "current_amount": int(round(float(body.get("current_amount", 0) or 0))),
                "duration_months": int(body.get("duration_months", 3) or 3),
                "target_date": body.get("target_date"),
                "currency": str(body.get("currency") or "TWD"),
                "status": "active",
                "source": str(body.get("source") or "manual"),
            }
            state["goals"].append(goal)
            self.store.write_state(state)
            self._send_json(201, {"goal": compute_goal_metrics(goal), "snapshot": build_full_snapshot(self.store)})
            return

        if path == "/agent/chat":
            msg = str(body.get("message") or "").strip()
            if not msg:
                self._send_json(400, {"error": "message is required"})
                return
            state = self.store.read_state()
            result = process_agent_chat(msg, state)
            now = self.store.now_iso()
            state["agent_memory"]["chat_history"].append({"role": "user", "content": msg, "timestamp": now})
            state["agent_memory"]["chat_history"].append({"role": "assistant", "content": result.get("reply", ""), "timestamp": now})
            if result.get("proposal"):
                state["dashboard"]["pending_proposal"] = result["proposal"]
            self.store.write_state(state)
            self._send_json(200, {**result, "snapshot": build_full_snapshot(self.store)})
            return

        if path in ("/dashboard/propose", "/api/dashboard/propose"):
            state = self.store.read_state()
            hint = str(body.get("hint") or "")
            proposal = propose_dashboard_adaptation(state, focus_hint=hint)
            state["dashboard"]["pending_proposal"] = proposal
            self.store.write_state(state)
            self._send_json(200, {"proposal": proposal, "snapshot": build_full_snapshot(self.store)})
            return

        if path in ("/dashboard/apply", "/api/dashboard/apply"):
            state = self.store.read_state()
            proposal = body.get("proposal") or state["dashboard"].get("pending_proposal")
            if not proposal:
                self._send_json(400, {"error": "No proposal to apply"})
                return
            target_mode = proposal.get("active_mode") or proposal.get("mode") or state.get("active_mode", "daily")
            if target_mode not in ("daily", "travel", "goal", "investment"):
                target_mode = state.get("active_mode", "daily")
            current_cfg = copy.deepcopy(state["dashboard"]["mode_configs"].get(target_mode, {}))
            prev_map = state["dashboard"].setdefault("previous_mode_configs", {})
            prev_map[target_mode] = current_cfg
            reason = proposal.get("adaptation_reason") or proposal.get("reason") or "使用者確認套用"
            new_config = {
                "mode": target_mode,
                "widgets": proposal.get("widgets", current_cfg.get("widgets", [])),
                "categories": proposal.get("categories", current_cfg.get("categories", [])),
                "reason": reason,
                "trial_days": int(proposal.get("trial_days", 3)),
            }
            state["dashboard"]["mode_configs"][target_mode] = new_config
            state["dashboard"]["pending_proposal"] = None
            travel = proposal.get("travel")
            if isinstance(travel, dict):
                try:
                    days = int(travel.get("days") or 0)
                except (TypeError, ValueError):
                    days = 0
                if 1 <= days <= 60:  # dates are computed here, never by the AI
                    trip = state["budgets"].setdefault("travel", {})
                    state["dashboard"]["previous_travel"] = copy.deepcopy(trip)
                    start = date.today()
                    trip["start_date"] = start.isoformat()
                    trip["end_date"] = (start + timedelta(days=days - 1)).isoformat()
                    trip["destination"] = str(travel.get("destination") or trip.get("destination") or "旅行")[:20]
                    if isinstance(travel.get("budget_amount"), (int, float)) and travel["budget_amount"] > 0:
                        trip["budget_amount"] = int(travel["budget_amount"])
                    if travel.get("currency") in ("JPY", "TWD", "USD"):
                        trip["currency"] = travel["currency"]
            state["dashboard"]["active_trial"] = {
                "mode": target_mode,
                "started_at": self.store.now_iso(),
                "trial_days": new_config["trial_days"],
                "reason": reason,
            }
            if new_config.get("categories"):
                state["profile"]["category_preferences"] = list(new_config["categories"])
            state["active_mode"] = target_mode
            patch = proposal.get("memory_patch")
            if isinstance(patch, dict) and state.get("data_source_policy", {}).get("ai_memory_enabled", True):
                prefs = state["agent_memory"]["confirmed_preferences"]
                key, value = str(patch.get("key") or "偏好紀錄"), str(patch.get("value") or "")
                if value and not any(m.get("key") == key and m.get("value") == value for m in prefs):
                    prefs.append({"id": self.store.new_id("mem"), "key": key, "value": value, "confirmed": True})
            state["agent_memory"]["adaptation_history"].append(
                {
                    "action": "apply",
                    "mode": target_mode,
                    "reason": reason,
                    "widgets": new_config["widgets"],
                    "timestamp": self.store.now_iso(),
                }
            )
            self.store.write_state(state)
            self._send_json(200, {"applied": new_config, "snapshot": build_full_snapshot(self.store)})
            return

        if path in ("/dashboard/rollback", "/api/dashboard/rollback"):
            state = self.store.read_state()
            target_mode = body.get("mode") or state.get("active_mode", "daily")
            prev_map = state["dashboard"].get("previous_mode_configs", {})
            prev = prev_map.pop(target_mode, None)
            if not prev:
                state["dashboard"]["pending_proposal"] = None
                self.store.write_state(state)
                self._send_json(200, {"rolled_back": False, "snapshot": build_full_snapshot(self.store)})
                return
            state["dashboard"]["mode_configs"][target_mode] = prev
            state["dashboard"]["pending_proposal"] = None
            state["dashboard"]["active_trial"] = None
            prev_travel = state["dashboard"].pop("previous_travel", None)
            if prev_travel and target_mode == "travel":
                state["budgets"]["travel"] = prev_travel
            if prev.get("categories"):
                state["profile"]["category_preferences"] = list(prev["categories"])
            state["agent_memory"]["adaptation_history"].append(
                {"action": "rollback", "mode": target_mode, "timestamp": self.store.now_iso()}
            )
            self.store.write_state(state)
            self._send_json(200, {"rolled_back": True, "mode": target_mode, "snapshot": build_full_snapshot(self.store)})
            return

        if path == "/api/portfolio/holdings":
            symbol = str(body.get("symbol") or "").strip().upper()
            qty = float(body.get("quantity", 0) or 0)
            avg_cost = float(body.get("average_cost", 0) or 0)
            if not symbol or qty <= 0 or avg_cost < 0:
                self._send_json(400, {"error": "symbol and positive quantity are required"})
                return
            quote = get_quote(symbol)
            state = self.store.read_state()
            holding = {
                "id": self.store.new_id("holding"),
                "symbol": symbol,
                "market": str(body.get("market") or quote["market"]),
                "company_name": str(body.get("company_name") or quote["company_name"]),
                "quantity": qty,
                "average_cost": avg_cost,
                "currency": str(body.get("currency") or quote["currency"]),
            }
            state.setdefault("portfolio", {}).setdefault("holdings", []).append(holding)
            state["portfolio"]["selected_chart_symbol"] = symbol
            self.store.write_state(state)
            self._send_json(201, {"holding": holding, "snapshot": build_full_snapshot(self.store)})
            return

        if path == "/api/portfolio/watchlist":
            state = self.store.read_state()
            pf = state.setdefault("portfolio", {})
            if "selected_chart_symbol" in body:
                pf["selected_chart_symbol"] = str(body["selected_chart_symbol"]).strip().upper()
            if "follow_industry" in body:
                ind = str(body["follow_industry"]).strip()
                if ind and ind not in pf.setdefault("followed_industries", []):
                    pf["followed_industries"].append(ind)
                if ind in pf.get("dismissed_industries", []):
                    pf["dismissed_industries"].remove(ind)
            if "dismiss_industry" in body:
                ind = str(body["dismiss_industry"]).strip()
                if ind and ind not in pf.setdefault("dismissed_industries", []):
                    pf["dismissed_industries"].append(ind)
            if "symbol" in body:
                sym = str(body["symbol"]).strip().upper()
                wl = pf.setdefault("watchlist", [])
                if body.get("action") == "remove":
                    pf["watchlist"] = [s for s in wl if s != sym]
                elif sym and sym not in wl:
                    wl.append(sym)
            self.store.write_state(state)
            self._send_json(200, {"snapshot": build_full_snapshot(self.store)})
            return

        if path == "/api/agent/investment-brief":
            state = self.store.read_state()
            brief = build_investment_brief(state)
            if body.get("plain"):  # on-demand AI wording (Step 3); the default path stays zero-token
                res = explain_investment_brief(brief.get("items", []))
                for item, text in zip(brief["items"], res["plain"]):
                    item["plain_text"] = text
                brief["plain_provider"] = res["provider"]
                if res.get("fallback_reason"):
                    brief["plain_fallback_reason"] = res["fallback_reason"]
            self._send_json(200, brief)
            return

        if path == "/api/agent/investment-discovery":
            state = self.store.read_state()
            self._send_json(200, generate_investment_discovery(state))
            return

        if path == "/api/learning/records":
            topic_title = str(body.get("topic_title") or body.get("topic") or "").strip()
            if not topic_title:
                self._send_json(400, {"error": "topic_title is required"})
                return
            state = self.store.read_state()
            rec = {
                "topic_id": str(body.get("topic_id") or self.store.new_id("topic")),
                "topic_title": topic_title,
                "category": str(body.get("category") or "產業分析"),
                "duration_minutes": int(body.get("duration_minutes", 5) or 5),
                "completed": bool(body.get("completed", True)),
                "understanding_status": str(body.get("understanding_status") or "understood"),
                "completed_at": self.store.now_iso(),
            }
            state.setdefault("learning_records", []).insert(0, rec)
            state.setdefault("knowledge_logs", []).insert(
                0, {"id": rec["topic_id"], "topic": topic_title, "understanding": "high", "completed_at": rec["completed_at"]}
            )
            self.store.write_state(state)
            self._send_json(201, {"record": rec, "snapshot": build_full_snapshot(self.store)})
            return

        if path == "/rewards/claim":
            event_id = str(body.get("event_id") or "").strip()
            if not event_id:
                self._send_json(400, {"error": "event_id is required"})
                return
            state = self.store.read_state()
            rewards = state["rewards"]
            if event_id in rewards.get("claimed_event_ids", []):
                self._send_json(200, {"claimed": False, "duplicate": True, "rewards": rewards, "snapshot": build_full_snapshot(self.store)})
                return
            rewards.setdefault("claimed_event_ids", []).append(event_id)
            rewards["water_count"] = int(rewards.get("water_count", 0)) + 1
            unlocked_new = None
            plant_pool = ["向日葵幼苗", "小雛菊盆栽", "多肉石蓮花", "黃金葛", "櫻花小樹"]
            if rewards["water_count"] >= int(rewards.get("target_count", 7)):
                unlocked_new = rewards.get("current_plant", "向日葵幼苗")
                rewards.setdefault("unlocked_plants", []).append(unlocked_new)
                rewards["water_count"] = 0
                idx = len(rewards["unlocked_plants"]) % len(plant_pool)
                rewards["current_plant"] = plant_pool[idx]
            self.store.write_state(state)
            self._send_json(200, {"claimed": True, "unlocked_plant": unlocked_new, "rewards": rewards, "snapshot": build_full_snapshot(self.store)})
            return

        if path == "/knowledge":
            topic = str(body.get("topic") or "").strip()
            if not topic:
                self._send_json(400, {"error": "topic is required"})
                return
            state = self.store.read_state()
            entry = {
                "id": self.store.new_id("know"),
                "topic": topic,
                "understanding": str(body.get("understanding") or "high"),
                "completed_at": self.store.now_iso(),
            }
            state.setdefault("knowledge_logs", []).insert(0, entry)
            self.store.write_state(state)
            self._send_json(201, {"entry": entry, "snapshot": build_full_snapshot(self.store)})
            return

        if path == "/demo/reset":
            mode = body.get("mode", "seed")
            if mode == "onboarding":
                self.store.reset_blank_onboarding()
            else:
                self.store.reset_seed()
            self._send_json(200, build_full_snapshot(self.store))
            return

        self._send_json(404, {"error": f"Unknown endpoint: {path}"})

    def _route_PATCH(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        body = self._read_json()

        if path == "/profile":
            state = self.store.read_state()
            if "onboarding_completed" in body:
                state["onboarding_completed"] = bool(body.pop("onboarding_completed"))
            if "categories" in body and isinstance(body["categories"], list):
                state["profile"]["category_preferences"] = body.pop("categories")
            _deep_merge(state["profile"], body)
            self.store.write_state(state)
            self._send_json(200, build_full_snapshot(self.store))
            return

        if path == "/budgets":
            state = self.store.read_state()
            _deep_merge(state["budgets"], body)
            self.store.write_state(state)
            self._send_json(200, build_full_snapshot(self.store))
            return

        if path.startswith("/transactions/"):
            tx_id = path.split("/", 2)[2]
            state = self.store.read_state()
            for tx in state["transactions"]:
                if tx["id"] == tx_id:
                    old_amt = int(tx["amount"])
                    old_type = tx["type"]
                    for field in ("amount", "category", "note", "mode", "type", "timestamp"):
                        if field in body:
                            tx[field] = int(round(float(body[field]))) if field == "amount" else body[field]
                    # Adjust available_balance delta if non-travel
                    if tx.get("mode") != "travel":
                        bal = int(state["profile"].get("available_balance") or 0)
                        bal += old_amt if old_type == "expense" else -old_amt
                        bal -= int(tx["amount"]) if tx["type"] == "expense" else -int(tx["amount"])
                        state["profile"]["available_balance"] = max(0, bal)
                    self.store.write_state(state)
                    self._send_json(200, {"transaction": tx, "snapshot": build_full_snapshot(self.store)})
                    return
            self._send_json(404, {"error": "Transaction not found"})
            return

        if path.startswith("/goals/"):
            goal_id = path.split("/", 2)[2]
            state = self.store.read_state()
            for g in state["goals"]:
                if g["id"] == goal_id:
                    for field in ("goal_name", "target_amount", "current_amount", "duration_months", "target_date", "status"):
                        if field in body:
                            if field in ("target_amount", "current_amount"):
                                g[field] = int(round(float(body[field])))
                            else:
                                g[field] = body[field]
                    self.store.write_state(state)
                    self._send_json(200, {"goal": compute_goal_metrics(g), "snapshot": build_full_snapshot(self.store)})
                    return
            self._send_json(404, {"error": "Goal not found"})
            return

        if path == "/agent/memory":
            state = self.store.read_state()
            if "data_source_policy" in body and isinstance(body["data_source_policy"], dict):
                _deep_merge(state["data_source_policy"], body["data_source_policy"])
            action = body.get("action")
            if action == "add":
                state["agent_memory"]["confirmed_preferences"].append(
                    {
                        "id": self.store.new_id("mem"),
                        "key": str(body.get("key") or "個人備忘"),
                        "value": str(body.get("value") or ""),
                        "confirmed": True,
                    }
                )
            elif action == "update":
                mem_id = body.get("id")
                for m in state["agent_memory"]["confirmed_preferences"]:
                    if m["id"] == mem_id:
                        if "key" in body:
                            m["key"] = str(body["key"])
                        if "value" in body:
                            m["value"] = str(body["value"])
            elif action == "delete":
                mem_id = body.get("id")
                state["agent_memory"]["confirmed_preferences"] = [
                    m for m in state["agent_memory"]["confirmed_preferences"] if m["id"] != mem_id
                ]
            self.store.write_state(state)
            self._send_json(200, build_full_snapshot(self.store))
            return

        if path.startswith("/api/portfolio/holdings/"):
            holding_id = path.split("/", 4)[4]
            state = self.store.read_state()
            for h in state.get("portfolio", {}).get("holdings", []):
                if h["id"] == holding_id:
                    if "quantity" in body:
                        h["quantity"] = float(body["quantity"])
                    if "average_cost" in body:
                        h["average_cost"] = float(body["average_cost"])
                    self.store.write_state(state)
                    self._send_json(200, {"holding": h, "snapshot": build_full_snapshot(self.store)})
                    return
            self._send_json(404, {"error": "Holding not found"})
            return

        self._send_json(404, {"error": f"Unknown PATCH endpoint: {path}"})

    def _route_DELETE(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path.startswith("/transactions/"):
            tx_id = path.split("/", 2)[2]
            state = self.store.read_state()
            target = next((t for t in state["transactions"] if t["id"] == tx_id), None)
            if not target:
                self._send_json(404, {"error": "Transaction not found"})
                return
            state["transactions"] = [t for t in state["transactions"] if t["id"] != tx_id]
            if target.get("mode") != "travel":
                bal = int(state["profile"].get("available_balance") or 0)
                if target["type"] == "expense":
                    state["profile"]["available_balance"] = bal + int(target["amount"])
                else:
                    state["profile"]["available_balance"] = max(0, bal - int(target["amount"]))
            self.store.write_state(state)
            self._send_json(200, {"deleted": tx_id, "snapshot": build_full_snapshot(self.store)})
            return

        if path.startswith("/goals/"):
            goal_id = path.split("/", 2)[2]
            state = self.store.read_state()
            before = len(state["goals"])
            state["goals"] = [g for g in state["goals"] if g["id"] != goal_id]
            if len(state["goals"]) == before:
                self._send_json(404, {"error": "Goal not found"})
                return
            self.store.write_state(state)
            self._send_json(200, {"deleted": goal_id, "snapshot": build_full_snapshot(self.store)})
            return

        if path.startswith("/api/portfolio/holdings/"):
            holding_id = path.split("/", 4)[4]
            state = self.store.read_state()
            holdings = state.get("portfolio", {}).get("holdings", [])
            before = len(holdings)
            state.setdefault("portfolio", {})["holdings"] = [h for h in holdings if h["id"] != holding_id]
            if len(state["portfolio"]["holdings"]) == before:
                self._send_json(404, {"error": "Holding not found"})
                return
            self.store.write_state(state)
            self._send_json(200, {"deleted": holding_id, "snapshot": build_full_snapshot(self.store)})
            return

        self._send_json(404, {"error": f"Unknown DELETE endpoint: {path}"})


def run_server(host: str = "127.0.0.1", port: int = 8501) -> None:
    """Start the First Pay V1.0 HTTP server."""
    server = ThreadingHTTPServer((host, port), FirstPayHandler)
    print(f"First Pay V1.0 running at http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down First Pay V1.0...")
    finally:
        server.server_close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="First Pay V1.0 Server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8501)
    args = parser.parse_args()
    run_server(host=args.host, port=args.port)
