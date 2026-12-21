"""Environment-based configuration (prefix EMB_)."""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _bool(name: str, default: bool) -> bool:
    v = os.environ.get(name)
    return default if v is None else v.strip().lower() in ("1", "true", "yes", "on")


@dataclass
class Settings:
    database_url: str = field(default_factory=lambda: os.environ.get("EMB_DATABASE_URL", f"sqlite:///{ROOT / 'data' / 'emb001.db'}"))
    admin_token: str = field(default_factory=lambda: os.environ.get("EMB_ADMIN_TOKEN", "dev-admin-token"))
    allow_public_sandbox_control: bool = field(default_factory=lambda: _bool("EMB_PUBLIC_SANDBOX_CONTROL", True))
    run_sandbox: bool = field(default_factory=lambda: _bool("EMB_RUN_SANDBOX", True))
    run_research: bool = field(default_factory=lambda: _bool("EMB_RUN_RESEARCH", True))
    ticks_per_second: float = field(default_factory=lambda: float(os.environ.get("EMB_TICKS_PER_SECOND", "30")))
    snapshot_hz: float = field(default_factory=lambda: float(os.environ.get("EMB_SNAPSHOT_HZ", "12")))
    checkpoint_interval: int = field(default_factory=lambda: int(os.environ.get("EMB_CHECKPOINT_INTERVAL", "3000")))
    sandbox_seed: int = field(default_factory=lambda: int(os.environ.get("EMB_SANDBOX_SEED", "2026")))
    research_seed: int = field(default_factory=lambda: int(os.environ.get("EMB_RESEARCH_SEED", "1001")))
    research_population: int = field(default_factory=lambda: int(os.environ.get("EMB_RESEARCH_POPULATION", "500")))
    cors_origins: list[str] = field(default_factory=lambda: os.environ.get("EMB_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","))
    replay_max_ticks: int = field(default_factory=lambda: int(os.environ.get("EMB_REPLAY_MAX_TICKS", "6000")))
    max_replays: int = field(default_factory=lambda: int(os.environ.get("EMB_MAX_REPLAYS", "3")))
    trial_min_view_ms: int = field(default_factory=lambda: int(os.environ.get("EMB_TRIAL_MIN_VIEW_MS", "2500")))
    trial_ttl_s: int = field(default_factory=lambda: int(os.environ.get("EMB_TRIAL_TTL_S", "120")))
    trials_per_session_per_hour: int = field(default_factory=lambda: int(os.environ.get("EMB_TRIALS_PER_HOUR", "240")))
    sessions_per_ip_per_hour: int = field(default_factory=lambda: int(os.environ.get("EMB_SESSIONS_PER_IP_PER_HOUR", "20")))
    static_dir: str | None = field(default_factory=lambda: os.environ.get("EMB_STATIC_DIR"))
    consent_version: str = "2026-12-v1"

    @property
    def brand(self) -> dict:
        return json.loads((ROOT / "config" / "brand.json").read_text(encoding="utf-8"))


settings = Settings()
