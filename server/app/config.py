from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path


def load_env_file(path: Path) -> None:
    """Load simple KEY=VALUE settings without overriding the process environment."""
    if not path.is_file():
        return
    for raw_line in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        key, separator, value = line.partition("=")
        key = key.strip()
        if not separator or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key):
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        os.environ.setdefault(key, value)


def load_project_env() -> None:
    project_root = Path(__file__).resolve().parents[2]
    load_env_file(project_root / ".env")
    load_env_file(project_root / "server" / ".env")


@dataclass(frozen=True)
class Settings:
    host: str
    port: int
    database_path: Path | str
    web_dist_path: Path = Path("../web/dist")
    secure_cookies: bool = False
    database_url: str | None = None
    setup_token: str | None = None
    agent_download_path: Path = Path("./downloads/SysWatch-Agent-Windows.zip")
    # Where to send people for the installer when this server has no local copy,
    # e.g. a GitHub Release asset. The cloud image cannot build the Windows ZIP.
    agent_download_url: str | None = None
    public_url: str = "http://127.0.0.1:8000"
    email_outbox_path: Path = Path("./data/email-outbox.log")
    email_delivery: str = "local"
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = None
    smtp_security: str = "starttls"
    backup_directory: Path = Path("./backups")
    public_deployment: bool = False

    @property
    def database(self) -> Path | str:
        return self.database_url or self.database_path


def get_settings() -> Settings:
    load_project_env()
    database_url = os.getenv("DATABASE_URL") or None
    database_path: Path | str = database_url or Path(
        os.getenv("SYSWATCH_DATABASE_PATH", "./data/syswatch.db")
    ).expanduser()

    return Settings(
        host=os.getenv("SYSWATCH_HOST", "127.0.0.1"),
        port=int(os.getenv("SYSWATCH_PORT", "8000")),
        database_path=database_path,
        web_dist_path=Path(
            os.getenv("SYSWATCH_WEB_DIST_PATH", "../web/dist")
        ).expanduser(),
        secure_cookies=os.getenv("SYSWATCH_SECURE_COOKIES", "false").lower()
        in {"1", "true", "yes", "on"},
        database_url=database_url,
        setup_token=os.getenv("SYSWATCH_SETUP_TOKEN") or None,
        agent_download_path=Path(
            os.getenv(
                "SYSWATCH_AGENT_DOWNLOAD_PATH",
                "./downloads/SysWatch-Agent-Windows.zip",
            )
        ).expanduser(),
        agent_download_url=os.getenv("SYSWATCH_AGENT_DOWNLOAD_URL", "").strip() or None,
        public_url=(
            os.getenv("SYSWATCH_PUBLIC_URL")
            # Render sets this to the service's https://*.onrender.com address.
            or os.getenv("RENDER_EXTERNAL_URL")
            or "http://127.0.0.1:8000"
        ).rstrip("/"),
        email_outbox_path=Path(
            os.getenv("SYSWATCH_EMAIL_OUTBOX_PATH", "./data/email-outbox.log")
        ).expanduser(),
        email_delivery=os.getenv("SYSWATCH_EMAIL_DELIVERY", "local").strip().lower(),
        smtp_host=os.getenv("SYSWATCH_SMTP_HOST") or None,
        smtp_port=int(os.getenv("SYSWATCH_SMTP_PORT", "587")),
        smtp_username=os.getenv("SYSWATCH_SMTP_USERNAME") or None,
        smtp_password=os.getenv("SYSWATCH_SMTP_PASSWORD") or None,
        smtp_from=os.getenv("SYSWATCH_SMTP_FROM") or None,
        smtp_security=os.getenv("SYSWATCH_SMTP_SECURITY", "starttls").strip().lower(),
        backup_directory=Path(
            os.getenv("SYSWATCH_BACKUP_DIRECTORY", "./backups")
        ).expanduser(),
        public_deployment=os.getenv("SYSWATCH_PUBLIC_DEPLOYMENT", "false").lower()
        in {"1", "true", "yes", "on"},
    )

