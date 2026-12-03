from __future__ import annotations

import asyncio
import hashlib
import csv
import io
import logging
import secrets
import re
import statistics
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import AsyncIterator, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from pydantic import BaseModel, Field

from app.alert_emails import run_alert_email_loop
from app.weekly_summary import send_weekly_summary
from app.config import Settings, get_settings
from app.database import (
    database_is_healthy,
    count_active_admins,
    count_users,
    consume_agent_enrollment_token,
    change_user_password,
    clear_machine_telemetry,
    create_agent_enrollment_token,
    create_account_token,
    create_audit_log,
    create_health_check_run,
    create_user,
    create_user_session,
    delete_machine,
    delete_user_account,
    delete_user_session,
    get_user_by_session,
    get_user_for_login,
    get_user_by_email,
    get_latest_metric_sample,
    get_machine_daily_summary,
    get_notification_preferences,
    get_platform_overview,
    get_retention_overview,
    get_machine_metric_history,
    get_alert_rules,
    get_alert_context,
    get_agent_enrollment_status,
    get_alerts,
    get_report_samples,
    acknowledge_alert,
    list_machines,
    list_audit_logs,
    list_health_check_runs,
    list_baseline_samples,
    list_metric_timestamps,
    list_reliability_events,
    list_users,
    authenticate_agent,
    initialize_database,
    insert_metric_sample,
    register_machine,
    revoke_agent_key,
    set_user_active,
    reset_password_with_token,
    verify_email_with_token,
    update_user_email,
    update_user_profile,
    update_machine_display_name,
    update_notification_preferences,
    prune_old_metric_samples,
    prune_expired_security_records,
    update_alert_rule,
)
from app.security import (
    hash_password,
    hash_token,
    new_device_code,
    new_token,
    normalize_device_code,
    verify_password,
)
from app.rate_limit import InMemoryRateLimiter, RateLimitExceeded
from app.pdf_report import build_performance_pdf
from app.maintenance import create_verified_sqlite_backup
from app.email_delivery import EmailDeliveryError, deliver_email, smtp_is_configured
from app.email_templates import EmailContent, render_email
from app.schemas import (
    AgentRegistrationCreate,
    AgentRegistrationResponse,
    AlertResponse,
    AlertRuleResponse,
    AlertRuleUpdate,
    MachineSummary,
    MetricSampleCreate,
    MetricSampleResponse,
    ReliabilityEventResponse,
)


class HealthResponse(BaseModel):
    status: Literal["healthy", "unhealthy"]
    service: str
    version: str
    database: Literal["connected", "unavailable"]


class BaselineMetricResponse(BaseModel):
    average: float
    median: float
    p90: float


class MachineBaselineResponse(BaseModel):
    machine_id: str
    hours: Literal[24, 168]
    sample_count: int
    ready: bool
    cpu_percent: BaselineMetricResponse | None = None
    ram_percent: BaselineMetricResponse | None = None
    disk_activity_bytes_per_second: BaselineMetricResponse | None = None
    network_activity_bytes_per_second: BaselineMetricResponse | None = None


class MachineDailySummaryResponse(BaseModel):
    machine_id: str
    hours: Literal[24, 168] = 24
    sample_count: int
    coverage_percent: float
    average_cpu_percent: float | None = None
    peak_cpu_percent: float | None = None
    average_ram_percent: float | None = None
    peak_ram_percent: float | None = None
    peak_disk_percent: float | None = None
    alerts_opened: int
    alerts_resolved: int
    active_alerts: int
    reliability_events: int
    first_sample_at: str | None = None
    latest_sample_at: str | None = None
    status: Literal["clear", "review", "incomplete", "no_data"]
    headline: str
    summary: str
    recommendation: str


class AlertContextResponse(BaseModel):
    alert: AlertResponse
    samples: list[MetricSampleResponse]
    reliability_events: list[ReliabilityEventResponse]
    window_start: datetime
    window_end: datetime


class MonitoringCoverageResponse(BaseModel):
    machine_id: str
    hours: Literal[1, 24, 168]
    expected_samples: int
    received_samples: int
    coverage_percent: float
    largest_gap_seconds: float
    first_sample_at: str | None
    latest_sample_at: str | None
    status: Literal["complete", "partial", "sparse", "no_data"]


class AgentReleaseResponse(BaseModel):
    recommended_version: str
    minimum_supported_version: str
    download_url: str
    download_available: bool = True
    automatic_updates: bool = False


class UserResponse(BaseModel):
    id: int
    username: str
    display_name: str
    role: Literal["admin", "viewer"]
    is_active: bool
    email: str | None = None
    email_verified: bool = False
    created_at: str


class AdminUserResponse(UserResponse):
    device_count: int


class PlatformOverviewResponse(BaseModel):
    total_users: int
    active_users: int
    total_devices: int
    online_devices: int
    metric_samples: int
    health_checks: int


class BackupSummaryResponse(BaseModel):
    filename: str
    size_bytes: int
    created_at: str


class MaintenanceStatusResponse(BaseModel):
    backend: Literal["sqlite", "postgresql"]
    retention_days: int
    metric_samples: int
    reliability_events: int
    expired_metric_samples: int
    expired_reliability_events: int
    database_bytes: int | None
    backup_supported: bool
    backups: list[BackupSummaryResponse]


class RetentionCleanupRequest(BaseModel):
    confirmation: Literal["PRUNE"]


class RetentionCleanupResponse(BaseModel):
    metric_samples_deleted: int
    reliability_events_deleted: int


class PublicReadinessCheckResponse(BaseModel):
    key: str
    label: str
    passed: bool
    detail: str


class PublicReadinessResponse(BaseModel):
    ready: bool
    public_deployment_enabled: bool
    checks: list[PublicReadinessCheckResponse]


class AuditLogResponse(BaseModel):
    id: int
    actor_user_id: int | None
    actor_username: str
    action: str
    target_type: str
    target_id: str | None
    details: str | None
    created_at: str


class AuthStatusResponse(BaseModel):
    setup_required: bool
    setup_token_required: bool
    authenticated: bool
    user: UserResponse | None = None


class LoginRequest(BaseModel):
    username: str
    password: str


class UserCreateRequest(BaseModel):
    username: str
    display_name: str
    password: str
    role: Literal["admin", "viewer"]


class InitialSetupRequest(UserCreateRequest):
    setup_token: str | None = None


class PublicRegistrationRequest(BaseModel):
    username: str
    display_name: str
    password: str
    email: str | None = Field(default=None, max_length=254)


class EmailUpdateRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)


class ForgotPasswordRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)


class TokenRequest(BaseModel):
    token: str = Field(min_length=20, max_length=512)


class ResetPasswordRequest(TokenRequest):
    new_password: str = Field(min_length=10, max_length=256)


class MessageResponse(BaseModel):
    message: str


class UserActiveUpdate(BaseModel):
    is_active: bool


class ProfileUpdate(BaseModel):
    display_name: str = Field(min_length=2, max_length=80)


class NotificationPreferences(BaseModel):
    browser_notifications_enabled: bool
    notify_critical: bool
    notify_warning: bool
    email_alerts_enabled: bool = False
    weekly_summary_enabled: bool = False
    updated_at: str | None = None


class NotificationPreferencesUpdate(BaseModel):
    browser_notifications_enabled: bool
    notify_critical: bool
    notify_warning: bool
    email_alerts_enabled: bool = False
    weekly_summary_enabled: bool = False


class MachineDisplayNameUpdate(BaseModel):
    display_name: str = Field(min_length=1, max_length=80)


class MachineIdentityResponse(BaseModel):
    machine_id: str
    hostname: str
    display_name: str


class TelemetryClearRequest(BaseModel):
    confirmation: Literal["CLEAR"]


class TelemetryClearResponse(BaseModel):
    machine_id: str
    metric_samples_deleted: int
    reliability_events_deleted: int
    alerts_deleted: int


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=10, max_length=256)


class AccountDeletionRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    confirmation: Literal["DELETE"]


class HealthCheckCreate(BaseModel):
    score: int = Field(ge=0, le=100)
    latency_ms: float = Field(ge=0, le=60_000)
    responsiveness_score: int = Field(ge=0, le=100)
    compute_score: int = Field(ge=0, le=100)
    browser: str = Field(min_length=1, max_length=100)
    logical_processors: int = Field(ge=0, le=1024)
    device_memory_gb: float | None = Field(default=None, ge=0, le=4096)


class HealthCheckResponse(HealthCheckCreate):
    id: int
    created_at: str


class EnrollmentTokenResponse(BaseModel):
    enrollment_token: str
    device_code: str
    request_id: int
    expires_at: str


class DeviceLinkStatusResponse(BaseModel):
    status: Literal["pending", "connected", "expired"]
    expires_at: str


settings = get_settings()
logger = logging.getLogger("syswatch.email")
SESSION_COOKIE_NAME = "syswatch_session"
SESSION_HOURS = 12
rate_limiter = InMemoryRateLimiter()
RECOMMENDED_AGENT_VERSION = "0.24.0"
# Literal 422: Starlette renamed its constant (ENTITY -> CONTENT) and older versions lack the new name.
HTTP_422_UNPROCESSABLE = 422
MINIMUM_AGENT_VERSION = "0.4.0"


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):  # type: ignore[no-untyped-def]
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
        response.headers["X-Permitted-Cross-Domain-Policies"] = "none"
        if settings.secure_cookies:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        if request.url.path.startswith("/api/v1/"):
            response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'"
        )
        return response


def build_public_readiness(target: Settings) -> PublicReadinessResponse:
    postgres_ready = isinstance(target.database_path, str) and target.database_path.startswith(("postgresql://", "postgres://"))
    checks = [
        PublicReadinessCheckResponse(
            key="database",
            label="PostgreSQL database",
            passed=postgres_ready,
            detail="Configured for PostgreSQL." if postgres_ready else "Public hosting cannot use the local SQLite file.",
        ),
        PublicReadinessCheckResponse(
            key="https",
            label="HTTPS public URL",
            passed=target.public_url.startswith("https://"),
            detail="Public URL uses HTTPS." if target.public_url.startswith("https://") else "Set SYSWATCH_PUBLIC_URL to the final https:// address.",
        ),
        PublicReadinessCheckResponse(
            key="cookies",
            label="Secure session cookies",
            passed=target.secure_cookies,
            detail="Secure cookies and HSTS are enabled." if target.secure_cookies else "Set SYSWATCH_SECURE_COOKIES=true behind HTTPS.",
        ),
        PublicReadinessCheckResponse(
            key="setup_secret",
            label="First-admin setup secret",
            passed=bool(target.setup_token and len(target.setup_token) >= 32),
            detail="A sufficiently long setup secret is configured." if target.setup_token and len(target.setup_token) >= 32 else "Set a random SYSWATCH_SETUP_TOKEN of at least 32 characters.",
        ),
        PublicReadinessCheckResponse(
            key="agent_bundle",
            label="Windows monitor download",
            passed=agent_download_available(target),
            detail="The Windows monitor bundle is available." if agent_download_available(target) else "Build the Windows monitor bundle, or set SYSWATCH_AGENT_DOWNLOAD_URL to where it is published.",
        ),
        PublicReadinessCheckResponse(
            key="email_delivery",
            label="Transactional email delivery",
            passed=smtp_is_configured(target),
            detail=(
                "Authenticated SMTP delivery is configured for verification and password-reset messages."
                if smtp_is_configured(target)
                else "Configure authenticated SMTP delivery; the local outbox is not safe public delivery."
            ),
        ),
        PublicReadinessCheckResponse(
            key="privacy_pages",
            label="Privacy and terms pages",
            passed=True,
            detail="Public privacy, terms, retention, and monitoring-limit explanations are included.",
        ),
    ]
    return PublicReadinessResponse(
        ready=all(check.passed for check in checks),
        public_deployment_enabled=target.public_deployment,
        checks=checks,
    )


def validate_public_deployment(target: Settings) -> None:
    if not target.public_deployment:
        return
    readiness = build_public_readiness(target)
    blockers = [check.label for check in readiness.checks if not check.passed]
    if blockers:
        raise RuntimeError(
            "Unsafe public deployment blocked. Resolve Admin readiness checks: "
            + ", ".join(blockers)
        )


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    validate_public_deployment(settings)
    initialize_database(settings.database_path)
    prune_old_metric_samples(settings.database_path, retention_days=7)
    prune_expired_security_records(settings.database_path)
    rate_limiter.clear()
    alert_email_task = asyncio.create_task(run_alert_email_loop(lambda: settings))
    try:
        yield
    finally:
        alert_email_task.cancel()


app = FastAPI(
    title="SysWatch API",
    version="0.38.0",
    description="Local-first monitoring API for SysWatch.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5173", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["*"],
)
app.add_middleware(SecurityHeadersMiddleware)


@app.get("/api/health", response_model=HealthResponse, tags=["system"])
def health(response: Response) -> HealthResponse:
    database_healthy = database_is_healthy(settings.database_path)

    if not database_healthy:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return HealthResponse(
        status="healthy" if database_healthy else "unhealthy",
        service="syswatch-api",
        version=app.version,
        database="connected" if database_healthy else "unavailable",
    )


def hash_agent_key(agent_key: str) -> str:
    return hashlib.sha256(agent_key.encode("utf-8")).hexdigest()


def public_user(user: dict) -> UserResponse:
    return UserResponse.model_validate(user)


def session_user(request: Request) -> dict | None:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        return None
    return get_user_by_session(settings.database_path, hash_token(token))


def require_user(request: Request) -> dict:
    user = session_user(request)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in to access the SysWatch dashboard",
        )
    return user


def require_admin(user: dict = Depends(require_user)) -> dict:
    if user["role"] != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access is required",
        )
    return user


def owner_scope(user: dict) -> int | None:
    """Platform Administrators can inspect all records; Users are owner-scoped."""
    return None if user["role"] == "admin" else int(user["id"])


def summarize_baseline(values: list[float]) -> BaselineMetricResponse:
    ordered = sorted(values)
    p90_index = max(0, min(len(ordered) - 1, int((len(ordered) - 1) * 0.9 + 0.999999)))
    return BaselineMetricResponse(
        average=round(statistics.fmean(ordered), 2),
        median=round(statistics.median(ordered), 2),
        p90=round(ordered[p90_index], 2),
    )


USERNAME_PATTERN = re.compile(r"[A-Za-z0-9._-]+")


def validate_new_user(request: UserCreateRequest) -> None:
    if not (3 <= len(request.username.strip()) <= 50):
        raise HTTPException(status_code=422, detail="Username must contain 3 to 50 characters")
    if not USERNAME_PATTERN.fullmatch(request.username.strip()):
        raise HTTPException(
            status_code=422,
            detail="Username can only use letters, numbers, periods, underscores, and hyphens",
        )
    if not (2 <= len(request.display_name.strip()) <= 80):
        raise HTTPException(status_code=422, detail="Display name must contain 2 to 80 characters")
    if len(request.password) < 10:
        raise HTTPException(status_code=422, detail="Password must contain at least 10 characters")


def parse_agent_version(value: str) -> tuple[int, int, int] | None:
    match = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?", value.strip())
    return tuple(int(part) for part in match.groups()) if match else None


def classify_agent_version(
    value: str | None,
) -> Literal["current", "update_available", "unsupported", "unknown"]:
    if not value:
        return "unknown"
    current = parse_agent_version(value)
    minimum = parse_agent_version(MINIMUM_AGENT_VERSION)
    recommended = parse_agent_version(RECOMMENDED_AGENT_VERSION)
    if current is None or minimum is None or recommended is None:
        return "unknown"
    if current < minimum:
        return "unsupported"
    if current < recommended:
        return "update_available"
    return "current"


def normalize_email(value: str) -> str:
    email = value.strip().casefold()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(status_code=422, detail="Enter a valid email address")
    return email


def send_account_link(
    user: dict,
    purpose: Literal["verify_email", "reset_password"],
    *,
    suppress_delivery_error: bool = False,
) -> bool:
    email = user.get("email")
    if not email:
        return False
    token = new_token()
    expires_in = timedelta(hours=24 if purpose == "verify_email" else 1)
    create_account_token(
        settings.database_path,
        user_id=int(user["id"]),
        purpose=purpose,
        token_hash=hash_token(token),
        expires_at=(datetime.now(timezone.utc) + expires_in).isoformat(),
    )
    parameter = "verify_token" if purpose == "verify_email" else "reset_token"
    link = f"{settings.public_url}/dashboard?{parameter}={token}"
    subject = "Verify your SysWatch email" if purpose == "verify_email" else "Reset your SysWatch password"
    action = "verify your email" if purpose == "verify_email" else "reset your password"
    expires_text = "24 hours" if purpose == "verify_email" else "1 hour"
    html = render_email(EmailContent(
        preheader=f"Open the link to {action}. It expires in {expires_text}.",
        heading="Verify your email address" if purpose == "verify_email" else "Reset your password",
        intro=[
            f"Hi {user.get('display_name') or user.get('username')},",
            "Confirm this address so SysWatch can email you alerts and weekly summaries."
            if purpose == "verify_email"
            else "We received a request to reset your SysWatch password. Choose a new one with the button below.",
        ],
        button_label="Verify email" if purpose == "verify_email" else "Choose a new password",
        button_url=link,
        notes=[
            f"This single-use link expires in {expires_text}.",
            "If you did not request this, you can ignore this email. Nothing will change.",
        ],
        footer="You received this because this address was entered in SysWatch.",
    ))
    try:
        deliver_email(
            settings,
            recipient=email,
            subject=subject,
            message=f"Open this single-use link to {action}: {link}\n\nThis link expires in {expires_text}. If you did not request it, you can ignore this message.",
            html=html,
        )
        return True
    except EmailDeliveryError:
        logger.exception("Could not deliver %s account message", purpose)
        if suppress_delivery_error:
            return False
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email delivery is temporarily unavailable. Try again later.",
        ) from None


def enforce_rate_limit(key: str, *, limit: int, window_seconds: int) -> None:
    try:
        rate_limiter.check(key, limit=limit, window_seconds=window_seconds)
    except RateLimitExceeded as error:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Try again later.",
            headers={"Retry-After": str(error.retry_after_seconds)},
        ) from error


def issue_session(response: Response, user_id: int) -> None:
    token = new_token()
    expires_at = datetime.now(timezone.utc) + timedelta(hours=SESSION_HOURS)
    create_user_session(
        settings.database_path,
        user_id=user_id,
        token_hash=hash_token(token),
        expires_at=expires_at.isoformat(),
    )
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_HOURS * 3600,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="strict",
        path="/",
    )


@app.get("/api/v1/auth/status", response_model=AuthStatusResponse, tags=["auth"])
def auth_status(request: Request) -> AuthStatusResponse:
    setup_required = count_users(settings.database_path) == 0
    user = session_user(request)
    return AuthStatusResponse(
        setup_required=setup_required,
        setup_token_required=setup_required and settings.setup_token is not None,
        authenticated=user is not None,
        user=public_user(user) if user is not None else None,
    )


@app.post("/api/v1/auth/setup", response_model=UserResponse, status_code=201, tags=["auth"])
def setup_admin(request: InitialSetupRequest, response: Response) -> UserResponse:
    if count_users(settings.database_path) != 0:
        raise HTTPException(status_code=409, detail="Initial administrator setup is already complete")
    enforce_rate_limit("auth:setup", limit=10, window_seconds=600)
    if request.role != "admin":
        raise HTTPException(status_code=422, detail="The first user must be an administrator")
    if settings.setup_token is not None and (
        request.setup_token is None
        or not secrets.compare_digest(request.setup_token, settings.setup_token)
    ):
        raise HTTPException(status_code=401, detail="Invalid first-run setup token")
    validate_new_user(request)
    user = create_user(
        settings.database_path,
        username=request.username.strip(),
        display_name=request.display_name.strip(),
        password_hash=hash_password(request.password),
        role="admin",
    )
    if user is None:
        raise HTTPException(status_code=409, detail="Username or email is already in use")
    create_audit_log(
        settings.database_path,
        actor_user_id=int(user["id"]),
        actor_username=user["username"],
        action="platform.initialized",
        target_type="user",
        target_id=str(user["id"]),
        details="First Platform Administrator created",
    )
    issue_session(response, user["id"])
    return public_user(user)


@app.post("/api/v1/auth/login", response_model=UserResponse, tags=["auth"])
def login(request: LoginRequest, response: Response) -> UserResponse:
    normalized_username = request.username.strip().casefold()
    enforce_rate_limit(f"auth:login:{normalized_username}", limit=5, window_seconds=300)
    user = get_user_for_login(settings.database_path, request.username.strip())
    if user is None or not verify_password(request.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    issue_session(response, user["id"])
    return public_user(user)


@app.post("/api/v1/auth/register", response_model=UserResponse, status_code=201, tags=["auth"])
def register_user(request: PublicRegistrationRequest, response: Response) -> UserResponse:
    if count_users(settings.database_path) == 0:
        raise HTTPException(
            status_code=409,
            detail="The Platform Administrator must complete initial setup first",
        )
    normalized_username = request.username.strip().casefold()
    enforce_rate_limit(f"auth:register:{normalized_username}", limit=5, window_seconds=3600)
    values = UserCreateRequest(
        username=request.username,
        display_name=request.display_name,
        password=request.password,
        role="viewer",
    )
    validate_new_user(values)
    user = create_user(
        settings.database_path,
        username=values.username.strip(),
        display_name=values.display_name.strip(),
        password_hash=hash_password(values.password),
        role="viewer",
        email=normalize_email(request.email) if request.email else None,
    )
    if user is None:
        raise HTTPException(status_code=409, detail="Username or email is already in use")
    create_audit_log(
        settings.database_path,
        actor_user_id=int(user["id"]),
        actor_username=user["username"],
        action="account.registered",
        target_type="user",
        target_id=str(user["id"]),
        details="Public User account created",
    )
    if user.get("email"):
        send_account_link(user, "verify_email", suppress_delivery_error=True)
    issue_session(response, user["id"])
    return public_user(user)


@app.put("/api/v1/me/email", response_model=UserResponse, tags=["auth"])
def put_my_email(
    update: EmailUpdateRequest,
    user: dict = Depends(require_user),
) -> UserResponse:
    email = normalize_email(update.email)
    updated = update_user_email(settings.database_path, int(user["id"]), email)
    if updated is None:
        raise HTTPException(status_code=409, detail="Email address is already in use")
    send_account_link(updated, "verify_email", suppress_delivery_error=True)
    return public_user(updated)


@app.post(
    "/api/v1/auth/request-email-verification",
    response_model=MessageResponse,
    tags=["auth"],
)
def request_email_verification(user: dict = Depends(require_user)) -> MessageResponse:
    if not user.get("email"):
        raise HTTPException(status_code=409, detail="Add an email address first")
    if bool(user.get("email_verified")):
        return MessageResponse(message="Email address is already verified")
    enforce_rate_limit(
        f"auth:verify-email:{user['id']}",
        limit=5,
        window_seconds=3600,
    )
    send_account_link(user, "verify_email")
    return MessageResponse(message="Verification instructions were sent")


@app.post("/api/v1/auth/verify-email", response_model=MessageResponse, tags=["auth"])
def verify_email(request: TokenRequest) -> MessageResponse:
    enforce_rate_limit(
        f"auth:verify-token:{hash_token(request.token)}",
        limit=10,
        window_seconds=3600,
    )
    if not verify_email_with_token(settings.database_path, hash_token(request.token)):
        raise HTTPException(status_code=400, detail="Verification link is invalid or expired")
    return MessageResponse(message="Email address verified")


@app.post(
    "/api/v1/auth/forgot-password",
    response_model=MessageResponse,
    status_code=202,
    tags=["auth"],
)
def forgot_password(request: ForgotPasswordRequest) -> MessageResponse:
    email = normalize_email(request.email)
    enforce_rate_limit(f"auth:forgot:{email}", limit=5, window_seconds=3600)
    user = get_user_by_email(settings.database_path, email)
    if user is not None:
        send_account_link(user, "reset_password", suppress_delivery_error=True)
    return MessageResponse(
        message="If that email belongs to an active account, password-reset instructions were sent"
    )


@app.post("/api/v1/auth/reset-password", response_model=MessageResponse, tags=["auth"])
def reset_password(request: ResetPasswordRequest) -> MessageResponse:
    enforce_rate_limit(
        f"auth:reset-token:{hash_token(request.token)}",
        limit=10,
        window_seconds=3600,
    )
    if not reset_password_with_token(
        settings.database_path,
        hash_token(request.token),
        hash_password(request.new_password),
    ):
        raise HTTPException(status_code=400, detail="Password-reset link is invalid or expired")
    return MessageResponse(message="Password updated. Sign in with your new password")


@app.post("/api/v1/auth/logout", status_code=204, tags=["auth"])
def logout(request: Request, response: Response) -> Response:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if token:
        delete_user_session(settings.database_path, hash_token(token))
    response.delete_cookie(SESSION_COOKIE_NAME, path="/")
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@app.patch("/api/v1/me", response_model=UserResponse, tags=["auth"])
def patch_profile(update: ProfileUpdate, user: dict = Depends(require_user)) -> UserResponse:
    display_name = update.display_name.strip()
    if len(display_name) < 2:
        raise HTTPException(status_code=422, detail="Display name must contain at least 2 characters")
    profile = update_user_profile(
        settings.database_path,
        int(user["id"]),
        display_name,
    )
    if profile is None:
        raise HTTPException(status_code=404, detail="User not found")
    return public_user(profile)


@app.get(
    "/api/v1/me/notification-preferences",
    response_model=NotificationPreferences,
    tags=["alerts"],
)
def notification_preferences(user: dict = Depends(require_user)) -> NotificationPreferences:
    return NotificationPreferences.model_validate(
        get_notification_preferences(settings.database_path, int(user["id"]))
    )


@app.put(
    "/api/v1/me/notification-preferences",
    response_model=NotificationPreferences,
    tags=["alerts"],
)
def put_notification_preferences(
    update: NotificationPreferencesUpdate,
    user: dict = Depends(require_user),
) -> NotificationPreferences:
    preferences = update_notification_preferences(
        settings.database_path,
        int(user["id"]),
        update.model_dump(),
    )
    return NotificationPreferences.model_validate(preferences)


@app.post(
    "/api/v1/me/weekly-summary/send",
    response_model=MessageResponse,
    tags=["alerts"],
)
def send_my_weekly_summary(user: dict = Depends(require_user)) -> MessageResponse:
    """Send this week's summary right away (handy for checking what it looks like)."""
    if not user.get("email") or not user.get("email_verified"):
        raise HTTPException(status_code=409, detail="Add and verify an email address first")
    enforce_rate_limit(f"weekly-summary:{user['id']}", limit=3, window_seconds=3600)
    try:
        send_weekly_summary(settings, user)
    except EmailDeliveryError:
        logger.exception("Could not send weekly summary on request")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email delivery is temporarily unavailable. Try again later.",
        ) from None
    return MessageResponse(message=f"Weekly summary sent to {user['email']}")


@app.post("/api/v1/auth/change-password", status_code=204, tags=["auth"])
def post_change_password(
    update: PasswordChangeRequest,
    response: Response,
    user: dict = Depends(require_user),
) -> Response:
    stored = get_user_for_login(settings.database_path, user["username"])
    if stored is None or not verify_password(update.current_password, stored["password_hash"]):
        raise HTTPException(status_code=401, detail="Current password is incorrect")
    if verify_password(update.new_password, stored["password_hash"]):
        raise HTTPException(status_code=422, detail="New password must be different")
    if not change_user_password(
        settings.database_path,
        int(user["id"]),
        hash_password(update.new_password),
    ):
        raise HTTPException(status_code=404, detail="User not found")
    response.delete_cookie(SESSION_COOKIE_NAME, path="/")
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@app.delete("/api/v1/me", status_code=204, tags=["auth"])
def delete_my_account(
    deletion: AccountDeletionRequest,
    response: Response,
    user: dict = Depends(require_user),
) -> Response:
    if user["role"] == "admin":
        raise HTTPException(
            status_code=403,
            detail="Platform Admin accounts cannot be deleted from self-service settings",
        )
    stored = get_user_for_login(settings.database_path, user["username"])
    if stored is None or not verify_password(deletion.current_password, stored["password_hash"]):
        raise HTTPException(status_code=401, detail="Current password is incorrect")
    if not delete_user_account(
        settings.database_path,
        int(user["id"]),
        user["username"],
    ):
        raise HTTPException(status_code=404, detail="User account not found")
    response.delete_cookie(SESSION_COOKIE_NAME, path="/")
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@app.get("/api/v1/health-checks", response_model=list[HealthCheckResponse], tags=["health-checks"])
def health_check_history(user: dict = Depends(require_user)) -> list[HealthCheckResponse]:
    return [
        HealthCheckResponse.model_validate(run)
        for run in list_health_check_runs(settings.database_path, int(user["id"]))
    ]


@app.post(
    "/api/v1/health-checks",
    response_model=HealthCheckResponse,
    status_code=201,
    tags=["health-checks"],
)
def save_health_check(
    run: HealthCheckCreate,
    user: dict = Depends(require_user),
) -> HealthCheckResponse:
    enforce_rate_limit(
        f"health-check:save:user:{user['id']}",
        limit=30,
        window_seconds=3600,
    )
    saved = create_health_check_run(
        settings.database_path,
        int(user["id"]),
        run.model_dump(),
    )
    return HealthCheckResponse.model_validate(saved)


@app.get("/api/v1/users", response_model=list[AdminUserResponse], tags=["users"])
def users(_: dict = Depends(require_admin)) -> list[AdminUserResponse]:
    return [AdminUserResponse.model_validate(user) for user in list_users(settings.database_path)]


@app.get(
    "/api/v1/admin/overview",
    response_model=PlatformOverviewResponse,
    tags=["admin"],
)
def admin_overview(_: dict = Depends(require_admin)) -> PlatformOverviewResponse:
    return PlatformOverviewResponse.model_validate(get_platform_overview(settings.database_path))


def maintenance_backups() -> list[BackupSummaryResponse]:
    if not settings.backup_directory.is_dir():
        return []
    files = sorted(
        settings.backup_directory.glob("syswatch-*.db"),
        key=lambda path: path.stat().st_mtime,
        reverse=True,
    )[:20]
    return [
        BackupSummaryResponse(
            filename=path.name,
            size_bytes=path.stat().st_size,
            created_at=datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat(),
        )
        for path in files
        if path.is_file()
    ]


@app.get(
    "/api/v1/admin/maintenance",
    response_model=MaintenanceStatusResponse,
    tags=["admin"],
)
def admin_maintenance(_: dict = Depends(require_admin)) -> MaintenanceStatusResponse:
    overview = get_retention_overview(settings.database_path, retention_days=7)
    sqlite_database = not isinstance(settings.database_path, str)
    database_path = settings.database_path if sqlite_database else None
    return MaintenanceStatusResponse(
        backend="sqlite" if sqlite_database else "postgresql",
        retention_days=7,
        database_bytes=database_path.stat().st_size if database_path is not None and database_path.is_file() else None,
        backup_supported=sqlite_database,
        backups=maintenance_backups() if sqlite_database else [],
        **overview,
    )


@app.get(
    "/api/v1/admin/public-readiness",
    response_model=PublicReadinessResponse,
    tags=["admin"],
)
def admin_public_readiness(_: dict = Depends(require_admin)) -> PublicReadinessResponse:
    return build_public_readiness(settings)


@app.post(
    "/api/v1/admin/backups",
    response_model=BackupSummaryResponse,
    status_code=201,
    tags=["admin"],
)
def create_admin_backup(current_user: dict = Depends(require_admin)) -> BackupSummaryResponse:
    if isinstance(settings.database_path, str):
        raise HTTPException(
            status_code=409,
            detail="PostgreSQL backups must use the configured database provider or pg_dump",
        )
    try:
        backup_path = create_verified_sqlite_backup(
            settings.database_path,
            settings.backup_directory,
        )
    except (OSError, RuntimeError) as error:
        raise HTTPException(status_code=500, detail="Verified backup could not be created") from error
    create_audit_log(
        settings.database_path,
        actor_user_id=int(current_user["id"]),
        actor_username=current_user["username"],
        action="maintenance.backup_created",
        target_type="backup",
        target_id=backup_path.name,
        details=f"Verified SQLite backup ({backup_path.stat().st_size} bytes)",
    )
    return next(item for item in maintenance_backups() if item.filename == backup_path.name)


@app.get("/api/v1/admin/backups/{filename}", tags=["admin"])
def download_admin_backup(
    filename: str,
    _: dict = Depends(require_admin),
) -> FileResponse:
    allowed = next((item for item in maintenance_backups() if item.filename == filename), None)
    if allowed is None:
        raise HTTPException(status_code=404, detail="Backup not found")
    backup_path = settings.backup_directory / allowed.filename
    return FileResponse(
        backup_path,
        media_type="application/x-sqlite3",
        filename=allowed.filename,
        headers={"Cache-Control": "no-store"},
    )


@app.post(
    "/api/v1/admin/retention/run",
    response_model=RetentionCleanupResponse,
    tags=["admin"],
)
def run_admin_retention(
    request: RetentionCleanupRequest,
    current_user: dict = Depends(require_admin),
) -> RetentionCleanupResponse:
    before = get_retention_overview(settings.database_path, retention_days=7)
    deleted_samples = prune_old_metric_samples(settings.database_path, retention_days=7)
    deleted_reliability = before["expired_reliability_events"]
    create_audit_log(
        settings.database_path,
        actor_user_id=int(current_user["id"]),
        actor_username=current_user["username"],
        action="maintenance.retention_run",
        target_type="telemetry",
        target_id=None,
        details=f"Deleted {deleted_samples} metric samples and {deleted_reliability} reliability events older than 7 days",
    )
    return RetentionCleanupResponse(
        metric_samples_deleted=deleted_samples,
        reliability_events_deleted=deleted_reliability,
    )


@app.get(
    "/api/v1/admin/audit-logs",
    response_model=list[AuditLogResponse],
    tags=["admin"],
)
def admin_audit_logs(
    limit: int = 50,
    _: dict = Depends(require_admin),
) -> list[AuditLogResponse]:
    if not 1 <= limit <= 200:
        raise HTTPException(status_code=422, detail="limit must be between 1 and 200")
    return [AuditLogResponse.model_validate(row) for row in list_audit_logs(settings.database_path, limit)]


@app.post("/api/v1/users", response_model=UserResponse, status_code=201, tags=["users"])
def post_user(request: UserCreateRequest, current_user: dict = Depends(require_admin)) -> UserResponse:
    validate_new_user(request)
    user = create_user(
        settings.database_path,
        username=request.username.strip(),
        display_name=request.display_name.strip(),
        password_hash=hash_password(request.password),
        role=request.role,
    )
    if user is None:
        raise HTTPException(status_code=409, detail="Username is already in use")
    create_audit_log(
        settings.database_path,
        actor_user_id=int(current_user["id"]),
        actor_username=current_user["username"],
        action="user.created",
        target_type="user",
        target_id=str(user["id"]),
        details=f"Created {user['role']} account @{user['username']}",
    )
    return public_user(user)


@app.patch("/api/v1/users/{user_id}/active", response_model=UserResponse, tags=["users"])
def patch_user_active(
    user_id: int,
    update: UserActiveUpdate,
    current_user: dict = Depends(require_admin),
) -> UserResponse:
    if user_id == current_user["id"] and not update.is_active:
        raise HTTPException(status_code=409, detail="You cannot deactivate your own account")
    target = next((item for item in list_users(settings.database_path) if item["id"] == user_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if (
        not update.is_active
        and target["role"] == "admin"
        and target["is_active"]
        and count_active_admins(settings.database_path) <= 1
    ):
        raise HTTPException(status_code=409, detail="The last active Platform Administrator cannot be suspended")
    user = set_user_active(settings.database_path, user_id, update.is_active)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    create_audit_log(
        settings.database_path,
        actor_user_id=int(current_user["id"]),
        actor_username=current_user["username"],
        action="user.reactivated" if update.is_active else "user.suspended",
        target_type="user",
        target_id=str(user_id),
        details=f"@{user['username']}",
    )
    return public_user(user)


@app.post(
    "/api/v1/agent/register",
    response_model=AgentRegistrationResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["agent"],
)
def register_agent(
    registration: AgentRegistrationCreate,
    http_request: Request,
    enrollment_token: str | None = Header(default=None, alias="X-Agent-Enrollment-Token"),
) -> AgentRegistrationResponse:
    user = session_user(http_request)
    registration_key = (
        f"agent:register:user:{user['id']}"
        if user is not None
        else f"agent:register:token:{hash_token(normalize_device_code(enrollment_token or ''))}"
    )
    enforce_rate_limit(registration_key, limit=30, window_seconds=60)
    if user is not None:
        owner_user_id = int(user["id"])
    else:
        if enrollment_token is None:
            raise HTTPException(status_code=401, detail="A signed-in User or enrollment token is required")
        owner_user_id = consume_agent_enrollment_token(
            settings.database_path,
            hash_token(normalize_device_code(enrollment_token)),
        )
        if owner_user_id is None:
            raise HTTPException(status_code=401, detail="Invalid or expired enrollment token")
    machine_identifier = str(uuid.uuid4())
    agent_key = secrets.token_urlsafe(32)
    machine = register_machine(
        settings.database_path,
        hostname=registration.hostname,
        display_name=registration.display_name,
        identifier=machine_identifier,
        agent_key_hash=hash_agent_key(agent_key),
        owner_user_id=owner_user_id,
        allow_existing_relink=user is None and enrollment_token is not None,
    )
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This hostname is already registered",
        )
    return AgentRegistrationResponse(
        machine_id=machine["identifier"],
        agent_key=agent_key,
        hostname=machine["hostname"],
        display_name=machine["display_name"],
    )


@app.post(
    "/api/v1/agent/enrollment-tokens",
    response_model=EnrollmentTokenResponse,
    status_code=201,
    tags=["agent"],
)
def post_enrollment_token(user: dict = Depends(require_user)) -> EnrollmentTokenResponse:
    enforce_rate_limit(
        f"agent:enrollment-token:user:{user['id']}",
        limit=20,
        window_seconds=3600,
    )
    token = new_device_code()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)
    request_id = create_agent_enrollment_token(
        settings.database_path,
        token_hash=hash_token(normalize_device_code(token)),
        created_by_user_id=user["id"],
        expires_at=expires_at.isoformat(),
    )
    return EnrollmentTokenResponse(
        enrollment_token=token,
        device_code=token,
        request_id=request_id,
        expires_at=expires_at.isoformat(),
    )


@app.get(
    "/api/v1/agent/enrollment-tokens/{request_id}",
    response_model=DeviceLinkStatusResponse,
    tags=["agent"],
)
def enrollment_token_status(
    request_id: int,
    user: dict = Depends(require_user),
) -> DeviceLinkStatusResponse:
    record = get_agent_enrollment_status(
        settings.database_path,
        request_id,
        int(user["id"]),
    )
    if record is None:
        raise HTTPException(status_code=404, detail="Device-link request not found")
    expires_at = datetime.fromisoformat(record["expires_at"])
    if record["used_at"] is not None:
        link_status: Literal["pending", "connected", "expired"] = "connected"
    elif expires_at <= datetime.now(timezone.utc):
        link_status = "expired"
    else:
        link_status = "pending"
    return DeviceLinkStatusResponse(status=link_status, expires_at=record["expires_at"])


@app.post(
    "/api/v1/agent/metrics",
    response_model=MetricSampleResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["agent"],
)
def create_metric_sample(
    sample: MetricSampleCreate,
    machine_id: str = Header(alias="X-Machine-ID"),
    agent_key: str = Header(alias="X-Agent-Key"),
) -> MetricSampleResponse:
    enforce_rate_limit(
        f"agent:metrics:{machine_id}",
        limit=120,
        window_seconds=60,
    )
    machine = authenticate_agent(
        settings.database_path,
        machine_id,
        hash_agent_key(agent_key),
    )
    if machine is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid machine ID or agent key",
        )
    if machine["hostname"].casefold() != sample.hostname.casefold():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Metric hostname does not match the registered machine",
        )
    stored = insert_metric_sample(
        settings.database_path,
        machine["id"],
        {
            **sample.model_dump(exclude={"captured_at"}),
            "captured_at": sample.captured_at.isoformat(),
        },
    )
    return MetricSampleResponse.model_validate(stored)


@app.get("/api/v1/machines", response_model=list[MachineSummary], tags=["machines"])
def machines(user: dict = Depends(require_user)) -> list[MachineSummary]:
    now = datetime.now(timezone.utc)
    summaries: list[MachineSummary] = []
    for machine in list_machines(settings.database_path, owner_scope(user)):
        last_seen = datetime.fromisoformat(machine["last_seen_at"])
        age_seconds = (now - last_seen).total_seconds()
        summaries.append(
            MachineSummary(
                machine_id=machine["identifier"],
                hostname=machine["hostname"],
                display_name=machine["display_name"],
                status="online" if age_seconds <= 90 else "offline",
                last_seen_at=last_seen,
                sample_id=machine["sample_id"],
                captured_at=machine["captured_at"],
                received_at=machine["received_at"],
                cpu_percent=machine["cpu_percent"],
                ram_used_bytes=machine["ram_used_bytes"],
                ram_total_bytes=machine["ram_total_bytes"],
                ram_percent=machine["ram_percent"],
                disk_used_bytes=machine["disk_used_bytes"],
                disk_total_bytes=machine["disk_total_bytes"],
                disk_percent=machine["disk_percent"],
                disk_read_bytes=machine["disk_read_bytes"],
                disk_write_bytes=machine["disk_write_bytes"],
                disk_read_bytes_per_second=machine["disk_read_bytes_per_second"],
                disk_write_bytes_per_second=machine["disk_write_bytes_per_second"],
                network_rx_bytes=machine["network_rx_bytes"],
                network_tx_bytes=machine["network_tx_bytes"],
                network_rx_bytes_per_second=machine["network_rx_bytes_per_second"],
                network_tx_bytes_per_second=machine["network_tx_bytes_per_second"],
                uptime_seconds=machine["uptime_seconds"],
                os_name=machine["os_name"],
                os_version=machine["os_version"],
                agent_version=machine["agent_version"],
                agent_compatibility=classify_agent_version(machine["agent_version"]),
                top_processes=machine["top_processes"],
                drives=machine["drives"],
                reliability_monitoring_enabled=bool(machine["reliability_monitoring_enabled"]),
            )
        )
    return summaries


@app.get("/api/v1/agent/release", response_model=AgentReleaseResponse, tags=["agent"])
def agent_release(_: dict = Depends(require_user)) -> AgentReleaseResponse:
    return AgentReleaseResponse(
        recommended_version=RECOMMENDED_AGENT_VERSION,
        minimum_supported_version=MINIMUM_AGENT_VERSION,
        download_url="/api/v1/downloads/agent/windows",
        download_available=agent_download_available(settings),
    )


@app.get(
    "/api/v1/machines/{machine_id}/metrics",
    response_model=list[MetricSampleResponse],
    tags=["metrics"],
)
def machine_metric_history(
    machine_id: str,
    hours: int = 1,
    user: dict = Depends(require_user),
) -> list[MetricSampleResponse]:
    if hours not in (1, 24):
        raise HTTPException(
            status_code=HTTP_422_UNPROCESSABLE,
            detail="hours must be either 1 or 24",
        )
    limit = 120 if hours == 1 else 2880
    rows = get_machine_metric_history(
        settings.database_path,
        machine_id,
        hours,
        limit,
        owner_scope(user),
    )
    return [MetricSampleResponse.model_validate(row) for row in rows]


@app.get(
    "/api/v1/machines/{machine_id}/coverage",
    response_model=MonitoringCoverageResponse,
    tags=["metrics"],
)
def machine_monitoring_coverage(
    machine_id: str,
    hours: int = 24,
    user: dict = Depends(require_user),
) -> MonitoringCoverageResponse:
    if hours not in (1, 24, 168):
        raise HTTPException(
            status_code=HTTP_422_UNPROCESSABLE,
            detail="hours must be 1, 24, or 168",
        )
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=hours)
    parsed = sorted(
        {
            timestamp
            for value in list_metric_timestamps(
                settings.database_path,
                machine_id,
                hours,
                owner_scope(user),
            )
            if cutoff <= (timestamp := datetime.fromisoformat(value)) <= now
        }
    )
    if not parsed:
        return MonitoringCoverageResponse(
            machine_id=machine_id,
            hours=hours,
            expected_samples=hours * 120,
            received_samples=0,
            coverage_percent=0,
            largest_gap_seconds=hours * 3600,
            first_sample_at=None,
            latest_sample_at=None,
            status="no_data",
        )
    observed_seconds = max(0.0, (now - parsed[0]).total_seconds())
    expected_samples = max(1, min(hours * 120, int(observed_seconds // 30) + 1))
    received_samples = len(parsed)
    coverage_percent = round(min(100.0, received_samples / expected_samples * 100), 1)
    timeline = [*parsed, now]
    largest_gap = max(
        (right - left).total_seconds()
        for left, right in zip(timeline, timeline[1:])
    )
    coverage_status: Literal["complete", "partial", "sparse", "no_data"] = (
        "complete" if coverage_percent >= 90 else "partial" if coverage_percent >= 50 else "sparse"
    )
    return MonitoringCoverageResponse(
        machine_id=machine_id,
        hours=hours,
        expected_samples=expected_samples,
        received_samples=received_samples,
        coverage_percent=coverage_percent,
        largest_gap_seconds=round(largest_gap, 1),
        first_sample_at=parsed[0].isoformat(),
        latest_sample_at=parsed[-1].isoformat(),
        status=coverage_status,
    )


@app.get(
    "/api/v1/machines/{machine_id}/daily-summary",
    response_model=MachineDailySummaryResponse,
    tags=["metrics"],
)
def machine_daily_summary(
    machine_id: str,
    hours: int = 24,
    user: dict = Depends(require_user),
) -> MachineDailySummaryResponse:
    if hours not in (24, 168):
        raise HTTPException(status_code=HTTP_422_UNPROCESSABLE, detail="hours must be 24 or 168")
    period = "24 hours" if hours == 24 else "7 days"
    daily = get_machine_daily_summary(
        settings.database_path,
        machine_id,
        owner_scope(user),
        hours=hours,
    )
    if daily is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Machine not found")

    coverage = machine_monitoring_coverage(machine_id, hours, user)
    sample_count = int(daily["sample_count"])
    active_alerts = int(daily["active_alerts"])
    reliability_events = int(daily["reliability_events"])
    peak_cpu = float(daily["peak_cpu_percent"]) if daily["peak_cpu_percent"] is not None else None
    peak_ram = float(daily["peak_ram_percent"]) if daily["peak_ram_percent"] is not None else None
    peak_disk = float(daily["peak_disk_percent"]) if daily["peak_disk_percent"] is not None else None
    high_peaks = [
        label
        for label, value, threshold in (
            ("CPU", peak_cpu, 90),
            ("memory", peak_ram, 90),
            ("storage", peak_disk, 90),
        )
        if value is not None and value >= threshold
    ]

    if sample_count == 0:
        recap_status: Literal["clear", "review", "incomplete", "no_data"] = "no_data"
        headline = f"No readings in the last {period}"
        summary = f"SysWatch has no saved monitor readings for this computer in the last {period}."
        recommendation = "Keep the computer and Windows monitor running, then return after new readings arrive automatically."
    elif active_alerts:
        recap_status = "review"
        headline = "Active alerts need review"
        summary = f"{active_alerts} monitoring alert{'s are' if active_alerts != 1 else ' is'} still unresolved. The recap is based on {sample_count} saved readings."
        recommendation = "Open the Alerts section and review the explanation before changing applications or Windows settings."
    elif reliability_events:
        recap_status = "review"
        headline = "Windows reliability events were recorded"
        summary = f"SysWatch retained {reliability_events} limited reliability event{'s' if reliability_events != 1 else ''} during this period."
        recommendation = "Review the Reliability events section. Repeated crashes or storage warnings deserve closer investigation."
    elif high_peaks:
        recap_status = "review"
        peaks = " and ".join(high_peaks)
        headline = f"{peaks[:1].upper()}{peaks[1:]} reached a high point"
        summary = f"At least one saved reading crossed 90% during the last {period}. A brief peak alone does not prove a sustained problem."
        recommendation = "Compare the history chart and alert timeline to see whether the high reading continued before taking action."
    elif coverage.coverage_percent < 50:
        recap_status = "incomplete"
        headline = f"The {period} picture is incomplete"
        summary = f"SysWatch received {coverage.coverage_percent:.1f}% of the expected readings since monitoring began in this period. Missing time is not healthy or idle time."
        recommendation = "Keep the computer and Windows monitor running so the next recap has enough continuous data."
    else:
        recap_status = "clear"
        headline = "No major warning found in this recap"
        summary = f"Across {sample_count} saved readings, no unresolved alert, reliability event, or 90% resource peak was found."
        recommendation = "No immediate action is suggested. Use the latest health card and charts if the computer still feels slow."

    def rounded(value: object) -> float | None:
        return round(float(value), 1) if value is not None else None

    return MachineDailySummaryResponse(
        machine_id=machine_id,
        hours=hours,
        sample_count=sample_count,
        coverage_percent=coverage.coverage_percent,
        average_cpu_percent=rounded(daily["average_cpu_percent"]),
        peak_cpu_percent=rounded(daily["peak_cpu_percent"]),
        average_ram_percent=rounded(daily["average_ram_percent"]),
        peak_ram_percent=rounded(daily["peak_ram_percent"]),
        peak_disk_percent=rounded(daily["peak_disk_percent"]),
        alerts_opened=int(daily["alerts_opened"]),
        alerts_resolved=int(daily["alerts_resolved"]),
        active_alerts=active_alerts,
        reliability_events=reliability_events,
        first_sample_at=daily["first_sample_at"],
        latest_sample_at=daily["latest_sample_at"],
        status=recap_status,
        headline=headline,
        summary=summary,
        recommendation=recommendation,
    )


@app.get(
    "/api/v1/machines/{machine_id}/baseline",
    response_model=MachineBaselineResponse,
    tags=["metrics"],
)
def machine_performance_baseline(
    machine_id: str,
    hours: int = 168,
    user: dict = Depends(require_user),
) -> MachineBaselineResponse:
    if hours not in (24, 168):
        raise HTTPException(
            status_code=HTTP_422_UNPROCESSABLE,
            detail="hours must be either 24 or 168",
        )
    rows = list_baseline_samples(
        settings.database_path,
        machine_id,
        hours,
        owner_scope(user),
    )
    if len(rows) < 20:
        return MachineBaselineResponse(
            machine_id=machine_id,
            hours=hours,
            sample_count=len(rows),
            ready=False,
        )
    cpu = [float(row["cpu_percent"]) for row in rows]
    ram = [float(row["ram_percent"]) for row in rows]
    disk = [float(row["disk_read_bytes_per_second"]) + float(row["disk_write_bytes_per_second"]) for row in rows]
    network = [float(row["network_rx_bytes_per_second"]) + float(row["network_tx_bytes_per_second"]) for row in rows]
    return MachineBaselineResponse(
        machine_id=machine_id,
        hours=hours,
        sample_count=len(rows),
        ready=True,
        cpu_percent=summarize_baseline(cpu),
        ram_percent=summarize_baseline(ram),
        disk_activity_bytes_per_second=summarize_baseline(disk),
        network_activity_bytes_per_second=summarize_baseline(network),
    )


@app.get(
    "/api/v1/machines/{machine_id}/reliability-events",
    response_model=list[ReliabilityEventResponse],
    tags=["reliability"],
)
def machine_reliability_events(
    machine_id: str,
    hours: int = 168,
    user: dict = Depends(require_user),
) -> list[ReliabilityEventResponse]:
    if hours not in (24, 168):
        raise HTTPException(
            status_code=HTTP_422_UNPROCESSABLE,
            detail="hours must be either 24 or 168",
        )
    rows = list_reliability_events(
        settings.database_path,
        machine_id,
        hours,
        owner_scope(user),
    )
    return [ReliabilityEventResponse.model_validate(row) for row in rows]


@app.get("/api/v1/alert-rules", response_model=list[AlertRuleResponse], tags=["alerts"])
def alert_rules(_: dict = Depends(require_user)) -> list[AlertRuleResponse]:
    return [AlertRuleResponse.model_validate(rule) for rule in get_alert_rules(settings.database_path)]


@app.put("/api/v1/alert-rules/{rule_id}", response_model=AlertRuleResponse, tags=["alerts"])
def put_alert_rule(
    rule_id: int,
    update: AlertRuleUpdate,
    current_user: dict = Depends(require_admin),
) -> AlertRuleResponse:
    existing_rule = next(
        (rule for rule in get_alert_rules(settings.database_path) if int(rule["id"]) == rule_id),
        None,
    )
    if existing_rule is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert rule not found")
    threshold_limits = {
        "cpu_percent": 100,
        "ram_percent": 100,
        "disk_percent": 100,
        "agent_offline_seconds": 86_400,
        "disk_activity_mib_per_second": 100_000,
        "network_activity_mib_per_second": 100_000,
    }
    maximum = threshold_limits.get(existing_rule["metric"], 1_000_000)
    if update.threshold > maximum:
        raise HTTPException(
            status_code=HTTP_422_UNPROCESSABLE,
            detail=f"Threshold for {existing_rule['metric']} cannot exceed {maximum}",
        )
    rule = update_alert_rule(settings.database_path, rule_id, update.model_dump())
    if rule is None:  # The rule can only disappear if it was removed concurrently.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert rule not found")
    create_audit_log(
        settings.database_path,
        actor_user_id=int(current_user["id"]),
        actor_username=current_user["username"],
        action="alert_rule.updated",
        target_type="alert_rule",
        target_id=str(rule_id),
        details=f"{rule['metric']} threshold {rule['threshold']}",
    )
    return AlertRuleResponse.model_validate(rule)


@app.get("/api/v1/alerts", response_model=list[AlertResponse], tags=["alerts"])
def alerts(
    user: dict = Depends(require_user),
    status_filter: Literal["active", "acknowledged", "resolved"] | None = Query(default=None, alias="status"),
    severity: Literal["warning", "critical"] | None = None,
    machine_id: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
) -> list[AlertResponse]:
    return [
        AlertResponse.model_validate(alert)
        for alert in get_alerts(
            settings.database_path,
            limit=limit,
            owner_user_id=owner_scope(user),
            status_filter=status_filter,
            severity_filter=severity,
            machine_identifier=machine_id,
        )
    ]


@app.get(
    "/api/v1/alerts/{alert_id}/context",
    response_model=AlertContextResponse,
    tags=["alerts"],
)
def alert_context(
    alert_id: int,
    user: dict = Depends(require_user),
) -> AlertContextResponse:
    context = get_alert_context(settings.database_path, alert_id, owner_scope(user))
    if context is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found")
    return AlertContextResponse(
        alert=AlertResponse.model_validate(context["alert"]),
        samples=[MetricSampleResponse.model_validate(sample) for sample in context["samples"]],
        reliability_events=[
            ReliabilityEventResponse.model_validate(event)
            for event in context["reliability_events"]
        ],
        window_start=context["window_start"],
        window_end=context["window_end"],
    )


@app.post("/api/v1/alerts/{alert_id}/acknowledge", response_model=AlertResponse, tags=["alerts"])
def post_acknowledge_alert(
    alert_id: int,
    user: dict = Depends(require_user),
) -> AlertResponse:
    alert = acknowledge_alert(settings.database_path, alert_id, owner_scope(user))
    if alert is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only an active alert can be acknowledged",
        )
    return AlertResponse.model_validate(alert)


@app.get("/api/v1/reports/performance.csv", tags=["reports"])
def performance_report_csv(
    machine_id: str | None = None,
    hours: int = 24,
    user: dict = Depends(require_user),
) -> Response:
    if hours not in (24, 168):
        raise HTTPException(
            status_code=HTTP_422_UNPROCESSABLE,
            detail="hours must be either 24 or 168",
        )
    rows = get_report_samples(
        settings.database_path,
        machine_identifier=machine_id,
        hours=hours,
        owner_user_id=owner_scope(user),
    )
    output = io.StringIO(newline="")
    fieldnames = [
        "machine_id", "hostname", "captured_at", "cpu_percent", "ram_percent",
        "ram_used_bytes", "ram_total_bytes", "disk_percent", "disk_used_bytes",
        "disk_total_bytes", "network_rx_bytes", "network_tx_bytes", "uptime_seconds",
        "os_name", "os_version", "agent_version",
    ]
    writer = csv.DictWriter(output, fieldnames=fieldnames)
    writer.writeheader()
    writer.writerows(rows)
    filename = f"syswatch-performance-{hours}h.csv"
    return Response(
        content=output.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/v1/reports/performance.pdf", tags=["reports"])
def performance_report_pdf(
    machine_id: str | None = None,
    hours: int = 24,
    user: dict = Depends(require_user),
) -> Response:
    if hours not in (24, 168):
        raise HTTPException(
            status_code=HTTP_422_UNPROCESSABLE,
            detail="hours must be either 24 or 168",
        )
    rows = get_report_samples(
        settings.database_path,
        machine_identifier=machine_id,
        hours=hours,
        owner_user_id=owner_scope(user),
    )
    content = build_performance_pdf(
        rows,
        hours=hours,
        machine_identifier=machine_id,
    )
    filename = f"syswatch-performance-{hours}h.pdf"
    return Response(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def agent_download_available(target: Settings) -> bool:
    return target.agent_download_path.is_file() or bool(target.agent_download_url)


@app.get("/api/v1/downloads/agent/windows", tags=["downloads"], response_model=None)
def download_windows_agent(
    user: dict = Depends(require_user),
) -> FileResponse | RedirectResponse:
    del user
    installer = settings.agent_download_path.resolve()
    if installer.is_file():
        return FileResponse(
            installer,
            media_type="application/zip",
            filename="SysWatch-Agent-Windows.zip",
        )
    if settings.agent_download_url:
        # Cloud images cannot build the Windows bundle, so it is published elsewhere.
        return RedirectResponse(settings.agent_download_url, status_code=status.HTTP_302_FOUND)
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="The Windows monitor download is not set up on this server yet. Ask the administrator to publish it.",
    )


@app.get(
    "/api/v1/metrics/latest",
    response_model=MetricSampleResponse,
    tags=["metrics"],
)
def latest_metric_sample(user: dict = Depends(require_user)) -> MetricSampleResponse:
    sample = get_latest_metric_sample(settings.database_path, owner_scope(user))
    if sample is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No metric samples have been received yet",
        )
    return MetricSampleResponse.model_validate(sample)


@app.delete("/api/v1/machines/{machine_id}/agent-key", status_code=204, tags=["machines"])
def delete_machine_agent_key(
    machine_id: str,
    user: dict = Depends(require_user),
) -> Response:
    if not revoke_agent_key(settings.database_path, machine_id, owner_scope(user)):
        raise HTTPException(status_code=404, detail="Machine not found")
    create_audit_log(
        settings.database_path,
        actor_user_id=int(user["id"]),
        actor_username=user["username"],
        action="device.agent_key_revoked",
        target_type="machine",
        target_id=machine_id,
        details=None,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.patch(
    "/api/v1/machines/{machine_id}",
    response_model=MachineIdentityResponse,
    tags=["machines"],
)
def patch_machine(
    machine_id: str,
    update: MachineDisplayNameUpdate,
    user: dict = Depends(require_user),
) -> MachineIdentityResponse:
    display_name = update.display_name.strip()
    if not display_name:
        raise HTTPException(status_code=422, detail="Computer name cannot be blank")
    machine = update_machine_display_name(
        settings.database_path,
        machine_id,
        display_name,
        owner_scope(user),
    )
    if machine is None:
        raise HTTPException(status_code=404, detail="Machine not found")
    create_audit_log(
        settings.database_path,
        actor_user_id=int(user["id"]),
        actor_username=user["username"],
        action="device.renamed",
        target_type="machine",
        target_id=machine_id,
        details=f"{machine['hostname']} renamed to {display_name}",
    )
    return MachineIdentityResponse(
        machine_id=machine["identifier"],
        hostname=machine["hostname"],
        display_name=machine["display_name"],
    )


@app.delete("/api/v1/machines/{machine_id}", status_code=204, tags=["machines"])
def remove_machine(
    machine_id: str,
    user: dict = Depends(require_user),
) -> Response:
    machine = delete_machine(settings.database_path, machine_id, owner_scope(user))
    if machine is None:
        raise HTTPException(status_code=404, detail="Machine not found")
    create_audit_log(
        settings.database_path,
        actor_user_id=int(user["id"]),
        actor_username=user["username"],
        action="device.removed",
        target_type="machine",
        target_id=machine_id,
        details=machine["hostname"],
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.delete(
    "/api/v1/machines/{machine_id}/telemetry",
    response_model=TelemetryClearResponse,
    tags=["machines"],
)
def clear_machine_history(
    machine_id: str,
    request: TelemetryClearRequest,
    user: dict = Depends(require_user),
) -> TelemetryClearResponse:
    cleared = clear_machine_telemetry(
        settings.database_path,
        machine_id,
        owner_scope(user),
    )
    if cleared is None:
        raise HTTPException(status_code=404, detail="Machine not found")
    create_audit_log(
        settings.database_path,
        actor_user_id=int(user["id"]),
        actor_username=user["username"],
        action="device.telemetry_cleared",
        target_type="machine",
        target_id=machine_id,
        details=(
            f"{cleared['hostname']}: {cleared['metric_samples']} samples, "
            f"{cleared['reliability_events']} reliability events, {cleared['alerts']} alerts"
        ),
    )
    return TelemetryClearResponse(
        machine_id=machine_id,
        metric_samples_deleted=cleared["metric_samples"],
        reliability_events_deleted=cleared["reliability_events"],
        alerts_deleted=cleared["alerts"],
    )


if settings.web_dist_path.joinpath("index.html").is_file():
    @app.get("/dashboard", include_in_schema=False)
    @app.get("/privacy", include_in_schema=False)
    @app.get("/terms", include_in_schema=False)
    async def web_app_page() -> FileResponse:
        return FileResponse(settings.web_dist_path.joinpath("index.html"))

    @app.get("/get", include_in_schema=False)
    async def short_setup_link() -> RedirectResponse:
        # Easy to type on another computer: opens Agent setup (after sign-in) to download the monitor.
        return RedirectResponse("/dashboard#setup", status_code=302)

    @app.get("/favicon.ico", include_in_schema=False)
    async def favicon() -> FileResponse:
        # Browsers and PDF viewers still ask for /favicon.ico; answer with the SVG icon.
        return FileResponse(settings.web_dist_path.joinpath("favicon.svg"), media_type="image/svg+xml")

    app.mount(
        "/",
        StaticFiles(directory=settings.web_dist_path, html=True),
        name="dashboard",
    )

