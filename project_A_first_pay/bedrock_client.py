"""
Amazon Bedrock Converse API Client with < 1 RPS Rate Limiter & Full Local Mock/Fallback.
Supports:
  - Option A: AWS_BEARER_TOKEN_BEDROCK (Bearer token, matching prototypes/scripts/test-bedrock.ps1)
  - Option B: AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY + AWS_SESSION_TOKEN (pure stdlib SigV4)
  - Option C: Automatic zero-error Local Mock/Fallback when offline or without AWS credentials
"""

from __future__ import annotations

import datetime
import hashlib
import hmac
import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, Optional

from engine import validate_compliance_text


def _load_dotenv_if_present() -> None:
    """Load key=value pairs from local or workspace root .env without overwriting existing env vars."""
    candidates = [
        Path(__file__).resolve().parent / ".env",
        Path(__file__).resolve().parent.parent / ".env",
    ]
    for env_path in candidates:
        if not env_path.is_file():
            continue
        try:
            for raw_line in env_path.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k and v and not os.environ.get(k):
                    os.environ[k] = v
        except OSError:
            continue


_load_dotenv_if_present()


def _sign(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _get_signature_key(secret_key: str, date_stamp: str, region_name: str, service_name: str) -> bytes:
    k_date = _sign(("AWS4" + secret_key).encode("utf-8"), date_stamp)
    k_region = _sign(k_date, region_name)
    k_service = _sign(k_region, service_name)
    return _sign(k_service, "aws4_request")


class BedrockConverseClient:
    """Thread-safe Bedrock Converse client enforcing strictly < 1 RPS."""

    def __init__(self, min_interval_sec: float = 1.25) -> None:
        self._lock = threading.Lock()
        self._last_call_ts = 0.0
        self._min_interval = max(1.1, min_interval_sec)

    def _get_config(self) -> Dict[str, str]:
        _load_dotenv_if_present()
        return {
            "region": os.environ.get("AWS_REGION", "us-west-2") or "us-west-2",
            "model_id": os.environ.get("BEDROCK_MODEL_ID", "anthropic.claude-sonnet-5-5") or "anthropic.claude-sonnet-5-5",
            "bearer": os.environ.get("AWS_BEARER_TOKEN_BEDROCK", "").strip(),
            "access_key": os.environ.get("AWS_ACCESS_KEY_ID", "").strip(),
            "secret_key": os.environ.get("AWS_SECRET_ACCESS_KEY", "").strip(),
            "session_token": os.environ.get("AWS_SESSION_TOKEN", "").strip(),
        }

    def status(self) -> Dict[str, Any]:
        cfg = self._get_config()
        if cfg["bearer"]:
            auth_mode = "bedrock_bearer"
            live_ready = True
        elif cfg["access_key"] and cfg["secret_key"]:
            auth_mode = "bedrock_sigv4"
            live_ready = True
        else:
            auth_mode = "local_mock_fallback"
            live_ready = False
        return {
            "live_ready": live_ready,
            "auth_mode": auth_mode,
            "region": cfg["region"],
            "model_id": cfg["model_id"],
            "rate_limit_min_interval_sec": self._min_interval,
            "note": (
                "已偵測到 AWS Bedrock 憑證，將以 < 1 RPS 限流模式即時呼叫 Bedrock（失敗時自動降級本機備援）。"
                if live_ready
                else "目前未設定 AWS 金鑰，自動啟用「本機確定性引擎＋白話備援模式」（可 100% 完整展示所有流程）。"
            ),
        }

    def _wait_rate_limit(self) -> None:
        with self._lock:
            now = time.monotonic()
            elapsed = now - self._last_call_ts
            if elapsed < self._min_interval:
                time.sleep(self._min_interval - elapsed)
            self._last_call_ts = time.monotonic()

    def converse(self, system_prompt: str, user_prompt: str, max_tokens: int = 380) -> Dict[str, Any]:
        cfg = self._get_config()
        if not (cfg["bearer"] or (cfg["access_key"] and cfg["secret_key"])):
            return {"ok": False, "source": "mock_fallback", "reason": "no_credentials", "text": ""}

        self._wait_rate_limit()
        region = cfg["region"]
        model_id = cfg["model_id"]
        encoded_model = urllib.parse.quote(model_id, safe=":")
        host = f"bedrock-runtime.{region}.amazonaws.com"
        canonical_uri = f"/model/{encoded_model}/converse"
        url = f"https://{host}{canonical_uri}"

        payload = {
            "system": [{"text": system_prompt}],
            "messages": [{"role": "user", "content": [{"text": user_prompt}]}],
            "inferenceConfig": {"maxTokens": max_tokens, "temperature": 0.25},
        }
        body_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")

        headers: Dict[str, str] = {"Content-Type": "application/json", "Accept": "application/json"}
        if cfg["bearer"]:
            headers["Authorization"] = f"Bearer {cfg['bearer']}"
        else:
            now = datetime.datetime.now(datetime.timezone.utc)
            amz_date = now.strftime("%Y%m%dT%H%M%SZ")
            date_stamp = now.strftime("%Y%m%d")
            payload_hash = hashlib.sha256(body_bytes).hexdigest()

            signed_headers_map = {
                "content-type": "application/json",
                "host": host,
                "x-amz-date": amz_date,
            }
            if cfg["session_token"]:
                signed_headers_map["x-amz-security-token"] = cfg["session_token"]

            sorted_keys = sorted(signed_headers_map.keys())
            canonical_headers = "".join(f"{k}:{signed_headers_map[k]}\n" for k in sorted_keys)
            signed_headers = ";".join(sorted_keys)
            canonical_request = (
                f"POST\n{canonical_uri}\n\n{canonical_headers}\n{signed_headers}\n{payload_hash}"
            )
            credential_scope = f"{date_stamp}/{region}/bedrock/aws4_request"
            string_to_sign = (
                f"AWS4-HMAC-SHA256\n{amz_date}\n{credential_scope}\n"
                + hashlib.sha256(canonical_request.encode("utf-8")).hexdigest()
            )
            signing_key = _get_signature_key(cfg["secret_key"], date_stamp, region, "bedrock")
            signature = hmac.new(signing_key, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

            headers["x-amz-date"] = amz_date
            if cfg["session_token"]:
                headers["x-amz-security-token"] = cfg["session_token"]
            headers["Authorization"] = (
                f"AWS4-HMAC-SHA256 Credential={cfg['access_key']}/{credential_scope}, "
                f"SignedHeaders={signed_headers}, Signature={signature}"
            )

        req = urllib.request.Request(url, data=body_bytes, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            raw_text = data["output"]["message"]["content"][0]["text"]
            return {"ok": True, "source": "bedrock_live", "text": validate_compliance_text(raw_text)}
        except (urllib.error.URLError, urllib.error.HTTPError, KeyError, TimeoutError, ValueError) as exc:
            return {"ok": False, "source": "mock_fallback", "reason": str(exc), "text": ""}

    def polish_plan_explanation(
        self,
        persona_mode: str,
        interest: str,
        plan_result: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Optional AI plain-language concierge summary on top of deterministic numbers."""
        fallback_note = (
            f"白話總結（確定性試算＋本機白話轉譯）：{plan_result['strategy_summary']} "
            f"記住，每一塊錢都已經先幫你扣掉保命錢與近期花費，真正動用的只有「第三鍋閒錢」，"
            f"就算市場遇到最壞情況，你的生活與房租／醫療費也完全不受影響。"
        )
        status = self.status()
        if not status["live_ready"]:
            return {"ai_summary": fallback_note, "engine_used": "local_mock_fallback"}

        sys_prompt = (
            "你是台灣銀行「First Pay 白話理財小幫手」。請用溫暖、完全沒有艱深金融術語的繁體中文，"
            "在 90 字以內向使用者說明這份「核心穩健＋小額興趣衛星」配置為什麼安心。"
            "嚴格禁止：不可出現任何股票代號、不可報明牌、不可說保證獲利、不可改變輸入數字。"
        )
        user_prompt = (
            f"對象模式：{persona_mode}\n興趣：{interest}\n確定性方案摘要：{plan_result['strategy_summary']}"
        )
        res = self.converse(sys_prompt, user_prompt, max_tokens=200)
        if res["ok"] and res["text"].strip():
            return {"ai_summary": res["text"].strip(), "engine_used": "bedrock_live"}
        return {"ai_summary": fallback_note, "engine_used": "local_mock_fallback"}

    def polish_scam_explanation(self, pitch_text: str, det_result: Dict[str, Any]) -> Dict[str, Any]:
        """Optional AI plain-language breakdown for Scam Mirror."""
        fallback = det_result["cashflow_reality_check"]
        if not self.status()["live_ready"]:
            return {"ai_summary": fallback, "engine_used": "local_mock_fallback"}

        sys_prompt = (
            "你是台灣防詐護錢小幫手。請用 80 字以內白話繁體中文，向一般人或長輩解釋為什麼這段話術不合理，"
            "並提醒不要在急迫感下動用保命錢。不得鼓勵任何轉帳或投資。"
        )
        flags_str = "；".join(f["title"] for f in det_result["red_flags"]) or "無明顯紅旗"
        user_prompt = f"可疑話術：{pitch_text[:300]}\n系統已抓到紅旗：{flags_str}\n現金流現況：{fallback}"
        res = self.converse(sys_prompt, user_prompt, max_tokens=200)
        if res["ok"] and res["text"].strip():
            return {"ai_summary": res["text"].strip(), "engine_used": "bedrock_live"}
        return {"ai_summary": fallback, "engine_used": "local_mock_fallback"}


bedrock_client = BedrockConverseClient()
