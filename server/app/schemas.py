from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


class ProcessMetric(BaseModel):
    pid: int = Field(ge=0)
    name: str = Field(min_length=1, max_length=255)
    cpu_percent: float = Field(ge=0, le=100)
    memory_percent: float = Field(ge=0, le=100)
    memory_bytes: int = Field(ge=0)


class DriveMetric(BaseModel):
    mountpoint: str = Field(min_length=1, max_length=20)
    total_bytes: int = Field(gt=0)
    used_bytes: int = Field(ge=0)
    percent: float = Field(ge=0, le=100)

    @model_validator(mode="after")
    def validate_drive_usage(self) -> "DriveMetric":
        if self.used_bytes > self.total_bytes:
            raise ValueError("used_bytes cannot exceed total_bytes")
        return self


class ReliabilityEventCreate(BaseModel):
    provider: str = Field(min_length=1, max_length=120)
    event_id: int = Field(ge=0, le=1_000_000)
    record_id: int = Field(gt=0)
    level: int = Field(ge=1, le=2)
    channel: str = Field(pattern="^(System|Application)$")
    occurred_at: datetime

    @field_validator("occurred_at")
    @classmethod
    def require_event_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("occurred_at must include a timezone")
        return value


class MetricSampleCreate(BaseModel):
    hostname: str = Field(min_length=1, max_length=255)
    captured_at: datetime
    cpu_percent: float = Field(ge=0, le=100)
    ram_used_bytes: int = Field(ge=0)
    ram_total_bytes: int = Field(gt=0)
    ram_percent: float = Field(ge=0, le=100)
    disk_used_bytes: int = Field(ge=0)
    disk_total_bytes: int = Field(gt=0)
    disk_percent: float = Field(ge=0, le=100)
    disk_read_bytes: int = Field(default=0, ge=0)
    disk_write_bytes: int = Field(default=0, ge=0)
    network_rx_bytes: int = Field(ge=0)
    network_tx_bytes: int = Field(ge=0)
    uptime_seconds: int = Field(ge=0)
    os_name: str = Field(min_length=1, max_length=100)
    os_version: str = Field(min_length=1, max_length=100)
    agent_version: str = Field(min_length=1, max_length=50)
    top_processes: list[ProcessMetric] = Field(default_factory=list, max_length=10)
    drives: list[DriveMetric] = Field(default_factory=list, max_length=32)
    reliability_events: list[ReliabilityEventCreate] = Field(default_factory=list, max_length=20)
    reliability_monitoring_enabled: bool = False

    @field_validator("hostname")
    @classmethod
    def normalize_hostname(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("hostname must not be blank")
        return normalized

    @field_validator("captured_at")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("captured_at must include a timezone")
        return value

    @model_validator(mode="after")
    def validate_memory_values(self) -> "MetricSampleCreate":
        if self.ram_used_bytes > self.ram_total_bytes:
            raise ValueError("ram_used_bytes cannot exceed ram_total_bytes")
        if self.disk_used_bytes > self.disk_total_bytes:
            raise ValueError("disk_used_bytes cannot exceed disk_total_bytes")
        return self


class MetricSampleResponse(MetricSampleCreate):
    id: int
    received_at: datetime
    disk_read_bytes_per_second: float = Field(default=0, ge=0)
    disk_write_bytes_per_second: float = Field(default=0, ge=0)
    network_rx_bytes_per_second: float = Field(default=0, ge=0)
    network_tx_bytes_per_second: float = Field(default=0, ge=0)


class AgentRegistrationCreate(BaseModel):
    hostname: str = Field(min_length=1, max_length=255)
    display_name: str | None = Field(default=None, min_length=1, max_length=255)

    @field_validator("hostname")
    @classmethod
    def normalize_registration_hostname(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("hostname must not be blank")
        return normalized


class AgentRegistrationResponse(BaseModel):
    machine_id: str
    agent_key: str
    hostname: str
    display_name: str | None


class MachineSummary(BaseModel):
    machine_id: str
    hostname: str
    display_name: str | None
    status: str
    last_seen_at: datetime
    sample_id: int | None
    captured_at: datetime | None
    received_at: datetime | None
    cpu_percent: float | None
    ram_used_bytes: int | None
    ram_total_bytes: int | None
    ram_percent: float | None
    disk_used_bytes: int | None
    disk_total_bytes: int | None
    disk_percent: float | None
    disk_read_bytes: int | None
    disk_write_bytes: int | None
    disk_read_bytes_per_second: float | None
    disk_write_bytes_per_second: float | None
    network_rx_bytes: int | None
    network_tx_bytes: int | None
    network_rx_bytes_per_second: float | None
    network_tx_bytes_per_second: float | None
    uptime_seconds: int | None
    os_name: str | None
    os_version: str | None
    agent_version: str | None
    agent_compatibility: Literal["current", "update_available", "unsupported", "unknown"]
    top_processes: list[ProcessMetric] = Field(default_factory=list)
    drives: list[DriveMetric] = Field(default_factory=list)
    reliability_monitoring_enabled: bool = False


class ReliabilityEventResponse(ReliabilityEventCreate):
    id: int
    machine_id: str
    hostname: str
    received_at: datetime


class AlertRuleResponse(BaseModel):
    id: int
    name: str
    metric: str
    threshold: float
    minimum_duration_seconds: int
    severity: str
    enabled: bool


class AlertRuleUpdate(BaseModel):
    threshold: float = Field(ge=0, le=1_000_000)
    minimum_duration_seconds: int = Field(ge=0, le=3600)
    severity: str = Field(pattern="^(warning|critical)$")
    enabled: bool


class AlertResponse(BaseModel):
    id: int
    machine_id: str
    hostname: str
    rule_name: str
    metric: str
    threshold: float
    severity: str
    status: str
    opened_at: datetime
    acknowledged_at: datetime | None
    resolved_at: datetime | None
    peak_value: float
