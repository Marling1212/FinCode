"""Thread-safe JSON persistence for Capital Alter-Ego."""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any, Dict

DATA_DIR = Path(__file__).resolve().parent / "data"
STATE_FILE = DATA_DIR / "profile.json"
_LOCK = threading.RLock()


DEFAULT_PROFILE: Dict[str, Any] = {
    "monthly_income_ntd": 55_000,
    "monthly_burn_ntd": 32_000,
    "emergency_months": 3,
    "risk_stance": "balanced",
    "accounts": [
        {
            "id": "acc_cathay",
            "name": "國泰世華 薪轉活存",
            "kind": "checking",
            "balance_ntd": 280_000,
            "apy_pct": 0.05,
            "is_primary_debit": True,
        },
        {
            "id": "acc_ctbc",
            "name": "中國信託 一般活存",
            "kind": "checking",
            "balance_ntd": 65_000,
            "apy_pct": 0.05,
            "is_primary_debit": False,
        },
        {
            "id": "acc_richart",
            "name": "台新 Richart 數位帳戶",
            "kind": "high_yield",
            "balance_ntd": 50_000,
            "apy_pct": 1.30,
            "is_primary_debit": False,
        },
        {
            "id": "acc_etf",
            "name": "006208 富邦台50",
            "kind": "etf",
            "balance_ntd": 40_000,
            "apy_pct": 8.50,
            "is_primary_debit": False,
        },
    ],
    "completed_action_steps": [],
}


def load_profile() -> Dict[str, Any]:
    with _LOCK:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        if not STATE_FILE.exists():
            save_profile(DEFAULT_PROFILE)
            return json.loads(json.dumps(DEFAULT_PROFILE))
        try:
            with STATE_FILE.open("r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            save_profile(DEFAULT_PROFILE)
            return json.loads(json.dumps(DEFAULT_PROFILE))


def save_profile(profile: Dict[str, Any]) -> Dict[str, Any]:
    with _LOCK:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        tmp = STATE_FILE.with_suffix(".tmp")
        with tmp.open("w", encoding="utf-8") as f:
            json.dump(profile, f, ensure_ascii=False, indent=2)
        tmp.replace(STATE_FILE)
        return profile


def reset_profile() -> Dict[str, Any]:
    return save_profile(json.loads(json.dumps(DEFAULT_PROFILE)))
