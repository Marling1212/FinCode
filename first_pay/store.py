"""Thread-safe JSON persistence and seed data for First Pay V1.0."""

from __future__ import annotations

import copy
import json
import threading
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent / "data"
STATE_FILE = DATA_DIR / "state.json"

WIDGET_CATALOG = {
    "daily_budget": {"title": "每日預算卡", "description": "今日剩餘可用金額"},
    "income_schedule": {"title": "入帳卡", "description": "收入金額與日期"},
    "expense_categories": {"title": "消費分類卡", "description": "自訂分類及支出"},
    "cashflow_forecast": {"title": "財務預報卡", "description": "未來金流及資金缺口"},
    "goal_progress": {"title": "目標進度卡", "description": "金額與完成比例"},
    "travel_budget": {"title": "旅行預算卡", "description": "剩餘天數與每日額度"},
    "piggy_bank": {"title": "金庫卡", "description": "累積預留的預算"},
    "daily_summary": {"title": "每日回顧卡", "description": "當日收入、支出"},
    "agent_insight": {"title": "AI 回饋卡", "description": "提醒、解釋及行動選項"},
}

DEFAULT_MODE_CONFIGS = {
    "daily": {
        "mode": "daily",
        "widgets": ["daily_budget", "cashflow_forecast", "expense_categories", "income_schedule", "daily_summary", "agent_insight"],
        "categories": ["吃的", "穿的", "其他"],
    },
    "travel": {
        "mode": "travel",
        "widgets": ["travel_budget", "cashflow_forecast", "expense_categories", "daily_summary", "agent_insight"],
        "categories": ["吃的", "交通", "紀念品", "其他"],
    },
    "goal": {
        "mode": "goal",
        "widgets": ["goal_progress", "piggy_bank", "cashflow_forecast", "daily_budget", "agent_insight"],
        "categories": ["吃的", "穿的", "其他"],
    },
    "ai_custom": {
        "mode": "ai_custom",
        "widgets": ["daily_budget", "expense_categories", "goal_progress", "agent_insight"],
        "categories": ["吃的", "穿的", "其他"],
        "reason": "依據你的日常偏好與目標所組合的起始專屬配置",
        "trial_days": 3,
    },
}


def build_seed_state(today: date | None = None) -> dict[str, Any]:
    """Create a realistic 1-week synthetic dataset for First Pay V1.0 Demo."""
    today = today or date.today()
    next_income = (today + timedelta(days=2)).isoformat()

    def _ts(days_ago: int, hhmm: str = "12:30:00") -> str:
        d = (today - timedelta(days=days_ago)).isoformat()
        return f"{d}T{hhmm}"

    return {
        "version": "1.0",
        "onboarding_completed": True,
        "active_mode": "daily",
        "data_source_policy": {
            "default_source": "simulated",
            "ai_memory_enabled": True,
            "allow_proactive_suggestions": True,
        },
        "profile": {
            "nickname": "小安",
            "life_stage": "student",
            "finance_experience": "excel_simple",
            "finance_needs": ["daily_budget", "goal_saving", "travel_control"],
            "available_balance": 18500,
            "expected_income": 12000,
            "next_income_date": next_income,
            "budget_period": "monthly",
            "budget_amount": 15000,
            "category_preferences": ["吃的", "穿的", "其他"],
            "onboarding_answers": {
                "life_priority": "把生活費管好，同時存錢準備比賽與旅行",
                "money_habit": "習慣簡單記帳、看剩餘額度",
                "top_question": "今天還能花多少、月底會不會不夠",
                "reminder_preference": "早晚各一次溫和提醒",
            },
            "reminder_preferences": {
                "notification_enabled": True,
                "reminder_frequency": "twice_daily",
                "morning_reminder_time": "08:00",
                "evening_reminder_time": "21:00",
                "weekly_review_enabled": True,
                "monthly_review_enabled": True,
                "timezone": "Asia/Taipei",
            },
        },
        "budgets": {
            "daily_limit": 520,
            "piggy_bank_balance": 3200,
            "essential_expenses": [
                {
                    "id": "ess_rent",
                    "name": "宿舍／房租分攤",
                    "amount": 5500,
                    "date": (today + timedelta(days=4)).isoformat(),
                    "paid": False,
                },
                {
                    "id": "ess_phone",
                    "name": "電信費",
                    "amount": 499,
                    "date": (today + timedelta(days=6)).isoformat(),
                    "paid": False,
                },
            ],
            "travel": {
                "destination": "東京五日自由行",
                "budget_amount": 35000,
                "currency": "JPY",
                "start_date": today.isoformat(),
                "end_date": (today + timedelta(days=4)).isoformat(),
            },
        },
        "goals": [
            {
                "id": "goal_tennis",
                "goal_name": "購買網球拍",
                "target_amount": 15000,
                "current_amount": 12000,
                "duration_months": 3,
                "target_date": (today + timedelta(days=45)).isoformat(),
                "currency": "TWD",
                "status": "active",
                "source": "simulated",
            }
        ],
        "transactions": [
            {
                "id": "tx_01",
                "type": "expense",
                "amount": 110,
                "category": "吃的",
                "note": "早餐蛋餅與豆漿",
                "mode": "daily",
                "timestamp": _ts(6, "08:30:00"),
                "source": "simulated",
            },
            {
                "id": "tx_02",
                "type": "expense",
                "amount": 260,
                "category": "吃的",
                "note": "晚餐便當與水果",
                "mode": "daily",
                "timestamp": _ts(5, "19:10:00"),
                "source": "simulated",
            },
            {
                "id": "tx_03",
                "type": "expense",
                "amount": 580,
                "category": "穿的",
                "note": "運動短袖",
                "mode": "daily",
                "timestamp": _ts(4, "16:20:00"),
                "source": "simulated",
            },
            {
                "id": "tx_04",
                "type": "expense",
                "amount": 180,
                "category": "吃的",
                "note": "能量飲與香蕉",
                "mode": "daily",
                "timestamp": _ts(3, "14:00:00"),
                "source": "simulated",
            },
            {
                "id": "tx_05",
                "type": "expense",
                "amount": 145,
                "category": "吃的",
                "note": "雞胸肉沙拉",
                "mode": "daily",
                "timestamp": _ts(2, "12:15:00"),
                "source": "simulated",
            },
            {
                "id": "tx_06",
                "type": "expense",
                "amount": 320,
                "category": "其他",
                "note": "網球拍握把布",
                "mode": "daily",
                "timestamp": _ts(1, "17:40:00"),
                "source": "simulated",
            },
            {
                "id": "tx_07",
                "type": "expense",
                "amount": 120,
                "category": "吃的",
                "note": "午餐麵食",
                "mode": "daily",
                "timestamp": _ts(0, "12:10:00"),
                "source": "simulated",
            },
            {
                "id": "tx_08",
                "type": "expense",
                "amount": 4200,
                "category": "吃的",
                "note": "築地海鮮丼",
                "mode": "travel",
                "timestamp": _ts(0, "11:30:00"),
                "source": "simulated",
            },
        ],
        "agent_memory": {
            "confirmed_preferences": [
                {"id": "mem_1", "key": "記帳習慣", "value": "偏好 3 次點擊內完成極簡記帳", "confirmed": True},
                {"id": "mem_2", "key": "近期生活重心", "value": "準備網球校隊比賽，注重飲食與運動花費", "confirmed": True},
                {"id": "mem_3", "key": "介面深度", "value": "優先看今日可用預算與目標進度，不喜歡複雜圖表", "confirmed": True},
            ],
            "adaptation_history": [],
            "chat_history": [
                {
                    "role": "assistant",
                    "content": "早安！今天預計還有預算可以安心安排。如果有新的花費或生活計畫變動，隨時跟我說。",
                    "timestamp": _ts(0, "08:00:00"),
                }
            ],
        },
        "dashboard": {
            "mode_configs": copy.deepcopy(DEFAULT_MODE_CONFIGS),
            "pending_proposal": None,
            "previous_custom_config": None,
            "active_trial": None,
        },
        "rewards": {
            "scheme": "garden",
            "water_count": 3,
            "target_count": 7,
            "current_plant": "向日葵幼苗",
            "unlocked_plants": ["薄荷小盆栽"],
            "claimed_event_ids": ["seed_day_1", "seed_day_2", "seed_day_3"],
        },
        "knowledge_logs": [
            {
                "id": "know_1",
                "topic": "什麼是「可用預算」與「必要支出隔離」？",
                "understanding": "high",
                "completed_at": _ts(2, "21:15:00"),
            }
        ],
    }


class StateStore:
    """Thread-safe file-backed store for First Pay V1.0."""

    def __init__(self, path: Path = STATE_FILE) -> None:
        self.path = path
        self._lock = threading.Lock()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if not self.path.exists():
            self.write_state(build_seed_state())

    def read_state(self) -> dict[str, Any]:
        """Read and return a deep copy of the current persisted state."""
        with self._lock:
            if not self.path.exists():
                state = build_seed_state()
                self._write_unlocked(state)
                return copy.deepcopy(state)
            with self.path.open("r", encoding="utf-8") as f:
                return json.load(f)

    def write_state(self, state: dict[str, Any]) -> dict[str, Any]:
        """Persist state atomically."""
        with self._lock:
            self._write_unlocked(state)
            return copy.deepcopy(state)

    def _write_unlocked(self, state: dict[str, Any]) -> None:
        tmp = self.path.with_suffix(".tmp")
        with tmp.open("w", encoding="utf-8") as f:
            json.dump(state, f, ensure_ascii=False, indent=2)
        tmp.replace(self.path)

    def reset_seed(self) -> dict[str, Any]:
        """Reset state to clean 1-week synthetic Demo seed."""
        return self.write_state(build_seed_state())

    def reset_blank_onboarding(self) -> dict[str, Any]:
        """Reset to fresh user state so Onboarding (F01) can be demonstrated from scratch."""
        state = build_seed_state()
        state["onboarding_completed"] = False
        state["transactions"] = []
        state["goals"] = []
        state["agent_memory"]["confirmed_preferences"] = []
        state["agent_memory"]["adaptation_history"] = []
        state["rewards"] = {
            "scheme": "garden",
            "water_count": 0,
            "target_count": 7,
            "current_plant": "小綠芽",
            "unlocked_plants": [],
            "claimed_event_ids": [],
        }
        return self.write_state(state)

    @staticmethod
    def new_id(prefix: str) -> str:
        """Generate short unique IDs for transactions, goals, and events."""
        return f"{prefix}_{uuid.uuid4().hex[:8]}"

    @staticmethod
    def now_iso() -> str:
        """Return local ISO timestamp truncated to seconds."""
        return datetime.now().isoformat(timespec="seconds")
