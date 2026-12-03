"""Configuration loader for HuaNan BizGuard SME Copilot.

Reads environment variables and optional .env files (project-local or repo root)
without requiring external dependencies.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = PROJECT_DIR.parent


def _parse_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key:
            values[key] = val
    return values


@dataclass(frozen=True)
class BedrockConfig:
    region: str
    model_id: str
    bearer_token: str
    access_key_id: str
    secret_access_key: str
    session_token: str
    min_interval_seconds: float = 1.25

    @property
    def auth_mode(self) -> str:
        if self.bearer_token:
            return "bearer_token"
        if self.access_key_id and self.secret_access_key:
            return "iam_sigv4"
        return "local_fallback"

    @property
    def is_cloud_configured(self) -> bool:
        return self.auth_mode != "local_fallback"


def load_bedrock_config() -> BedrockConfig:
    """Load Bedrock config from process env first, then .env files."""
    merged: dict[str, str] = {}
    for env_path in (REPO_ROOT / ".env", PROJECT_DIR / ".env"):
        merged.update(_parse_env_file(env_path))

    def get_var(name: str, default: str = "") -> str:
        val = os.environ.get(name, "").strip()
        if val:
            return val
        return merged.get(name, default).strip()

    return BedrockConfig(
        region=get_var("AWS_REGION", "us-west-2"),
        model_id=get_var("BEDROCK_MODEL_ID", "anthropic.claude-sonnet-5-5"),
        bearer_token=get_var("AWS_BEARER_TOKEN_BEDROCK", ""),
        access_key_id=get_var("AWS_ACCESS_KEY_ID", ""),
        secret_access_key=get_var("AWS_SECRET_ACCESS_KEY", ""),
        session_token=get_var("AWS_SESSION_TOKEN", ""),
    )
