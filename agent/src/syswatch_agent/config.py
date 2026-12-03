from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path


@dataclass(frozen=True)
class AgentConfig:
    server_url: str
    machine_id: str
    agent_key: str
    hostname: str
    collect_processes: bool = False
    collect_reliability_events: bool = False


def load_agent_config(path: Path) -> AgentConfig | None:
    if not path.exists():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    return AgentConfig(**data)


def save_agent_config(path: Path, config: AgentConfig) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(asdict(config), indent=2), encoding="utf-8")
