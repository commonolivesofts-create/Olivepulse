"""Settings from collector/.env (the key is never in the code)."""

import os
from dataclasses import dataclass, field
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent


class ConfigError(Exception):
    pass


@dataclass(frozen=True)
class Config:
    server_url: str
    collector_key: str
    data_dir: Path
    device_driver: str = "zk"
    device_timezone: str = "Asia/Kolkata"
    device_password: int = 0
    device_timeout: int = 10
    status_port: int = 8765
    sim_users: list = field(default_factory=lambda: ["101", "102", "103"])
    sim_interval: int = 20

    @property
    def tz(self):
        return ZoneInfo(self.device_timezone)


def _int(name, default):
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise ConfigError(f"{name} must be a whole number.") from exc


def load_config(env_file=None):
    load_dotenv(env_file or ROOT / ".env")
    url = os.getenv("OLIVEPULSE_SERVER_URL", "").strip().rstrip("/")
    key = os.getenv("OLIVEPULSE_COLLECTOR_KEY", "").strip()
    if not url.startswith(("http://", "https://")):
        raise ConfigError("Set OLIVEPULSE_SERVER_URL in collector/.env (for example http://localhost:4000).")
    if not key.startswith("opc_") or key == "opc_replace_me":
        raise ConfigError("Set OLIVEPULSE_COLLECTOR_KEY in collector/.env (the key starting with opc_).")
    driver = os.getenv("DEVICE_DRIVER", "zk").strip().lower() or "zk"
    if driver not in ("zk", "sim"):
        raise ConfigError("DEVICE_DRIVER must be zk or sim.")
    timezone = os.getenv("DEVICE_TIMEZONE", "Asia/Kolkata").strip() or "Asia/Kolkata"
    try:
        ZoneInfo(timezone)
    except Exception as exc:
        raise ConfigError(f"Unknown DEVICE_TIMEZONE: {timezone}") from exc
    data_dir = Path(os.getenv("DATA_DIR", "").strip() or ROOT / "data")
    users = [u.strip() for u in os.getenv("SIM_USERS", "101,102,103").split(",") if u.strip()]
    return Config(
        server_url=url,
        collector_key=key,
        data_dir=data_dir,
        device_driver=driver,
        device_timezone=timezone,
        device_password=_int("DEVICE_PASSWORD", 0),
        device_timeout=_int("DEVICE_TIMEOUT", 10),
        status_port=_int("STATUS_PORT", 8765),
        sim_users=users or ["101"],
        sim_interval=max(1, _int("SIM_INTERVAL", 20)),
    )
