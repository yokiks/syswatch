import { type CSSProperties, type FormEvent, useEffect, useId, useRef, useState } from "react";
import { type ThemeChoice, useTheme } from "./theme";

import { useInstallPrompt } from "./installPrompt";

type HealthResponse = {
  status: "healthy" | "unhealthy";
  service: string;
  version: string;
  database: "connected" | "unavailable";
};

type MetricSample = {
  id: number;
  hostname: string;
  captured_at: string;
  received_at: string;
  cpu_percent: number;
  ram_used_bytes: number;
  ram_total_bytes: number;
  ram_percent: number;
  disk_used_bytes: number;
  disk_total_bytes: number;
  disk_percent: number;
  disk_read_bytes: number;
  disk_write_bytes: number;
  disk_read_bytes_per_second: number;
  disk_write_bytes_per_second: number;
  network_rx_bytes: number;
  network_tx_bytes: number;
  network_rx_bytes_per_second: number;
  network_tx_bytes_per_second: number;
  uptime_seconds: number;
  os_name: string;
  os_version: string;
  agent_version: string;
  top_processes: ProcessMetric[];
  drives: DriveMetric[];
};

type ProcessMetric = {
  pid: number;
  name: string;
  cpu_percent: number;
  memory_percent: number;
  memory_bytes: number;
};

type DriveMetric = {
  mountpoint: string;
  total_bytes: number;
  used_bytes: number;
  percent: number;
};

type ReliabilityEvent = {
  id: number;
  machine_id: string;
  hostname: string;
  provider: string;
  event_id: number;
  record_id: number;
  level: 1 | 2;
  channel: "System" | "Application";
  occurred_at: string;
  received_at: string;
};

type BaselineMetric = { average: number; median: number; p90: number };
type MachineBaseline = {
  machine_id: string;
  hours: 24 | 168;
  sample_count: number;
  ready: boolean;
  cpu_percent: BaselineMetric | null;
  ram_percent: BaselineMetric | null;
  disk_activity_bytes_per_second: BaselineMetric | null;
  network_activity_bytes_per_second: BaselineMetric | null;
};

type MonitoringCoverage = {
  machine_id: string;
  hours: 1 | 24 | 168;
  expected_samples: number;
  received_samples: number;
  coverage_percent: number;
  largest_gap_seconds: number;
  first_sample_at: string | null;
  latest_sample_at: string | null;
  status: "complete" | "partial" | "sparse" | "no_data";
};

type DailySummary = {
  machine_id: string;
  hours: 24 | 168;
  sample_count: number;
  coverage_percent: number;
  average_cpu_percent: number | null;
  peak_cpu_percent: number | null;
  average_ram_percent: number | null;
  peak_ram_percent: number | null;
  peak_disk_percent: number | null;
  alerts_opened: number;
  alerts_resolved: number;
  active_alerts: number;
  reliability_events: number;
  first_sample_at: string | null;
  latest_sample_at: string | null;
  status: "clear" | "review" | "incomplete" | "no_data";
  headline: string;
  summary: string;
  recommendation: string;
};

type MachineSummary = {
  machine_id: string;
  hostname: string;
  display_name: string | null;
  status: "online" | "offline";
  last_seen_at: string;
  sample_id: number | null;
  captured_at: string | null;
  received_at: string | null;
  cpu_percent: number | null;
  ram_used_bytes: number | null;
  ram_total_bytes: number | null;
  ram_percent: number | null;
  disk_used_bytes: number | null;
  disk_total_bytes: number | null;
  disk_percent: number | null;
  disk_read_bytes: number | null;
  disk_write_bytes: number | null;
  disk_read_bytes_per_second: number | null;
  disk_write_bytes_per_second: number | null;
  network_rx_bytes: number | null;
  network_tx_bytes: number | null;
  network_rx_bytes_per_second: number | null;
  network_tx_bytes_per_second: number | null;
  uptime_seconds: number | null;
  os_name: string | null;
  os_version: string | null;
  agent_version: string | null;
  agent_compatibility: "current" | "update_available" | "unsupported" | "unknown";
  top_processes: ProcessMetric[];
  drives: DriveMetric[];
  reliability_monitoring_enabled: boolean;
};

type AlertRule = {
  id: number;
  name: string;
  metric: string;
  threshold: number;
  minimum_duration_seconds: number;
  severity: "warning" | "critical";
  enabled: boolean;
};

type AlertItem = {
  id: number;
  machine_id: string;
  hostname: string;
  rule_name: string;
  metric: string;
  threshold: number;
  severity: string;
  status: "active" | "acknowledged" | "resolved";
  opened_at: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
  peak_value: number;
};

type AlertContext = {
  alert: AlertItem;
  samples: MetricSample[];
  reliability_events: ReliabilityEvent[];
  window_start: string;
  window_end: string;
};

type NotificationPreferences = {
  browser_notifications_enabled: boolean;
  notify_critical: boolean;
  notify_warning: boolean;
  email_alerts_enabled: boolean;
  weekly_summary_enabled: boolean;
  updated_at?: string | null;
};

type HumanUser = {
  id: number;
  username: string;
  display_name: string;
  role: "admin" | "viewer";
  is_active: boolean;
  email: string | null;
  email_verified: boolean;
  created_at: string;
  device_count?: number;
};

type AuthStatus = {
  setup_required: boolean;
  setup_token_required: boolean;
  authenticated: boolean;
  user: HumanUser | null;
};

type DeviceLinkRequest = {
  device_code: string;
  request_id: number;
  expires_at: string;
  status: "pending" | "connected" | "expired";
};

type AgentRelease = {
  recommended_version: string;
  minimum_supported_version: string;
  download_url: string;
  automatic_updates: boolean;
};

type PlatformOverview = {
  total_users: number;
  active_users: number;
  total_devices: number;
  online_devices: number;
  metric_samples: number;
  health_checks: number;
};

type BackupSummary = {
  filename: string;
  size_bytes: number;
  created_at: string;
};

type MaintenanceStatus = {
  backend: "sqlite" | "postgresql";
  retention_days: number;
  metric_samples: number;
  reliability_events: number;
  expired_metric_samples: number;
  expired_reliability_events: number;
  database_bytes: number | null;
  backup_supported: boolean;
  backups: BackupSummary[];
};

type PublicReadiness = {
  ready: boolean;
  public_deployment_enabled: boolean;
  checks: { key: string; label: string; passed: boolean; detail: string }[];
};

type AuditLog = {
  id: number;
  actor_username: string;
  action: string;
  target_type: string;
  target_id: string | null;
  details: string | null;
  created_at: string;
};

type QuickCheckResult = {
  score: number;
  latencyMs: number;
  responsivenessScore: number;
  computeScore: number;
  browser: string;
  logicalProcessors: number;
  deviceMemoryGb: number | null;
  recommendation: string;
};

type SavedHealthCheck = Omit<QuickCheckResult, "recommendation" | "latencyMs" | "responsivenessScore" | "computeScore" | "logicalProcessors" | "deviceMemoryGb"> & {
  id: number;
  latency_ms: number;
  responsiveness_score: number;
  compute_score: number;
  logical_processors: number;
  device_memory_gb: number | null;
  created_at: string;
};

type ServiceState =
  | { kind: "loading" }
  | { kind: "connected"; health: HealthResponse }
  | { kind: "error"; message: string };

type IconName =
  | "overview" | "performance" | "alerts" | "reports" | "services" | "setup" | "refresh"
  | "start" | "health" | "baseline" | "reliability" | "troubleshoot" | "device" | "privacy" | "account" | "admin" | "install" | "theme-auto" | "theme-light" | "theme-dark";

const iconPaths: Record<IconName, string> = {
  "theme-auto": "M3 5h18v11H3zM8 20h8M12 16v4",
  "theme-light": "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  "theme-dark": "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  start: "M5 21V4M5 4h11l-2 4 2 4H5",
  health: "M3 12h4l3-8 4 16 3-8h4",
  baseline: "M3 3v18h18M7 15l4-4 3 3 6-7",
  reliability: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9.5 9.5l5 5M14.5 9.5l-5 5",
  troubleshoot: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z",
  device: "M3 4h18v12H3zM8 20h8M12 16v4",
  privacy: "M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11",
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  admin: "M4 21V9l8-5 8 5v12M9 21v-6h6v6",
  overview: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  performance: "M4 18V9m5 9V5m5 13v-7m5 7V3",
  alerts: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
  reports: "M6 2h9l4 4v16H6zM14 2v5h5M9 12h7M9 16h7",
  services: "M5 5h14v5H5zM5 14h14v5H5zM8 7.5h.01M8 16.5h.01",
  setup: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2 3.46-.09-.03a1.7 1.7 0 0 0-1.81.22l-.15.09a1.7 1.7 0 0 0-.82 1.68V22h-4v-.1a1.7 1.7 0 0 0-.82-1.68l-.15-.09a1.7 1.7 0 0 0-1.81-.22l-.09.03-2-3.46.06-.06A1.7 1.7 0 0 0 6.6 15v-.18a1.7 1.7 0 0 0-.99-1.55l-.08-.03v-4l.08-.03a1.7 1.7 0 0 0 .99-1.55v-.18a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2-3.46.09.03a1.7 1.7 0 0 0 1.81-.22l.15-.09A1.7 1.7 0 0 0 11.07.1V0h4v.1a1.7 1.7 0 0 0 .82 1.68l.15.09a1.7 1.7 0 0 0 1.81.22l.09-.03 2 3.46-.06.06a1.7 1.7 0 0 0-.34 1.88v.18a1.7 1.7 0 0 0 .99 1.55l.08.03v4l-.08.03a1.7 1.7 0 0 0-.99 1.55z",
  refresh: "M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7",
  install: "M12 3v11M7 9.5l5 5 5-5M4 20h16",
};

const dashboardPages = {
  overview: { title: "Overview", description: "" },
  performance: { title: "Performance", description: "Live readings, drives, active programs, and recent history for the selected computer." },
  alerts: { title: "Alerts", description: "Problems SysWatch detected, what they mean, and the rules that trigger them." },
  reliability: { title: "Reliability", description: "Crashes, unexpected shutdowns, and failed services reported by Windows." },
  baseline: { title: "Baseline", description: "How today's readings compare with what is normal for this computer." },
  troubleshoot: { title: "Troubleshoot", description: "Pick a symptom and get steps based on this computer's real readings." },
  "health-history": { title: "Health checks", description: "Your saved browser and connection checks." },
  reports: { title: "Reports", description: "Download performance reports as CSV or PDF." },
  setup: { title: "Agent setup", description: "Connect a Windows computer so it reports automatically." },
  "privacy-center": { title: "Privacy & data", description: "What SysWatch collects from each computer and how to remove it." },
  account: { title: "Account", description: "Your profile, password, email, and notifications." },
  "platform-admin": { title: "Platform admin", description: "Users, audit log, backups, retention, release readiness, and server status." },
} as const;

type DashboardPage = keyof typeof dashboardPages;

// Hashes that point inside a page rather than naming one.
const hashAliases: Record<string, DashboardPage> = {
  "getting-started": "overview",
  machines: "setup",
  services: "platform-admin",
};

function pageFromHash(hash: string): DashboardPage {
  const id = hash.replace(/^#/, "");
  if (id in dashboardPages) return id as DashboardPage;
  return hashAliases[id] ?? "overview";
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "/api";

const alertMetricDetails: Record<string, { label: string; unit: string; maximum: number }> = {
  cpu_percent: { label: "CPU utilization", unit: "%", maximum: 100 },
  ram_percent: { label: "Memory utilization", unit: "%", maximum: 100 },
  disk_percent: { label: "Storage occupied", unit: "%", maximum: 100 },
  agent_offline_seconds: { label: "Monitor offline", unit: "seconds", maximum: 86_400 },
  disk_activity_mib_per_second: { label: "Disk activity", unit: "MiB/s", maximum: 100_000 },
  network_activity_mib_per_second: { label: "Network activity", unit: "MiB/s", maximum: 100_000 },
};

function getAlertMetricDetails(metric: string) {
  return alertMetricDetails[metric] ?? { label: metric, unit: "", maximum: 1_000_000 };
}

function formatAlertValue(metric: string, value: number) {
  if (metric === "agent_offline_seconds") return formatDuration(value);
  const details = getAlertMetricDetails(metric);
  return `${value.toFixed(1)}${details.unit === "%" ? "%" : ` ${details.unit}`}`;
}

function agentCompatibilityLabel(status: MachineSummary["agent_compatibility"]) {
  if (status === "current") return "Current";
  if (status === "update_available") return "Update available";
  if (status === "unsupported") return "Unsupported";
  return "Waiting for version";
}

function explainAlert(metric: string) {
  switch (metric) {
    case "cpu_percent":
      return { reason: "Processor demand stayed above the configured limit.", action: "Check the highest-CPU apps and close only work you recognize and no longer need." };
    case "ram_percent":
      return { reason: "Memory use stayed high long enough to affect responsiveness.", action: "Save your work, close unused apps or tabs, then check whether memory returns to normal." };
    case "disk_percent":
      return { reason: "The system drive has less free space than the configured safe level.", action: "Review Windows Storage settings and remove or move files you recognize. SysWatch will not delete files automatically." };
    case "agent_offline_seconds":
      return { reason: "SysWatch has not received a monitor update within the expected time.", action: "Confirm the computer is on and the SysWatch Monitor is running. A new sample resolves this alert automatically." };
    case "disk_activity_mib_per_second":
      return { reason: "Disk read and write activity stayed above the configured rate.", action: "Check whether an update, file copy, backup, or known application is using the drive before taking action." };
    case "network_activity_mib_per_second":
      return { reason: "Network transfer activity stayed above the configured rate.", action: "Check active downloads, cloud sync, calls, or updates. This measures traffic, not internet speed." };
    default:
      return { reason: "A monitored value stayed outside its configured limit.", action: "Review the current reading and recent history before changing anything." };
  }
}

// FastAPI returns `detail` as a sentence for our own errors but as a list of
// field problems when request validation fails; show something readable for both.
function apiErrorMessage(body: unknown, fallback: string) {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail)) {
    const first = detail[0] as { msg?: unknown } | undefined;
    if (typeof first?.msg === "string") return first.msg;
  }
  return fallback;
}

function apiFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  return fetch(input, { ...init, credentials: "include" });
}

function Icon({ name }: { name: IconName }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d={iconPaths[name]} />
    </svg>
  );
}

/** Auto / Light / Dark appearance switch, shown in the dashboard top bar and on the home page. */
function ThemeSwitch() {
  const [theme, setTheme] = useTheme();
  const options: [ThemeChoice, string][] = [["auto", "Match Windows setting"], ["light", "Light mode"], ["dark", "Dark mode"]];
  return <div className="theme-switch" role="group" aria-label="Appearance">
    {options.map(([value, label]) => <button type="button" key={value} className={theme === value ? "active" : ""} aria-pressed={theme === value} aria-label={label} title={label} onClick={() => setTheme(value)}>
      <Icon name={`theme-${value}`} />
    </button>)}
  </div>;
}

function PasswordInput({
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  minLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder?: string;
  minLength?: number;
}) {
  const [visible, setVisible] = useState(false);
  const inputId = useId();

  return (
    <div className="password-control">
      <label htmlFor={inputId}>{label}</label>
      <div className="password-input-wrap">
        <input
          id={inputId}
          required
          minLength={minLength}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
        />
        <button
          className="password-toggle"
          type="button"
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}

function formatBytes(bytes: number) {
  return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
}

function formatProcessMemory(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MiB`;
}

function formatFileSize(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
}

function formatRate(bytesPerSecond: number) {
  if (bytesPerSecond >= 1024 ** 2) return `${(bytesPerSecond / 1024 ** 2).toFixed(1)} MiB/s`;
  if (bytesPerSecond >= 1024) return `${(bytesPerSecond / 1024).toFixed(1)} KiB/s`;
  return `${Math.round(bytesPerSecond)} B/s`;
}

function compareToBaseline(current: number, metric: BaselineMetric, absoluteMargin: number, multiplier: number) {
  const unusualThreshold = Math.max(metric.p90 + absoluteMargin, metric.p90 * multiplier);
  if (current > unusualThreshold) return { tone: "unusual", label: "Unusually high", detail: "Well above this computer's usual range" };
  if (current > metric.p90) return { tone: "elevated", label: "Above usual", detail: "Higher than 90% of learned samples" };
  return { tone: "usual", label: "Within usual range", detail: "Consistent with this computer's learned history" };
}

function formatCapturedAt(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
}

function formatRelativeTime(value: string) {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  return days > 0 ? `${days}d ${hours}h` : `${hours}h`;
}

function formatDuration(seconds: number) {
  const rounded = Math.max(0, Math.round(seconds));
  if (rounded < 60) return `${rounded}s`;
  const minutes = Math.floor(rounded / 60);
  if (minutes < 60) return `${minutes}m ${rounded % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

function incidentSnapshots(context: AlertContext) {
  const openedAt = new Date(context.alert.opened_at).getTime();
  const resolvedAt = context.alert.resolved_at ? new Date(context.alert.resolved_at).getTime() : openedAt;
  const before = [...context.samples].reverse().find((sample) => new Date(sample.captured_at).getTime() < openedAt);
  const near = context.samples.reduce<MetricSample | undefined>((closest, sample) => {
    if (!closest) return sample;
    return Math.abs(new Date(sample.captured_at).getTime() - openedAt) < Math.abs(new Date(closest.captured_at).getTime() - openedAt) ? sample : closest;
  }, undefined);
  const after = context.samples.find((sample) => new Date(sample.captured_at).getTime() > resolvedAt)
    ?? [...context.samples].reverse().find((sample) => new Date(sample.captured_at).getTime() > openedAt);
  const seen = new Set<number>();
  return ([
    ["Before alert", before],
    ["Near alert", near],
    [context.alert.resolved_at ? "After resolution" : "Latest after alert", after],
  ] as [string, MetricSample | undefined][]).filter((entry): entry is [string, MetricSample] => {
    if (!entry[1] || seen.has(entry[1].id)) return false;
    seen.add(entry[1].id);
    return true;
  });
}

function leadingIncidentProcess(alert: AlertItem, sample: MetricSample) {
  if (!sample.top_processes.length) return null;
  if (alert.metric === "cpu_percent") return [...sample.top_processes].sort((left, right) => right.cpu_percent - left.cpu_percent)[0];
  if (alert.metric === "ram_percent") return [...sample.top_processes].sort((left, right) => right.memory_bytes - left.memory_bytes)[0];
  return null;
}

type DeviceHealthLevel = "healthy" | "attention" | "critical" | "unavailable";

type DeviceHealthInsight = {
  metric: string;
  level: Exclude<DeviceHealthLevel, "unavailable">;
  title: string;
  explanation: string;
  recommendation: string;
};

type DeviceHealthAssessment = {
  score: number | null;
  level: DeviceHealthLevel;
  label: string;
  summary: string;
  insights: DeviceHealthInsight[];
};

/** Track from 0 to a little past the highest value, with ticks for typical and usual high and a dot for now. */
function BaselineRangeBar({ current, typical, high, percent }: { current: number; typical: number; high: number; percent: boolean }) {
  const top = percent ? 100 : Math.max(current, high, 1) * 1.2;
  const position = (value: number) => `${Math.min(100, Math.max(0, (value / top) * 100))}%`;
  const tone = current > high ? "above" : current > typical ? "middle" : "below";
  return <div className="baseline-range" aria-hidden="true">
    <span className="baseline-range-usual" style={{ left: 0, width: position(high) }} />
    <span className="baseline-range-tick typical" style={{ left: position(typical) }} />
    <span className="baseline-range-tick high" style={{ left: position(high) }} />
    <span className={`baseline-range-now ${tone}`} style={{ left: position(current) }} />
  </div>;
}

function explainReliabilityEvent(event: ReliabilityEvent) {
  const provider = event.provider.toLocaleLowerCase();
  if (event.event_id === 41 || event.event_id === 6008) {
    return { category: "Shutdown", title: "Windows did not shut down normally", explanation: "This can happen after a power loss, forced restart, freeze, or battery interruption.", recommendation: "If this repeats, check power, temperatures, and what the computer was doing before the restart." };
  }
  if (event.event_id === 1000 || event.event_id === 1001) {
    return { category: "Application", title: "An application stopped working", explanation: "Windows recorded a recent application failure or error report.", recommendation: "Update the affected application and note what was open if the problem happens again." };
  }
  if (provider.includes("service control manager") || (event.event_id >= 7000 && event.event_id <= 7099)) {
    return { category: "Service", title: "A Windows service failed", explanation: "A background Windows or application service could not start or stopped unexpectedly.", recommendation: "Restart the computer once. If this repeats, review the service in Windows Event Viewer before changing it." };
  }
  if (provider.includes("disk") || provider.includes("ntfs") || provider.includes("stor") || event.event_id === 55) {
    return { category: "Storage", title: "Windows reported a storage warning", explanation: "Windows detected an error involving a drive, storage controller, or file system.", recommendation: "Back up important files and run the manufacturer's storage health check if this repeats." };
  }
  return { category: event.channel, title: "Windows recorded a reliability error", explanation: `${event.provider} reported event ${event.event_id}. SysWatch intentionally does not collect the full event message.`, recommendation: "Open Windows Event Viewer and search this provider and event ID if the same event keeps returning." };
}

type TroubleshootingIssue = "slow" | "memory" | "storage" | "internet" | "crashes";
type TroubleshootingStep = { state: "normal" | "review" | "next"; title: string; evidence: string; action: string };

function buildTroubleshootingGuide(
  issue: TroubleshootingIssue,
  sample: MetricSample | null,
  machineStatus: MachineSummary["status"] | undefined,
  reliabilityEvents: ReliabilityEvent[],
  quickCheck: SavedHealthCheck | undefined,
) {
  const unavailable: TroubleshootingStep[] = [{ state: "next", title: "Connect the Windows monitor", evidence: "SysWatch does not have a current Windows sample for this computer.", action: "Open Agent setup, connect the monitor, and wait for the first automatic sample." }];
  if (!sample || !machineStatus) return { title: "Monitoring data is needed", summary: "A browser-only check cannot identify Windows resource problems.", steps: unavailable };
  const topCpu = [...sample.top_processes].sort((a, b) => b.cpu_percent - a.cpu_percent)[0];
  const topMemory = [...sample.top_processes].sort((a, b) => b.memory_bytes - a.memory_bytes)[0];
  const fullestDrive = [...sample.drives].sort((a, b) => b.percent - a.percent)[0] ?? { mountpoint: "System drive", total_bytes: sample.disk_total_bytes, used_bytes: sample.disk_used_bytes, percent: sample.disk_percent };
  const offlineStep: TroubleshootingStep | null = machineStatus === "offline" ? { state: "review", title: "The monitor is offline", evidence: "The values below are the last saved reading, not a live measurement.", action: "Start the monitored computer or restart SysWatch Monitor before drawing a conclusion." } : null;
  let title = "Guided check";
  let summary = "SysWatch compared the latest available measurements with clear review thresholds.";
  let steps: TroubleshootingStep[] = [];

  if (issue === "slow") {
    title = "Why does this computer feel slow?";
    steps = [
      { state: sample.cpu_percent >= 75 ? "review" : "normal", title: "Check processor pressure", evidence: `CPU is ${sample.cpu_percent.toFixed(1)}%.${topCpu ? ` Highest measured process: ${topCpu.name}.` : " Process details are not enabled."}`, action: sample.cpu_percent >= 75 ? "Wait for demanding work to finish or close only an application you recognize and no longer need." : "CPU pressure is not the likely cause in this sample." },
      { state: sample.ram_percent >= 80 ? "review" : "normal", title: "Check available memory", evidence: `${formatBytes(Math.max(0, sample.ram_total_bytes - sample.ram_used_bytes))} remains available.${topMemory ? ` Largest measured user: ${topMemory.name}.` : ""}`, action: sample.ram_percent >= 80 ? "Save work, then close unused apps or browser tabs and compare the next sample." : "Memory has enough current headroom; continue to the next check." },
      { state: sample.disk_percent >= 85 ? "review" : "normal", title: "Check system-drive space", evidence: `${sample.disk_percent.toFixed(1)}% of the system drive is occupied.`, action: sample.disk_percent >= 85 ? "Use Windows Storage settings to review temporary or unneeded files; do not delete unfamiliar system files." : "Low free storage is not the likely cause right now." },
    ];
  } else if (issue === "memory") {
    title = "Why is memory usage high?";
    summary = sample.ram_percent >= 80 ? "The latest sample confirms elevated memory usage." : "The latest sample does not currently show high memory usage.";
    steps = [
      { state: sample.ram_percent >= 80 ? "review" : "normal", title: "Confirm the current level", evidence: `${formatBytes(sample.ram_used_bytes)} of ${formatBytes(sample.ram_total_bytes)} is used (${sample.ram_percent.toFixed(1)}%).`, action: sample.ram_percent >= 80 ? "Watch whether it stays above 80% across several samples rather than reacting to one brief spike." : "No immediate memory action is indicated." },
      { state: topMemory ? "review" : "next", title: "Identify the largest measured application", evidence: topMemory ? `${topMemory.name} uses approximately ${formatProcessMemory(topMemory.memory_bytes)}.` : "Process diagnostics are disabled, so SysWatch cannot name the application.", action: topMemory ? "Close it only if you recognize it, saved your work, and no longer need it." : "Rerun the monitor installer and opt in to process diagnostics if you want application names." },
      { state: "next", title: "Compare after one safe change", evidence: "Changing several things at once makes the cause difficult to identify.", action: "Close one unused application, wait for the next sample, and compare available memory." },
    ];
  } else if (issue === "storage") {
    title = "Why is storage space low?";
    summary = `${fullestDrive.mountpoint} is the fullest detected drive at ${fullestDrive.percent.toFixed(1)}% occupied.`;
    steps = [
      { state: fullestDrive.percent >= 85 ? "review" : "normal", title: "Confirm which drive needs attention", evidence: `${formatBytes(Math.max(0, fullestDrive.total_bytes - fullestDrive.used_bytes))} is free of ${formatBytes(fullestDrive.total_bytes)} on ${fullestDrive.mountpoint}.`, action: fullestDrive.percent >= 85 ? "Prioritize this drive; keep enough room for Windows updates and temporary files." : "Detected drives currently have reasonable free capacity." },
      { state: "next", title: "Review storage safely", evidence: "SysWatch intentionally does not scan or list personal files.", action: "Open Windows Settings → System → Storage to review categories, Downloads, and temporary files." },
      { state: "next", title: "Avoid unsafe cleanup", evidence: "Deleting unknown Windows folders can damage installed applications or the operating system.", action: "Move personal files or uninstall known unused apps instead of manually deleting system folders." },
    ];
  } else if (issue === "internet") {
    title = "Why does the internet feel slow?";
    summary = "Network activity shows current traffic, but it does not measure your connection's maximum internet speed.";
    steps = [
      { state: quickCheck && quickCheck.latency_ms > 100 ? "review" : quickCheck ? "normal" : "next", title: "Check browser-to-server latency", evidence: quickCheck ? `The latest browser estimate measured ${quickCheck.latency_ms.toFixed(0)} ms latency.` : "No saved browser Quick Health Check is available.", action: quickCheck ? (quickCheck.latency_ms > 100 ? "Run the check again near the router and compare the result." : "Latency to SysWatch is currently reasonable; the affected website or download may be the issue.") : "Run a Quick Health Check from this dashboard to create a basic latency estimate." },
      { state: "normal", title: "Observe current transfer activity", evidence: `Download is ${formatRate(sample.network_rx_bytes_per_second)} and upload is ${formatRate(sample.network_tx_bytes_per_second)} in the latest interval.`, action: "High activity may indicate an active download, sync, update, or stream; SysWatch does not inspect its contents." },
      { state: "next", title: "Confirm with a dedicated speed test", evidence: "SysWatch does not yet provide a full ISP download/upload capacity test.", action: "Pause known downloads and use a trusted speed-test service before changing network settings." },
    ];
  } else {
    title = "Why did the computer crash or restart?";
    const latestEvent = reliabilityEvents[0];
    const explained = latestEvent ? explainReliabilityEvent(latestEvent) : null;
    steps = [
      { state: machineStatus === "offline" ? "review" : "normal", title: "Confirm whether monitoring resumed", evidence: machineStatus === "online" ? "The Windows monitor is currently reporting again." : "The Windows monitor is currently offline.", action: machineStatus === "online" ? "Continue with the event review below." : "Start the computer and wait for SysWatch to receive a new sample." },
      { state: latestEvent ? "review" : "next", title: "Review the latest reliability event", evidence: latestEvent && explained ? `${explained.title} (${latestEvent.provider}, event ${latestEvent.event_id}).` : "No limited reliability event metadata is available for this device and time range.", action: explained ? explained.recommendation : "Enable Windows reliability monitoring through the installer, or inspect Event Viewer directly." },
      { state: "next", title: "Look for repetition before changing Windows", evidence: "One unexpected restart does not identify a definite hardware or software cause.", action: "Record what was happening and seek support if the same provider/event returns or important work is affected." },
    ];
  }
  if (offlineStep) steps = [offlineStep, ...steps];
  return { title, summary, steps };
}

function assessDeviceHealth(
  sample: MetricSample | null,
  machineStatus: MachineSummary["status"] | undefined,
  apiConnected: boolean,
  activeAlertCount: number,
): DeviceHealthAssessment {
  if (!apiConnected) {
    return { score: null, level: "unavailable", label: "Service unavailable", summary: "SysWatch cannot currently reach its local monitoring service.", insights: [] };
  }
  if (!sample || !machineStatus) {
    return { score: null, level: "unavailable", label: "Waiting for monitor", summary: "Connect the Windows monitor to calculate this computer's real health.", insights: [] };
  }

  let score = 100;
  const insights: DeviceHealthInsight[] = [];
  const topCpuProcess = [...sample.top_processes].sort((left, right) => right.cpu_percent - left.cpu_percent)[0];
  const topMemoryProcess = [...sample.top_processes].sort((left, right) => right.memory_bytes - left.memory_bytes)[0];

  if (sample.cpu_percent >= 90) {
    score -= 25;
    insights.push({ metric: "CPU", level: "critical", title: "Processor is heavily loaded", explanation: `${sample.cpu_percent.toFixed(1)}% of the processor is in use. Apps may respond slowly while this continues.`, recommendation: topCpuProcess ? `Review ${topCpuProcess.name}, currently the highest measured CPU user, before closing anything.` : "Close an unneeded demanding app and check whether CPU usage drops over the next few samples." });
  } else if (sample.cpu_percent >= 75) {
    score -= 12;
    insights.push({ metric: "CPU", level: "attention", title: "Processor is busy", explanation: `${sample.cpu_percent.toFixed(1)}% CPU usage leaves limited capacity for additional work.`, recommendation: topCpuProcess ? `Check whether ${topCpuProcess.name} is doing expected work; do not end it if you are unsure.` : "Watch the trend. If it remains high, review recently opened or background applications." });
  } else {
    insights.push({ metric: "CPU", level: "healthy", title: "Processor has available capacity", explanation: `${sample.cpu_percent.toFixed(1)}% CPU usage is within the current healthy range.`, recommendation: "No action is needed unless the computer still feels slow." });
  }

  if (sample.ram_percent >= 90) {
    score -= 25;
    insights.push({ metric: "Memory", level: "critical", title: "Memory is nearly full", explanation: `${formatBytes(sample.ram_used_bytes)} of ${formatBytes(sample.ram_total_bytes)} is in use. Windows may rely more on slower virtual memory.`, recommendation: topMemoryProcess ? `${topMemoryProcess.name} is the largest measured memory user. Save work before closing any application.` : "Save your work and close unused applications or browser tabs." });
  } else if (sample.ram_percent >= 80) {
    score -= 12;
    insights.push({ metric: "Memory", level: "attention", title: "Memory usage is high", explanation: `${sample.ram_percent.toFixed(1)}% of memory is in use, so opening more applications may reduce responsiveness.`, recommendation: topMemoryProcess ? `Review ${topMemoryProcess.name} first, then close only applications you recognize and no longer need.` : "Close apps or tabs you no longer need and check the next reading." });
  } else {
    insights.push({ metric: "Memory", level: "healthy", title: "Memory has enough headroom", explanation: `${formatBytes(sample.ram_used_bytes)} of ${formatBytes(sample.ram_total_bytes)} is currently in use.`, recommendation: "No memory action is currently needed." });
  }

  if (sample.disk_percent >= 95) {
    score -= 25;
    insights.push({ metric: "Storage", level: "critical", title: "System drive is almost full", explanation: `Only ${formatBytes(Math.max(0, sample.disk_total_bytes - sample.disk_used_bytes))} remains free on the system drive.`, recommendation: "Remove or move unneeded files soon and keep enough space for Windows updates." });
  } else if (sample.disk_percent >= 85) {
    score -= 12;
    insights.push({ metric: "Storage", level: "attention", title: "System drive space is getting low", explanation: `${sample.disk_percent.toFixed(1)}% of the system drive is occupied.`, recommendation: "Review downloads, temporary files, and large applications before the drive fills up." });
  } else {
    insights.push({ metric: "Storage", level: "healthy", title: "System drive has free space", explanation: `${sample.disk_percent.toFixed(1)}% of the system drive is occupied.`, recommendation: "No storage cleanup is currently required." });
  }

  if (machineStatus !== "online") score -= 35;
  if (activeAlertCount > 0) score -= Math.min(20, activeAlertCount * 8);
  score = Math.max(0, Math.min(100, score));

  const level: DeviceHealthLevel = machineStatus !== "online" || score < 60 ? "critical" : activeAlertCount > 0 || score < 85 ? "attention" : "healthy";
  const label = machineStatus !== "online" ? "Monitor offline" : level === "critical" ? "Action recommended" : level === "attention" ? "Needs attention" : "Healthy";
  const concern = insights.find((insight) => insight.level === "critical") ?? insights.find((insight) => insight.level === "attention");
  const summary = machineStatus !== "online"
    ? "The last saved reading is shown, but the Windows monitor is no longer reporting live data."
    : concern
      ? `${concern.title}. ${concern.recommendation}`
      : activeAlertCount > 0
        ? `${activeAlertCount} unresolved alert${activeAlertCount === 1 ? "" : "s"} still needs review.`
        : "CPU, memory, and system-drive capacity are all within the current healthy ranges.";

  return { score, level, label, summary, insights };
}

function HistoryChart({ samples, alerts = [], reliabilityEvents = [] }: { samples: MetricSample[]; alerts?: AlertItem[]; reliabilityEvents?: ReliabilityEvent[] }) {
  const width = 1250;
  const height = 210;
  const left = 50;
  const right = 18;
  const top = 16;
  const bottom = 30;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const firstTime = new Date(samples[0].captured_at).getTime();
  const lastTime = new Date(samples[samples.length - 1].captured_at).getTime();
  const chartMarkers = [
    ...alerts.map((alert) => ({ id: `alert-${alert.id}`, time: new Date(alert.opened_at).getTime(), kind: "alert", label: `${alert.rule_name} opened` })),
    ...reliabilityEvents.map((event) => ({ id: `event-${event.id}`, time: new Date(event.occurred_at).getTime(), kind: "event", label: `${event.provider} event ${event.event_id}` })),
  ].filter((marker) => marker.time >= firstTime && marker.time <= lastTime).slice(-30);
  const markerX = (time: number) => left + ((time - firstTime) / Math.max(1, lastTime - firstTime)) * plotWidth;
  const points = (key: "cpu_percent" | "ram_percent") => samples
    .map((sample, index) => {
      const x = left + (index / Math.max(1, samples.length - 1)) * plotWidth;
      const y = top + (1 - sample[key] / 100) * plotHeight;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="history-chart-wrap">
      <svg className="history-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="CPU and memory utilization history from zero to one hundred percent">
        {[0, 25, 50, 75, 100].map((value) => {
          const y = top + (1 - value / 100) * plotHeight;
          return (
            <g key={value}>
              <line x1={left} x2={width - right} y1={y} y2={y} className="chart-grid-line" />
              <text x={left - 8} y={y + 4} textAnchor="end" className="chart-axis-label">{value}%</text>
            </g>
          );
        })}
        <polyline points={points("cpu_percent")} className="chart-line chart-line-cpu" />
        <polyline points={points("ram_percent")} className="chart-line chart-line-ram" />
        {chartMarkers.map((marker) => <g className={`chart-marker ${marker.kind}`} key={marker.id}>
          <line x1={markerX(marker.time)} x2={markerX(marker.time)} y1={top} y2={height - bottom} />
          <circle cx={markerX(marker.time)} cy={top + 5} r="4"><title>{marker.label}</title></circle>
        </g>)}
        <text x={left} y={height - 7} className="chart-axis-label">{formatCapturedAt(samples[0].captured_at)}</text>
        <text x={width - right} y={height - 7} textAnchor="end" className="chart-axis-label">{formatCapturedAt(samples[samples.length - 1].captured_at)}</text>
      </svg>
    </div>
  );
}

// ----- Health checks page -----

function healthRating(score: number): { label: string; tone: "good" | "fair" | "poor" } {
  if (score >= 85) return { label: "Excellent", tone: "good" };
  if (score >= 70) return { label: "Good", tone: "good" };
  if (score >= 50) return { label: "Fair", tone: "fair" };
  return { label: "Needs attention", tone: "poor" };
}

function connectionRating(latencyMs: number): { label: string; tone: "good" | "fair" | "poor" } {
  if (latencyMs <= 50) return { label: "Fast", tone: "good" };
  if (latencyMs <= 120) return { label: "OK", tone: "fair" };
  return { label: "Slow", tone: "poor" };
}

function healthCheckAdvice(check: SavedHealthCheck): string {
  if (check.latency_ms > 120) return "The connection to SysWatch was slow. Pause large downloads or check the network, then test again.";
  if (check.responsiveness_score < 65) return "The page was slow to respond. Close tabs or apps you are not using, then test again.";
  if (check.compute_score < 65) return "Calculations ran slower than expected. Close heavy tabs and background apps, then compare another check.";
  return "This browser session responded well. For real CPU, memory and disk readings, connect the computer with SysWatch Monitor.";
}

function HealthTrendChart({ checks }: { checks: SavedHealthCheck[] }) {
  const ordered = [...checks].reverse(); // oldest first
  const width = 520;
  const height = 180;
  const left = 40;
  const right = 16;
  const top = 14;
  const bottom = 30;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const x = (index: number) => left + (ordered.length === 1 ? plotWidth / 2 : (index / (ordered.length - 1)) * plotWidth);
  const y = (score: number) => top + (1 - score / 100) * plotHeight;
  const points = ordered.map((check, index) => `${x(index).toFixed(1)},${y(check.score).toFixed(1)}`).join(" ");
  const shortDate = (value: string) => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <svg className="health-trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Health check scores over time, from ${ordered[0].score} to ${ordered[ordered.length - 1].score}`}>
      <rect x={left} y={y(100)} width={plotWidth} height={y(70) - y(100)} className="trend-band good" />
      <rect x={left} y={y(70)} width={plotWidth} height={y(50) - y(70)} className="trend-band fair" />
      <rect x={left} y={y(50)} width={plotWidth} height={y(0) - y(50)} className="trend-band poor" />
      {[0, 50, 70, 100].map((value) => <g key={value}>
        <line x1={left} x2={width - right} y1={y(value)} y2={y(value)} className="chart-grid-line" />
        <text x={left - 8} y={y(value) + 4} textAnchor="end" className="chart-axis-label">{value}</text>
      </g>)}
      <polyline points={points} className="trend-line" />
      {ordered.map((check, index) => <circle key={check.id} cx={x(index)} cy={y(check.score)} r={index === ordered.length - 1 ? 6 : 4} className={`trend-dot ${healthRating(check.score).tone}${index === ordered.length - 1 ? " latest" : ""}`}>
        <title>{`${check.score}/100 · ${new Date(check.created_at).toLocaleString()}`}</title>
      </circle>)}
      <text x={left} y={height - 8} className="chart-axis-label">{shortDate(ordered[0].created_at)}</text>
      {ordered.length > 1 && <text x={width - right} y={height - 8} textAnchor="end" className="chart-axis-label">{shortDate(ordered[ordered.length - 1].created_at)}</text>}
    </svg>
  );
}

function HealthCheckHistory({ checks, hideLatest }: { checks: SavedHealthCheck[]; hideLatest: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const latest = checks[0];
  const previous = checks[1];
  const change = previous ? latest.score - previous.score : null;
  const rating = healthRating(latest.score);
  const scores = checks.map((check) => check.score);
  const average = Math.round(scores.reduce((total, score) => total + score, 0) / scores.length);
  const best = checks.reduce((top, check) => (check.score > top.score ? check : top), latest);
  // Trend: the last 3 checks compared with the 3 before them.
  const recent = scores.slice(0, 3);
  const earlier = scores.slice(3, 6);
  const trendDelta = earlier.length
    ? Math.round(recent.reduce((a, b) => a + b, 0) / recent.length - earlier.reduce((a, b) => a + b, 0) / earlier.length)
    : null;
  const trendLabel = trendDelta === null ? "Not enough checks yet" : trendDelta >= 3 ? `Improving (+${trendDelta})` : trendDelta <= -3 ? `Declining (${trendDelta})` : "Steady";
  const parts = [
    { name: "Connection", value: `${latest.latency_ms.toFixed(0)} ms`, meter: Math.max(0, Math.min(100, 105 - latest.latency_ms * 0.7)), rating: connectionRating(latest.latency_ms), help: "How quickly this SysWatch server answered. Counts for 40% of the score." },
    { name: "Responsiveness", value: `${latest.responsiveness_score}/100`, meter: latest.responsiveness_score, rating: healthRating(latest.responsiveness_score), help: "How smoothly the page kept drawing while busy. Counts for 30%." },
    { name: "Compute", value: `${latest.compute_score}/100`, meter: latest.compute_score, rating: healthRating(latest.compute_score), help: "How fast a short calculation ran in this browser. Counts for 30%." },
  ];
  const rows = showAll ? checks : checks.slice(0, 8);

  return (
    <div className="health-history-v2">
      {!hideLatest && <div className="health-latest">
        <div className={`health-score-card ${rating.tone}`}>
          <span>Latest score</span>
          <strong>{latest.score}<small>/100</small></strong>
          <b>{rating.label}</b>
          <p>{change === null ? "First saved check" : change === 0 ? "Same as the previous check" : `${change > 0 ? "+" : ""}${change} points since the previous check`}</p>
          <small>{new Date(latest.created_at).toLocaleString()} · {latest.browser}</small>
        </div>
        <div className="health-breakdown">
          <h3>What made up this score</h3>
          {parts.map((part) => <div className="health-part" key={part.name}>
            <div className="health-part-top"><strong>{part.name}</strong><span className={`health-tag ${part.rating.tone}`}>{part.rating.label}</span><b>{part.value}</b></div>
            <span className="health-part-meter"><i className={part.rating.tone} style={{ width: `${part.meter}%` }} /></span>
            <small>{part.help}</small>
          </div>)}
          <p className="health-advice"><strong>What to do:</strong> {healthCheckAdvice(latest)}</p>
        </div>
      </div>}

      <div className="health-stats">
        <div><span>Average</span><strong>{average}</strong><small>across {checks.length} check{checks.length === 1 ? "" : "s"}</small></div>
        <div><span>Best</span><strong>{best.score}</strong><small>{new Date(best.created_at).toLocaleDateString()}</small></div>
        <div><span>Trend</span><strong className={`trend-text ${trendDelta === null ? "" : trendDelta >= 3 ? "good" : trendDelta <= -3 ? "poor" : ""}`}>{trendLabel}</strong><small>last 3 checks vs the 3 before</small></div>
      </div>

      {checks.length >= 2 && <div className="health-trend">
        <h3>Score over time</h3>
        <HealthTrendChart checks={checks} />
        <p className="health-trend-legend"><span className="good" />70+ good or excellent <span className="fair" />50–69 fair <span className="poor" />below 50 needs attention</p>
      </div>}

      <div className="health-table-wrap">
        <table className="health-table">
          <thead><tr><th>Date</th><th>Score</th><th>Connection</th><th>Responsiveness</th><th>Compute</th><th>Browser</th></tr></thead>
          <tbody>
            {rows.map((check) => {
              const rowRating = healthRating(check.score);
              return <tr key={check.id}>
                <td>{new Date(check.created_at).toLocaleString()}</td>
                <td><span className={`health-tag ${rowRating.tone}`}>{check.score} · {rowRating.label}</span></td>
                <td>{check.latency_ms.toFixed(0)} ms</td>
                <td>{check.responsiveness_score}/100</td>
                <td>{check.compute_score}/100</td>
                <td>{check.browser}</td>
              </tr>;
            })}
          </tbody>
        </table>
        {checks.length > 8 && <button className="table-action-button" type="button" onClick={() => setShowAll((value) => !value)}>{showAll ? "Show fewer" : `Show all ${checks.length} checks`}</button>}
      </div>
      <p className="health-note">These are browser estimates, not Windows readings. SysWatch keeps your latest 30 checks.</p>
    </div>
  );
}

function Dashboard({ user, onLogout, onUserUpdated }: { user: HumanUser; onLogout: () => Promise<void>; onUserUpdated: (user: HumanUser) => void }) {
  const agentServerUrl = apiBaseUrl.startsWith("http")
    ? new URL(apiBaseUrl).origin
    : window.location.port === "5173"
      ? `${window.location.protocol}//${window.location.hostname}:8000`
      : window.location.origin;
  const [serviceState, setServiceState] = useState<ServiceState>({ kind: "loading" });
  const [machines, setMachines] = useState<MachineSummary[]>([]);
  const { canInstall: canInstallApp, install: installApp } = useInstallPrompt();
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const [selectedMachineId, setSelectedMachineId] = useState<string | null>(null);
  const [historyRange, setHistoryRange] = useState<1 | 24>(1);
  const [history, setHistory] = useState<MetricSample[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [monitoringCoverage, setMonitoringCoverage] = useState<MonitoringCoverage | null>(null);
  const [dailySummary, setDailySummary] = useState<DailySummary | null>(null);
  const [dailySummaryLoading, setDailySummaryLoading] = useState(false);
  const [baseline, setBaseline] = useState<MachineBaseline | null>(null);
  const [baselineRange, setBaselineRange] = useState<24 | 168>(168);
  const [baselineLoading, setBaselineLoading] = useState(false);
  const [reliabilityEvents, setReliabilityEvents] = useState<ReliabilityEvent[]>([]);
  const [reliabilityRange, setReliabilityRange] = useState<24 | 168>(168);
  const [reliabilityLoading, setReliabilityLoading] = useState(false);
  const [alertRules, setAlertRules] = useState<AlertRule[]>([]);
  // Rules with unsaved edits; the 5-second refresh must not overwrite what the admin is typing.
  const editedRuleIds = useRef(new Set<number>());
  const [ruleNotices, setRuleNotices] = useState<Record<number, { kind: "saved" | "error"; text: string }>>({});
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [selectedAlertContextId, setSelectedAlertContextId] = useState<number | null>(null);
  const [alertContext, setAlertContext] = useState<AlertContext | null>(null);
  const [alertContextLoading, setAlertContextLoading] = useState(false);
  const [alertContextError, setAlertContextError] = useState("");
  const [alertStatusFilter, setAlertStatusFilter] = useState<"all" | AlertItem["status"]>("all");
  const [alertSeverityFilter, setAlertSeverityFilter] = useState<"all" | "warning" | "critical">("all");
  const [alertMachineFilter, setAlertMachineFilter] = useState("all");
  const [visibleAlertCount, setVisibleAlertCount] = useState(8);
  const [alertsLoaded, setAlertsLoaded] = useState(false);
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreferences>({
    browser_notifications_enabled: false,
    notify_critical: true,
    notify_warning: false,
    email_alerts_enabled: false,
    weekly_summary_enabled: false,
  });
  const [notificationSaving, setNotificationSaving] = useState(false);
  const seenAlertIds = useRef<Set<number>>(new Set());
  const notificationsInitialized = useRef(false);
  const [reportHours, setReportHours] = useState<24 | 168>(24);
  const [reportDownload, setReportDownload] = useState<"csv" | "pdf" | null>(null);
  const [reportNotice, setReportNotice] = useState("");
  const [reportPreview, setReportPreview] = useState<DailySummary | null>(null);
  const [reportPreviewLoading, setReportPreviewLoading] = useState(false);
  const [users, setUsers] = useState<HumanUser[]>([]);
  const [platformOverview, setPlatformOverview] = useState<PlatformOverview | null>(null);
  const [maintenanceStatus, setMaintenanceStatus] = useState<MaintenanceStatus | null>(null);
  const [publicReadiness, setPublicReadiness] = useState<PublicReadiness | null>(null);
  const [maintenanceBusy, setMaintenanceBusy] = useState<"backup" | "retention" | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [deviceLink, setDeviceLink] = useState<DeviceLinkRequest | null>(null);
  const [agentRelease, setAgentRelease] = useState<AgentRelease | null>(null);
  const [adminNotice, setAdminNotice] = useState("");
  const [editingMachineId, setEditingMachineId] = useState<string | null>(null);
  const [machineNameDraft, setMachineNameDraft] = useState("");
  const [machineSaving, setMachineSaving] = useState(false);
  const [machineNotice, setMachineNotice] = useState("");
  const [newUser, setNewUser] = useState({ username: "", display_name: "", password: "", role: "viewer" as "admin" | "viewer" });
  const [healthChecks, setHealthChecks] = useState<SavedHealthCheck[]>([]);
  const [dashboardCheckOpen, setDashboardCheckOpen] = useState(false);
  const [dashboardCheckState, setDashboardCheckState] = useState<"idle" | "running" | "complete" | "error">("idle");
  const [dashboardCheckProgress, setDashboardCheckProgress] = useState(0);
  const [dashboardCheckPhase, setDashboardCheckPhase] = useState("Ready to run in your dashboard");
  const [dashboardCheckResult, setDashboardCheckResult] = useState<QuickCheckResult | null>(null);
  const [dashboardCheckError, setDashboardCheckError] = useState("");
  const [troubleshootingIssue, setTroubleshootingIssue] = useState<TroubleshootingIssue | null>(null);
  const [profileName, setProfileName] = useState(user.display_name);
  const [recoveryEmail, setRecoveryEmail] = useState(user.email ?? "");
  const [emailSubmitting, setEmailSubmitting] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [accountNotice, setAccountNotice] = useState("");
  const [initialDataLoaded, setInitialDataLoaded] = useState(false);
  const [onboardingExpanded, setOnboardingExpanded] = useState(() => {
    try {
      return window.localStorage.getItem(`syswatch-onboarding-${user.id}`) !== "collapsed";
    } catch {
      return true;
    }
  });
  const isAdmin = user.role === "admin";

  async function checkHealth() {
    setServiceState({ kind: "loading" });
    try {
      const response = await apiFetch(`${apiBaseUrl}/health`);
      const health = (await response.json()) as HealthResponse;
      if (!response.ok || health.status !== "healthy") {
        throw new Error("The API responded, but one of its services is unavailable.");
      }
      setServiceState({ kind: "connected", health });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown connection error";
      setServiceState({ kind: "error", message });
    }
  }

  /** Returns false only when the server could not be reached at all. */
  async function checkMachines(): Promise<boolean> {
    let response: Response;
    try {
      response = await apiFetch(`${apiBaseUrl}/v1/machines`);
    } catch {
      // Network failure: keep showing the last data instead of emptying the dashboard.
      setServerUnreachable(true);
      return false;
    }
    setServerUnreachable(false);
    try {
      if (!response.ok) throw new Error(`Machines request failed with HTTP ${response.status}.`);
      const receivedMachines = (await response.json()) as MachineSummary[];
      setMachines(receivedMachines);
      setSelectedMachineId((current) => current && receivedMachines.some((machine) => machine.machine_id === current) ? current : receivedMachines[0]?.machine_id ?? null);
    } catch {
      setMachines([]);
    }
    return true;
  }

  async function checkAlerts() {
    try {
      const [rulesResponse, alertsResponse] = await Promise.all([
        apiFetch(`${apiBaseUrl}/v1/alert-rules`),
        apiFetch(`${apiBaseUrl}/v1/alerts?limit=500`),
      ]);
      if (rulesResponse.ok) {
        const serverRules = (await rulesResponse.json()) as AlertRule[];
        setAlertRules((current) => serverRules.map((rule) =>
          editedRuleIds.current.has(rule.id) ? current.find((item) => item.id === rule.id) ?? rule : rule,
        ));
      }
      if (alertsResponse.ok) {
        setAlerts((await alertsResponse.json()) as AlertItem[]);
        setAlertsLoaded(true);
      }
    } catch {
      // Keep the last successful alert state during a temporary connection issue.
    }
  }

  async function refreshAll() {
    try {
      await Promise.all([checkHealth(), checkMachines(), checkAlerts(), checkHealthChecks(), checkNotificationPreferences(), checkAgentRelease(), isAdmin ? checkAdminPortal() : Promise.resolve()]);
    } finally {
      setInitialDataLoaded(true);
    }
  }

  async function checkAgentRelease() {
    const response = await apiFetch(`${apiBaseUrl}/v1/agent/release`);
    if (response.ok) setAgentRelease((await response.json()) as AgentRelease);
  }

  async function checkNotificationPreferences() {
    const response = await apiFetch(`${apiBaseUrl}/v1/me/notification-preferences`);
    if (response.ok) setNotificationPreferences((await response.json()) as NotificationPreferences);
  }

  async function checkHealthChecks() {
    const response = await apiFetch(`${apiBaseUrl}/v1/health-checks`);
    if (response.ok) setHealthChecks((await response.json()) as SavedHealthCheck[]);
  }

  async function runDashboardQuickCheck() {
    setDashboardCheckOpen(true);
    setDashboardCheckState("running");
    setDashboardCheckProgress(0);
    setDashboardCheckPhase("Starting Quick Health Check");
    setDashboardCheckResult(null);
    setDashboardCheckError("");
    try {
      const result = await performQuickCheck((progress, phase) => {
        setDashboardCheckProgress(progress);
        setDashboardCheckPhase(phase);
      });
      setDashboardCheckResult(result);
      setDashboardCheckState("complete");
      const response = await apiFetch(`${apiBaseUrl}/v1/health-checks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          score: result.score,
          latency_ms: result.latencyMs,
          responsiveness_score: result.responsivenessScore,
          compute_score: result.computeScore,
          browser: result.browser,
          logical_processors: result.logicalProcessors,
          device_memory_gb: result.deviceMemoryGb,
        }),
      });
      if (!response.ok) throw new Error("The completed result could not be saved.");
      await checkHealthChecks();
      setDashboardCheckPhase("Complete and saved to your health check history");
    } catch (error) {
      setDashboardCheckState("error");
      setDashboardCheckPhase("Quick Health Check could not be completed");
      setDashboardCheckError(error instanceof Error ? error.message : "Please try again.");
    }
  }

  async function checkAdminPortal() {
    if (!isAdmin) return;
    const [usersResponse, overviewResponse, auditResponse, maintenanceResponse, readinessResponse] = await Promise.all([
      apiFetch(`${apiBaseUrl}/v1/users`),
      apiFetch(`${apiBaseUrl}/v1/admin/overview`),
      apiFetch(`${apiBaseUrl}/v1/admin/audit-logs?limit=30`),
      apiFetch(`${apiBaseUrl}/v1/admin/maintenance`),
      apiFetch(`${apiBaseUrl}/v1/admin/public-readiness`),
    ]);
    if (usersResponse.ok) setUsers((await usersResponse.json()) as HumanUser[]);
    if (overviewResponse.ok) setPlatformOverview((await overviewResponse.json()) as PlatformOverview);
    if (auditResponse.ok) setAuditLogs((await auditResponse.json()) as AuditLog[]);
    if (maintenanceResponse.ok) setMaintenanceStatus((await maintenanceResponse.json()) as MaintenanceStatus);
    if (readinessResponse.ok) setPublicReadiness((await readinessResponse.json()) as PublicReadiness);
  }

  useEffect(() => {
    void refreshAll();
    // Refresh every 5 seconds; while the server is unreachable, wait twice as long
    // after each failed attempt (up to a minute) instead of retrying non-stop.
    let delay = 5_000;
    let refreshTimer = 0;
    let stopped = false;
    const scheduleRefresh = () => {
      refreshTimer = window.setTimeout(async () => {
        const reachable = await checkMachines();
        if (reachable) void checkAlerts();
        delay = reachable ? 5_000 : Math.min(delay * 2, 60_000);
        if (!stopped) scheduleRefresh();
      }, delay);
    };
    scheduleRefresh();
    return () => {
      stopped = true;
      window.clearTimeout(refreshTimer);
    };
  }, []);

  // Each sidebar link is its own page, chosen by the URL hash (#alerts, #reports, ...),
  // so Back, Refresh, and bookmarks keep working without a router library.
  const [page, setPage] = useState<DashboardPage>(() => pageFromHash(window.location.hash));
  const [hashTarget, setHashTarget] = useState(() => window.location.hash.slice(1));
  // Regular Users who open #platform-admin land on Overview instead of a blank page.
  const activePage: DashboardPage = page === "platform-admin" && !isAdmin ? "overview" : page;
  useEffect(() => {
    const onHashChange = () => {
      setPage(pageFromHash(window.location.hash));
      setHashTarget(window.location.hash.slice(1));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  useEffect(() => {
    // Open a page at its top, unless the link pointed at a part inside it (e.g. #machines).
    const target = hashTarget && hashTarget !== activePage ? document.getElementById(hashTarget) : null;
    // "instant": the stylesheet enables smooth scrolling, but a new page should not glide into place.
    if (target) target.scrollIntoView({ block: "start", behavior: "instant" });
    else window.scrollTo({ top: 0, behavior: "instant" });
    // Keep the active link visible inside the sidebar (vertical) or phone menu (horizontal)
    // without scrollIntoView, which would also scroll the page itself.
    const nav = document.querySelector<HTMLElement>(".side-nav");
    const activeLink = nav?.querySelector<HTMLElement>("a.active");
    if (nav && activeLink) {
      const navBox = nav.getBoundingClientRect();
      const linkBox = activeLink.getBoundingClientRect();
      if (linkBox.left < navBox.left || linkBox.right > navBox.right) nav.scrollLeft += linkBox.left - navBox.left - 16;
      if (linkBox.top < navBox.top || linkBox.bottom > navBox.bottom) nav.scrollTop += linkBox.top - navBox.top - 16;
    }
    document.title = `${dashboardPages[activePage].title} - SysWatch`;
  }, [activePage, hashTarget]);

  useEffect(() => {
    if (!alertsLoaded) return;
    const activeAlerts = alerts.filter((alert) => alert.status === "active");
    if (!notificationsInitialized.current) {
      seenAlertIds.current = new Set(activeAlerts.map((alert) => alert.id));
      notificationsInitialized.current = true;
      return;
    }
    for (const alert of activeAlerts) {
      if (seenAlertIds.current.has(alert.id)) continue;
      seenAlertIds.current.add(alert.id);
      const severityEnabled = alert.severity === "critical"
        ? notificationPreferences.notify_critical
        : notificationPreferences.notify_warning;
      if (
        notificationPreferences.browser_notifications_enabled
        && severityEnabled
        && "Notification" in window
        && Notification.permission === "granted"
      ) {
        const explanation = explainAlert(alert.metric);
        new Notification(`SysWatch: ${alert.rule_name}`, {
          body: `${alert.hostname}: ${explanation.reason}`,
          tag: `syswatch-alert-${alert.id}`,
        });
      }
    }
  }, [alerts, alertsLoaded, notificationPreferences]);

  useEffect(() => {
    setVisibleAlertCount(8);
  }, [alertStatusFilter, alertSeverityFilter, alertMachineFilter]);

  useEffect(() => {
    if (!selectedMachineId) {
      setHistory([]);
      return;
    }
    let cancelled = false;
    async function loadHistory() {
      setHistoryLoading(true);
      try {
        const response = await apiFetch(`${apiBaseUrl}/v1/machines/${selectedMachineId}/metrics?hours=${historyRange}`);
        if (!response.ok) throw new Error(`History request failed with HTTP ${response.status}.`);
        if (!cancelled) setHistory((await response.json()) as MetricSample[]);
      } catch {
        if (!cancelled) setHistory([]);
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    }
    void loadHistory();
    const historyTimer = window.setInterval(() => void loadHistory(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(historyTimer);
    };
  }, [selectedMachineId, historyRange]);

  useEffect(() => {
    if (!selectedMachineId) {
      setMonitoringCoverage(null);
      return;
    }
    let cancelled = false;
    async function loadCoverage() {
      try {
        const response = await apiFetch(`${apiBaseUrl}/v1/machines/${selectedMachineId}/coverage?hours=${historyRange}`);
        if (!response.ok) throw new Error(`Coverage request failed with HTTP ${response.status}.`);
        if (!cancelled) setMonitoringCoverage((await response.json()) as MonitoringCoverage);
      } catch {
        if (!cancelled) setMonitoringCoverage(null);
      }
    }
    void loadCoverage();
    const coverageTimer = window.setInterval(() => void loadCoverage(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(coverageTimer);
    };
  }, [selectedMachineId, historyRange]);

  useEffect(() => {
    if (!selectedMachineId) {
      setDailySummary(null);
      return;
    }
    let cancelled = false;
    async function loadDailySummary() {
      setDailySummaryLoading(true);
      try {
        const response = await apiFetch(`${apiBaseUrl}/v1/machines/${selectedMachineId}/daily-summary`);
        if (!response.ok) throw new Error(`Daily summary request failed with HTTP ${response.status}.`);
        if (!cancelled) setDailySummary((await response.json()) as DailySummary);
      } catch {
        if (!cancelled) setDailySummary(null);
      } finally {
        if (!cancelled) setDailySummaryLoading(false);
      }
    }
    void loadDailySummary();
    const summaryTimer = window.setInterval(() => void loadDailySummary(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(summaryTimer);
    };
  }, [selectedMachineId]);

  // Reports page: preview what the CSV/PDF will contain for the chosen computer and range.
  useEffect(() => {
    if (activePage !== "reports" || !selectedMachineId) return;
    let cancelled = false;
    setReportPreviewLoading(true);
    void (async () => {
      try {
        const response = await apiFetch(`${apiBaseUrl}/v1/machines/${selectedMachineId}/daily-summary?hours=${reportHours}`);
        if (!response.ok) throw new Error(`Report preview request failed with HTTP ${response.status}.`);
        if (!cancelled) setReportPreview((await response.json()) as DailySummary);
      } catch {
        if (!cancelled) setReportPreview(null);
      } finally {
        if (!cancelled) setReportPreviewLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activePage, selectedMachineId, reportHours]);

  useEffect(() => {
    if (!selectedMachineId) {
      setBaseline(null);
      return;
    }
    let cancelled = false;
    async function loadBaseline() {
      setBaselineLoading(true);
      try {
        const response = await apiFetch(`${apiBaseUrl}/v1/machines/${selectedMachineId}/baseline?hours=${baselineRange}`);
        if (!response.ok) throw new Error(`Baseline request failed with HTTP ${response.status}.`);
        if (!cancelled) setBaseline((await response.json()) as MachineBaseline);
      } catch {
        if (!cancelled) setBaseline(null);
      } finally {
        if (!cancelled) setBaselineLoading(false);
      }
    }
    void loadBaseline();
    return () => { cancelled = true; };
  }, [selectedMachineId, baselineRange]);

  useEffect(() => {
    if (!selectedMachineId) {
      setReliabilityEvents([]);
      return;
    }
    let cancelled = false;
    async function loadReliabilityEvents() {
      setReliabilityLoading(true);
      try {
        const response = await apiFetch(`${apiBaseUrl}/v1/machines/${selectedMachineId}/reliability-events?hours=${reliabilityRange}`);
        if (!response.ok) throw new Error(`Reliability request failed with HTTP ${response.status}.`);
        if (!cancelled) setReliabilityEvents((await response.json()) as ReliabilityEvent[]);
      } catch {
        if (!cancelled) setReliabilityEvents([]);
      } finally {
        if (!cancelled) setReliabilityLoading(false);
      }
    }
    void loadReliabilityEvents();
    return () => { cancelled = true; };
  }, [selectedMachineId, reliabilityRange]);

  useEffect(() => {
    if (!deviceLink || deviceLink.status !== "pending") return;
    const activeDeviceLink = deviceLink;
    let cancelled = false;
    async function checkDeviceLink() {
      if (Date.now() >= new Date(activeDeviceLink.expires_at).getTime()) {
        setDeviceLink((current) => current ? { ...current, status: "expired" } : null);
        return;
      }
      const response = await apiFetch(`${apiBaseUrl}/v1/agent/enrollment-tokens/${activeDeviceLink.request_id}`);
      if (!response.ok || cancelled) return;
      const result = (await response.json()) as { status: DeviceLinkRequest["status"]; expires_at: string };
      if (cancelled) return;
      setDeviceLink((current) => current ? { ...current, status: result.status } : null);
      if (result.status === "connected") {
        setAdminNotice("Computer connected successfully and linked to your account.");
        await checkMachines();
      }
    }
    void checkDeviceLink();
    const timer = window.setInterval(() => void checkDeviceLink(), 3_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [deviceLink?.request_id, deviceLink?.status]);

  const selectedMachine = machines.find((machine) => machine.machine_id === selectedMachineId) ?? machines[0];
  const sample: MetricSample | null = selectedMachine?.sample_id && selectedMachine.captured_at && selectedMachine.received_at
    ? {
        id: selectedMachine.sample_id,
        hostname: selectedMachine.hostname,
        captured_at: selectedMachine.captured_at,
        received_at: selectedMachine.received_at,
        cpu_percent: selectedMachine.cpu_percent ?? 0,
        ram_used_bytes: selectedMachine.ram_used_bytes ?? 0,
        ram_total_bytes: selectedMachine.ram_total_bytes ?? 1,
        ram_percent: selectedMachine.ram_percent ?? 0,
        disk_used_bytes: selectedMachine.disk_used_bytes ?? 0,
        disk_total_bytes: selectedMachine.disk_total_bytes ?? 1,
        disk_percent: selectedMachine.disk_percent ?? 0,
        disk_read_bytes: selectedMachine.disk_read_bytes ?? 0,
        disk_write_bytes: selectedMachine.disk_write_bytes ?? 0,
        disk_read_bytes_per_second: selectedMachine.disk_read_bytes_per_second ?? 0,
        disk_write_bytes_per_second: selectedMachine.disk_write_bytes_per_second ?? 0,
        network_rx_bytes: selectedMachine.network_rx_bytes ?? 0,
        network_tx_bytes: selectedMachine.network_tx_bytes ?? 0,
        network_rx_bytes_per_second: selectedMachine.network_rx_bytes_per_second ?? 0,
        network_tx_bytes_per_second: selectedMachine.network_tx_bytes_per_second ?? 0,
        uptime_seconds: selectedMachine.uptime_seconds ?? 0,
        os_name: selectedMachine.os_name ?? "Unknown",
        os_version: selectedMachine.os_version ?? "Unknown",
        agent_version: selectedMachine.agent_version ?? "Unknown",
        top_processes: selectedMachine.top_processes ?? [],
        drives: selectedMachine.drives ?? [],
      }
    : null;
  const onlineMachines = machines.filter((machine) => machine.status === "online").length;
  const servicesConnected = serviceState.kind === "connected";
  const unresolvedAlerts = alerts.filter((alert) => alert.status !== "resolved");
  const weekAgo = Date.now() - 7 * 86_400_000;
  const resolvedThisWeek = alerts.filter((alert) => alert.resolved_at && new Date(alert.resolved_at).getTime() >= weekAgo);
  const alertStats = {
    active: alerts.filter((alert) => alert.status === "active").length,
    acknowledged: alerts.filter((alert) => alert.status === "acknowledged").length,
    critical: unresolvedAlerts.filter((alert) => alert.severity === "critical").length,
    resolvedThisWeek: resolvedThisWeek.length,
    averageFixSeconds: resolvedThisWeek.length
      ? resolvedThisWeek.reduce((total, alert) => total + (new Date(alert.resolved_at as string).getTime() - new Date(alert.opened_at).getTime()) / 1000, 0) / resolvedThisWeek.length
      : null,
  };
  const filteredAlerts = alerts.filter((alert) =>
    (alertStatusFilter === "all" || alert.status === alertStatusFilter)
    && (alertSeverityFilter === "all" || alert.severity === alertSeverityFilter)
    && (alertMachineFilter === "all" || alert.machine_id === alertMachineFilter),
  );
  const visibleAlerts = filteredAlerts.slice(0, visibleAlertCount);
  const selectedMachineAlerts = unresolvedAlerts.filter((alert) => alert.machine_id === selectedMachine?.machine_id);
  const deviceHealth = assessDeviceHealth(sample, selectedMachine?.status, servicesConnected, selectedMachineAlerts.length);
  const machineName = (machineId: string) => {
    const machine = machines.find((item) => item.machine_id === machineId);
    return machine ? machine.display_name ?? machine.hostname : "Removed computer";
  };
  // Overview "Needs your attention": open alerts across every computer, critical and newest first.
  const attentionAlerts = [...unresolvedAlerts].sort((left, right) =>
    (left.severity === "critical" ? 0 : 1) - (right.severity === "critical" ? 0 : 1)
    || new Date(right.opened_at).getTime() - new Date(left.opened_at).getTime());
  const insightLevel = (metric: string) => deviceHealth.insights.find((insight) => insight.metric === metric)?.level ?? "healthy";
  const healthMeters = sample ? [
    { name: "CPU", percent: sample.cpu_percent, detail: "of the processor in use", level: insightLevel("CPU") },
    { name: "Memory", percent: sample.ram_percent, detail: `${formatBytes(sample.ram_used_bytes)} of ${formatBytes(sample.ram_total_bytes)}`, level: insightLevel("Memory") },
    { name: "System drive", percent: sample.disk_percent, detail: `${formatBytes(Math.max(0, sample.disk_total_bytes - sample.disk_used_bytes))} free`, level: insightLevel("Storage") },
  ] : [];
  const problemInsights = deviceHealth.insights.filter((insight) => insight.level !== "healthy");
  const topCpuProcesses = [...(sample?.top_processes ?? [])].sort((left, right) => right.cpu_percent - left.cpu_percent).slice(0, 5);
  const topMemoryProcesses = [...(sample?.top_processes ?? [])].sort((left, right) => right.memory_bytes - left.memory_bytes).slice(0, 5);
  const visibleDrives: DriveMetric[] = sample?.drives.length ? sample.drives : sample ? [{ mountpoint: "System drive", total_bytes: sample.disk_total_bytes, used_bytes: sample.disk_used_bytes, percent: sample.disk_percent }] : [];
  const latestHealthCheck = healthChecks[0];
  const healthScoreChange = healthChecks.length >= 2 ? healthChecks[0].score - healthChecks[1].score : null;
  const troubleshootingGuide = troubleshootingIssue ? buildTroubleshootingGuide(troubleshootingIssue, sample, selectedMachine?.status, reliabilityEvents, latestHealthCheck) : null;
  const reliabilityCounts = (["Shutdown", "Application", "Service", "Storage"] as const).map((category) => ({
    category,
    count: reliabilityEvents.filter((event) => explainReliabilityEvent(event).category === category).length,
  }));
  const reliabilityOther = reliabilityEvents.length - reliabilityCounts.reduce((total, item) => total + item.count, 0);
  const reliabilityShutdowns = reliabilityCounts[0].count;
  const reliabilityVerdict = reliabilityEvents.length === 0
    ? { tone: "stable", title: "Stable", detail: "No crashes, unexpected shutdowns, or failed services in this time range." }
    : reliabilityShutdowns > 0 || reliabilityEvents.length >= 6
      ? { tone: "unstable", title: "Needs a look", detail: reliabilityShutdowns > 0 ? `Windows did not shut down normally ${reliabilityShutdowns} time${reliabilityShutdowns === 1 ? "" : "s"}. Check power and what was running before each restart.` : "Errors are repeating. Look for the same category or app below." }
      : { tone: "mostly", title: "Mostly stable", detail: "A few errors were recorded. One-off errors are common; watch whether they repeat." };
  // Timeline: one bar per day (7 days) or per 3 hours (24 hours), oldest on the left.
  const reliabilityBucketHours = reliabilityRange === 168 ? 24 : 3;
  const reliabilityBucketCount = reliabilityRange / reliabilityBucketHours;
  const reliabilityTimelineEnd = reliabilityRange === 168 ? (() => { const end = new Date(); end.setHours(24, 0, 0, 0); return end.getTime(); })() : Math.ceil(Date.now() / 3_600_000) * 3_600_000;
  const reliabilityTimeline = Array.from({ length: reliabilityBucketCount }, (_, index) => {
    const start = reliabilityTimelineEnd - (reliabilityBucketCount - index) * reliabilityBucketHours * 3_600_000;
    const end = start + reliabilityBucketHours * 3_600_000;
    const events = reliabilityEvents.filter((event) => { const time = new Date(event.occurred_at).getTime(); return time >= start && time < end; });
    const label = reliabilityRange === 168 ? new Date(start).toLocaleDateString(undefined, { weekday: "short" }) : new Date(start).toLocaleTimeString(undefined, { hour: "numeric" });
    return { start, label, count: events.length, critical: events.some((event) => event.level === 1) };
  });
  const reliabilityTimelineMax = Math.max(1, ...reliabilityTimeline.map((bucket) => bucket.count));
  const baselineComparisons = baseline?.ready && sample && baseline.cpu_percent && baseline.ram_percent && baseline.disk_activity_bytes_per_second && baseline.network_activity_bytes_per_second ? [
    { name: "CPU", values: { current: sample.cpu_percent, typical: baseline.cpu_percent.median, high: baseline.cpu_percent.p90, percent: true }, current: `${sample.cpu_percent.toFixed(1)}%`, typical: `${baseline.cpu_percent.median.toFixed(1)}%`, high: `${baseline.cpu_percent.p90.toFixed(1)}%`, ...compareToBaseline(sample.cpu_percent, baseline.cpu_percent, 10, 1.35) },
    { name: "Memory", values: { current: sample.ram_percent, typical: baseline.ram_percent.median, high: baseline.ram_percent.p90, percent: true }, current: `${sample.ram_percent.toFixed(1)}%`, typical: `${baseline.ram_percent.median.toFixed(1)}%`, high: `${baseline.ram_percent.p90.toFixed(1)}%`, ...compareToBaseline(sample.ram_percent, baseline.ram_percent, 8, 1.15) },
    { name: "Disk activity", values: { current: sample.disk_read_bytes_per_second + sample.disk_write_bytes_per_second, typical: baseline.disk_activity_bytes_per_second.median, high: baseline.disk_activity_bytes_per_second.p90, percent: false }, current: formatRate(sample.disk_read_bytes_per_second + sample.disk_write_bytes_per_second), typical: formatRate(baseline.disk_activity_bytes_per_second.median), high: formatRate(baseline.disk_activity_bytes_per_second.p90), ...compareToBaseline(sample.disk_read_bytes_per_second + sample.disk_write_bytes_per_second, baseline.disk_activity_bytes_per_second, 5 * 1024 ** 2, 2) },
    { name: "Network activity", values: { current: sample.network_rx_bytes_per_second + sample.network_tx_bytes_per_second, typical: baseline.network_activity_bytes_per_second.median, high: baseline.network_activity_bytes_per_second.p90, percent: false }, current: formatRate(sample.network_rx_bytes_per_second + sample.network_tx_bytes_per_second), typical: formatRate(baseline.network_activity_bytes_per_second.median), high: formatRate(baseline.network_activity_bytes_per_second.p90), ...compareToBaseline(sample.network_rx_bytes_per_second + sample.network_tx_bytes_per_second, baseline.network_activity_bytes_per_second, 1024 ** 2, 2) },
  ] : [];
  // One card per computer on the Overview page, coloured by the same health rules as the main score.
  const fleet = machines.map((machine) => {
    const openAlerts = unresolvedAlerts.filter((alert) => alert.machine_id === machine.machine_id).length;
    const assessed = machine.status === "online" && machine.sample_id !== null
      ? assessDeviceHealth(machine as unknown as MetricSample, machine.status, true, openAlerts).level
      : null;
    const health: "healthy" | "attention" | "critical" | "offline" = machine.status !== "online"
      ? "offline"
      : assessed === "critical" ? "critical" : assessed === "attention" || openAlerts > 0 ? "attention" : "healthy";
    return { machine, health, openAlerts };
  });
  const fleetCounts = {
    healthy: fleet.filter((item) => item.health === "healthy").length,
    attention: fleet.filter((item) => item.health === "attention" || item.health === "critical").length,
    offline: fleet.filter((item) => item.health === "offline").length,
  };
  const onboardingSteps = [
    { title: "Account ready", detail: "Your private SysWatch workspace is active.", done: true, target: "account" },
    { title: "Run a browser check", detail: "Create a quick browser and connection estimate.", done: healthChecks.length > 0, target: "health-history" },
    { title: "Connect a Windows computer", detail: "Download and run the monitor installer once.", done: machines.length > 0, target: "setup" },
    { title: "Receive the first Windows reading", detail: "After installation, telemetry arrives automatically—no terminal command is needed.", done: machines.some((machine) => machine.sample_id !== null), target: "overview" },
    { title: "Turn on email alerts", detail: "Verify your email, then let SysWatch email you when a computer needs attention.", done: user.email_verified && notificationPreferences.email_alerts_enabled, target: "account" },
  ];
  const onboardingCompletedCount = onboardingSteps.filter((step) => step.done).length;
  const onboardingComplete = onboardingCompletedCount === onboardingSteps.length;
  const normalizedUserSearch = userSearch.trim().toLocaleLowerCase();
  const filteredUsers = users.filter((account) =>
    !normalizedUserSearch
    || account.username.toLocaleLowerCase().includes(normalizedUserSearch)
    || account.display_name.toLocaleLowerCase().includes(normalizedUserSearch)
    || account.role.toLocaleLowerCase().includes(normalizedUserSearch),
  );

  async function acknowledge(alertId: number) {
    const response = await apiFetch(`${apiBaseUrl}/v1/alerts/${alertId}/acknowledge`, { method: "POST" });
    if (response.ok) await checkAlerts();
  }

  function showOnboarding() {
    setOnboardingExpanded(true);
    try { window.localStorage.removeItem(`syswatch-onboarding-${user.id}`); } catch { /* Browser storage is optional. */ }
    if (window.location.hash !== "#getting-started") window.location.hash = "getting-started";
    window.setTimeout(() => document.querySelector("#getting-started")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }

  function collapseOnboarding() {
    setOnboardingExpanded(false);
    try { window.localStorage.setItem(`syswatch-onboarding-${user.id}`, "collapsed"); } catch { /* Browser storage is optional. */ }
  }

  async function openAlertContext(alert: AlertItem) {
    if (selectedAlertContextId === alert.id) {
      setSelectedAlertContextId(null);
      setAlertContext(null);
      setAlertContextError("");
      return;
    }
    setSelectedAlertContextId(alert.id);
    setAlertContext(null);
    setAlertContextError("");
    setAlertContextLoading(true);
    setSelectedMachineId(alert.machine_id);
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/alerts/${alert.id}/context`);
      if (!response.ok) throw new Error(`Incident context request failed with HTTP ${response.status}.`);
      setAlertContext((await response.json()) as AlertContext);
    } catch (error) {
      setAlertContextError(error instanceof Error ? error.message : "Incident context is unavailable.");
    } finally {
      setAlertContextLoading(false);
    }
  }

  function editRule(ruleId: number, changes: Partial<AlertRule>) {
    editedRuleIds.current.add(ruleId);
    setAlertRules((items) => items.map((item) => item.id === ruleId ? { ...item, ...changes } : item));
    setRuleNotices(({ [ruleId]: _cleared, ...rest }) => rest);
  }

  async function saveRule(rule: AlertRule) {
    const details = getAlertMetricDetails(rule.metric);
    const showError = (text: string) => setRuleNotices((notices) => ({ ...notices, [rule.id]: { kind: "error", text } }));
    if (!Number.isFinite(rule.threshold) || rule.threshold < 0 || rule.threshold > details.maximum) {
      showError(`Enter a threshold from 0 to ${details.maximum.toLocaleString()}${details.unit === "%" ? "%" : ` ${details.unit}`}.`);
      return;
    }
    if (!Number.isInteger(rule.minimum_duration_seconds) || rule.minimum_duration_seconds < 0 || rule.minimum_duration_seconds > 3600) {
      showError("Enter a duration from 0 to 3,600 whole seconds.");
      return;
    }
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/alert-rules/${rule.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threshold: rule.threshold,
          minimum_duration_seconds: rule.minimum_duration_seconds,
          severity: rule.severity,
          enabled: rule.enabled,
        }),
      });
      if (!response.ok) {
        showError(apiErrorMessage(await response.json().catch(() => null), "The rule could not be saved."));
        return;
      }
      editedRuleIds.current.delete(rule.id);
      setRuleNotices((notices) => ({ ...notices, [rule.id]: { kind: "saved", text: "Saved" } }));
      await checkAlerts();
    } catch {
      showError("SysWatch could not reach the server. Check the connection and save again.");
    }
  }

  async function downloadPerformanceReport(format: "csv" | "pdf") {
    if (!selectedMachineId || reportDownload) return;
    setReportDownload(format);
    setReportNotice("");
    try {
      const query = new URLSearchParams({ machine_id: selectedMachineId, hours: String(reportHours) });
      const response = await apiFetch(`${apiBaseUrl}/v1/reports/performance.${format}?${query.toString()}`, { cache: "no-store" });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { detail?: string } | null;
        throw new Error(apiErrorMessage(body, `Report download failed with HTTP ${response.status}.`));
      }
      const blob = await response.blob();
      if (!blob.size) throw new Error("The server returned an empty report file.");
      if (format === "pdf" && !blob.type.toLowerCase().includes("pdf")) throw new Error("The server did not return a valid PDF response.");

      const disposition = response.headers.get("Content-Disposition") ?? "";
      const serverFilename = disposition.match(/filename="?([^";]+)"?/i)?.[1];
      const filename = serverFilename ?? `syswatch-performance-${reportHours}h.${format}`;
      const objectUrl = URL.createObjectURL(blob);
      const downloadLink = document.createElement("a");
      downloadLink.href = objectUrl;
      downloadLink.download = filename;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
      setReportNotice(`${format.toUpperCase()} report downloaded successfully.`);
    } catch (error) {
      setReportNotice(error instanceof Error ? error.message : "The report could not be downloaded.");
    } finally {
      setReportDownload(null);
    }
  }

  async function generateEnrollmentToken() {
    const response = await apiFetch(`${apiBaseUrl}/v1/agent/enrollment-tokens`, { method: "POST" });
    if (response.ok) {
      const data = (await response.json()) as { device_code: string; request_id: number; expires_at: string };
      setDeviceLink({ ...data, status: "pending" });
      setAdminNotice("Device code generated. It expires in 15 minutes and works once.");
    }
  }

  async function createHumanUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAdminNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/users`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newUser),
    });
    if (response.ok) {
      setNewUser({ username: "", display_name: "", password: "", role: "viewer" });
      setAdminNotice("User account created.");
      await checkAdminPortal();
    } else {
      const error = await response.json().catch(() => null);
      setAdminNotice(apiErrorMessage(error, "Could not create the user."));
    }
  }

  async function toggleUserActive(account: HumanUser) {
    const response = await apiFetch(`${apiBaseUrl}/v1/users/${account.id}/active`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !account.is_active }),
    });
    if (response.ok) {
      setAdminNotice(`${account.display_name} was ${account.is_active ? "suspended" : "reactivated"}.`);
      await checkAdminPortal();
    } else {
      const error = await response.json().catch(() => null);
      setAdminNotice(apiErrorMessage(error, "Could not update the account."));
    }
  }

  async function createVerifiedBackup() {
    setMaintenanceBusy("backup");
    setAdminNotice("");
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/admin/backups`, { method: "POST" });
      const body = await response.json().catch(() => null) as BackupSummary | { detail?: string } | null;
      if (!response.ok) throw new Error(apiErrorMessage(body, "Verified backup could not be created."));
      const backup = body as BackupSummary;
      setAdminNotice(`Verified backup ${backup.filename} was created successfully.`);
      await checkAdminPortal();
    } catch (error) {
      setAdminNotice(error instanceof Error ? error.message : "Verified backup could not be created.");
    } finally {
      setMaintenanceBusy(null);
    }
  }

  async function runRetentionCleanup() {
    const confirmation = window.prompt("Delete telemetry and limited reliability events older than the seven-day policy? Type PRUNE to continue.");
    if (confirmation !== "PRUNE") {
      if (confirmation !== null) setAdminNotice("Retention cleanup was cancelled. Type PRUNE exactly to confirm.");
      return;
    }
    setMaintenanceBusy("retention");
    setAdminNotice("");
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/admin/retention/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "PRUNE" }),
      });
      const body = await response.json().catch(() => null) as { metric_samples_deleted?: number; reliability_events_deleted?: number; detail?: string } | null;
      if (!response.ok) throw new Error(apiErrorMessage(body, "Retention cleanup could not run."));
      setAdminNotice(`Retention complete: ${body?.metric_samples_deleted ?? 0} telemetry samples and ${body?.reliability_events_deleted ?? 0} reliability events deleted.`);
      await Promise.all([checkAdminPortal(), checkMachines(), checkAlerts()]);
    } catch (error) {
      setAdminNotice(error instanceof Error ? error.message : "Retention cleanup could not run.");
    } finally {
      setMaintenanceBusy(null);
    }
  }

  async function revokeMachine(machine: MachineSummary) {
    if (!window.confirm(`Revoke the agent key for ${machine.display_name ?? machine.hostname}? The agent will stop reporting.`)) return;
    const response = await apiFetch(`${apiBaseUrl}/v1/machines/${machine.machine_id}/agent-key`, { method: "DELETE" });
    setMachineNotice(response.ok ? `Agent key revoked for ${machine.display_name ?? machine.hostname}.` : "Could not revoke this monitor key.");
    if (response.ok) await checkMachines();
  }

  function beginMachineRename(machine: MachineSummary) {
    setEditingMachineId(machine.machine_id);
    setMachineNameDraft(machine.display_name ?? machine.hostname);
    setMachineNotice("");
  }

  async function saveMachineName(machine: MachineSummary) {
    const displayName = machineNameDraft.trim();
    if (!displayName) {
      setMachineNotice("Enter a name for this computer.");
      return;
    }
    setMachineSaving(true);
    const response = await apiFetch(`${apiBaseUrl}/v1/machines/${machine.machine_id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ display_name: displayName }),
    });
    if (response.ok) {
      setEditingMachineId(null);
      setMachineNotice(`${machine.hostname} is now shown as ${displayName}.`);
      await checkMachines();
    } else {
      const body = await response.json().catch(() => null) as { detail?: string } | null;
      setMachineNotice(apiErrorMessage(body, "Could not rename this computer."));
    }
    setMachineSaving(false);
  }

  async function removeMachine(machine: MachineSummary) {
    const name = machine.display_name ?? machine.hostname;
    if (!window.confirm(`Permanently remove ${name}? Its telemetry, alerts, and report history will be deleted from SysWatch. This cannot be undone.`)) return;
    setMachineNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/machines/${machine.machine_id}`, { method: "DELETE" });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { detail?: string } | null;
      setMachineNotice(apiErrorMessage(body, "Could not remove this computer."));
      return;
    }
    if (alertMachineFilter === machine.machine_id) setAlertMachineFilter("all");
    setEditingMachineId(null);
    setMachineNotice(`${name} and its stored monitoring data were removed.`);
    await Promise.all([checkMachines(), checkAlerts()]);
  }

  async function clearMachineHistory(machine: MachineSummary) {
    const name = machine.display_name ?? machine.hostname;
    const confirmation = window.prompt(`Clear all stored telemetry, reliability events, and alerts for ${name}? The computer stays connected. Type CLEAR to continue.`);
    if (confirmation !== "CLEAR") {
      if (confirmation !== null) setMachineNotice("History was not cleared. Type CLEAR exactly to confirm.");
      return;
    }
    setMachineNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/machines/${machine.machine_id}/telemetry`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmation: "CLEAR" }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { detail?: string } | null;
      setMachineNotice(apiErrorMessage(body, "Could not clear stored monitoring data."));
      return;
    }
    const result = await response.json() as { metric_samples_deleted: number; reliability_events_deleted: number; alerts_deleted: number };
    if (selectedMachineId === machine.machine_id) {
      setHistory([]);
      setMonitoringCoverage(null);
      setDailySummary(null);
      setReliabilityEvents([]);
      setBaseline(null);
    }
    setMachineNotice(`Cleared ${result.metric_samples_deleted} samples, ${result.reliability_events_deleted} reliability events, and ${result.alerts_deleted} alerts for ${name}. The monitor remains connected.`);
    await Promise.all([checkMachines(), checkAlerts()]);
    if (selectedMachineId === machine.machine_id) {
      const summaryResponse = await apiFetch(`${apiBaseUrl}/v1/machines/${machine.machine_id}/daily-summary`);
      if (summaryResponse.ok) setDailySummary((await summaryResponse.json()) as DailySummary);
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/me`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ display_name: profileName }),
    });
    if (response.ok) {
      const updated = (await response.json()) as HumanUser;
      onUserUpdated(updated);
      setAccountNotice("Profile updated.");
    } else {
      const body = await response.json().catch(() => null);
      setAccountNotice(apiErrorMessage(body, "Could not update the profile."));
    }
  }

  async function submitPasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/auth/change-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
    if (response.ok) {
      setCurrentPassword("");
      setNewPassword("");
      await onLogout();
      return;
    }
    const body = await response.json().catch(() => null);
    setAccountNotice(apiErrorMessage(body, "Could not change the password."));
  }

  async function saveRecoveryEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailSubmitting(true);
    setAccountNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/me/email`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: recoveryEmail }),
    });
    if (response.ok) {
      const updated = await response.json() as HumanUser;
      onUserUpdated(updated);
      setRecoveryEmail(updated.email ?? "");
      setAccountNotice("Recovery email saved. Check your inbox for verification instructions; local mode writes them to the development outbox instead.");
    } else {
      const body = await response.json().catch(() => null) as { detail?: string } | null;
      setAccountNotice(apiErrorMessage(body, "Could not save the recovery email."));
    }
    setEmailSubmitting(false);
  }

  async function resendEmailVerification() {
    setEmailSubmitting(true);
    setAccountNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/auth/request-email-verification`, { method: "POST" });
    const body = await response.json().catch(() => null) as { detail?: string; message?: string } | null;
    setAccountNotice(response.ok ? body?.message ?? "Verification instructions created." : apiErrorMessage(body, "Could not create verification instructions."));
    setEmailSubmitting(false);
  }

  async function sendWeeklySummaryNow() {
    setNotificationSaving(true);
    setAccountNotice("");
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/me/weekly-summary/send`, { method: "POST" });
      const body = await response.json().catch(() => null) as { message?: string } | null;
      setAccountNotice(response.ok ? body?.message ?? "Weekly summary sent." : apiErrorMessage(body, "Could not send the weekly summary."));
    } catch {
      setAccountNotice("Could not reach SysWatch. Try again in a moment.");
    } finally {
      setNotificationSaving(false);
    }
  }

  async function saveNotificationPreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotificationSaving(true);
    setAccountNotice("");
    if (notificationPreferences.browser_notifications_enabled) {
      if (!("Notification" in window)) {
        setAccountNotice("This browser does not support desktop notifications. Alerts remain visible in the dashboard.");
        setNotificationSaving(false);
        return;
      }
      const permission = Notification.permission === "default"
        ? await Notification.requestPermission()
        : Notification.permission;
      if (permission !== "granted") {
        setAccountNotice("Browser notification permission was not granted. Alerts remain visible in the dashboard.");
        setNotificationSaving(false);
        return;
      }
    }
    const response = await apiFetch(`${apiBaseUrl}/v1/me/notification-preferences`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        browser_notifications_enabled: notificationPreferences.browser_notifications_enabled,
        notify_critical: notificationPreferences.notify_critical,
        notify_warning: notificationPreferences.notify_warning,
        email_alerts_enabled: notificationPreferences.email_alerts_enabled,
        weekly_summary_enabled: notificationPreferences.weekly_summary_enabled,
      }),
    });
    if (response.ok) {
      setNotificationPreferences((await response.json()) as NotificationPreferences);
      setAccountNotice((notificationPreferences.email_alerts_enabled || notificationPreferences.weekly_summary_enabled) && !user.email_verified
        ? "Saved. Verify your email address above to start receiving alert emails."
        : notificationPreferences.email_alerts_enabled
          ? `Saved. New alerts will be emailed to ${user.email}.`
          : notificationPreferences.weekly_summary_enabled
            ? `Saved. The weekly summary will be emailed to ${user.email}.`
          : notificationPreferences.browser_notifications_enabled
            ? "Browser alert preferences saved. Keep SysWatch open to receive notifications."
            : "Notification preferences saved. Alerts remain available in the dashboard.");
    } else {
      setAccountNotice("Could not save notification preferences.");
    }
    setNotificationSaving(false);
  }

  async function submitAccountDeletion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deleteConfirmation !== "DELETE") {
      setAccountNotice("Type DELETE exactly to confirm permanent account deletion.");
      return;
    }
    if (!window.confirm("Permanently delete your SysWatch account, devices, telemetry, alerts, and saved checks? This cannot be undone.")) return;
    setDeleteSubmitting(true);
    setAccountNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/me`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ current_password: deletePassword, confirmation: deleteConfirmation }),
    });
    if (response.ok) {
      await onLogout();
      return;
    }
    const body = await response.json().catch(() => null) as { detail?: string } | null;
    setAccountNotice(apiErrorMessage(body, "Could not delete the account."));
    setDeleteSubmitting(false);
  }

  const showPage =(...pages: DashboardPage[]) => pages.includes(activePage);

  const navLink = (section: DashboardPage, icon: IconName, label: string) => (
    <a
      href={`#${section}`}
      className={activePage === section ? "active" : undefined}
      aria-current={activePage === section ? "page" : undefined}
    >
      <Icon name={icon} /><span>{label}</span>
    </a>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview" aria-label="SysWatch overview">
          <span className="brand-mark">
            <svg aria-hidden="true" viewBox="0 0 32 32">
              <path d="M4 17h5l3-8 5 15 4-11 3 4h4" />
            </svg>
          </span>
          <span>SysWatch</span>
        </a>

        <nav className="side-nav" aria-label="Dashboard sections">
          {navLink("overview", "overview", "Overview")}
          {initialDataLoaded && <button type="button" onClick={showOnboarding}><Icon name="start" /><span>Getting started</span><small>{onboardingComplete ? "✓" : `${onboardingCompletedCount}/${onboardingSteps.length}`}</small></button>}
          <p className="side-nav-group">Monitor</p>
          {navLink("performance", "performance", "Performance")}
          {navLink("alerts", "alerts", "Alerts")}
          {navLink("reliability", "reliability", "Reliability")}
          {navLink("baseline", "baseline", "Baseline")}
          <p className="side-nav-group">Diagnose</p>
          {navLink("troubleshoot", "troubleshoot", "Troubleshoot")}
          {navLink("health-history", "health", "Health checks")}
          {navLink("reports", "reports", "Reports")}
          <p className="side-nav-group">Manage</p>
          {navLink("setup", "device", "Agent setup")}
          {navLink("privacy-center", "privacy", "Privacy & data")}
          {navLink("account", "account", "Account")}
          {isAdmin && navLink("platform-admin", "admin", "Platform admin")}
        </nav>

        {canInstallApp && <button className="install-app-button" type="button" onClick={() => void installApp()}>
          <Icon name="install" />
          <span><strong>Install SysWatch app</strong><small>Open it from the Start menu or taskbar</small></span>
        </button>}

        <div className="sidebar-status">
          <span className={`live-dot ${servicesConnected ? "online" : ""}`} />
          <div>
            <strong>{user.display_name}</strong>
            <span>{user.role === "admin" ? "Platform Administrator" : "Device owner"}</span>
          </div>
        </div>
      </aside>

      <main className="dashboard">
        <header className="topbar">
          <div className="topbar-inner">
            {machines.length > 0 ? <label className="computer-switcher">
              <span className="topbar-label">Computer</span>
              <select value={selectedMachineId ?? ""} onChange={(event) => setSelectedMachineId(event.target.value)} aria-label="Selected computer">
                {machines.map((machine) => <option key={machine.machine_id} value={machine.machine_id}>
                  {machine.display_name ?? machine.hostname}{machine.status === "offline" ? " (offline)" : ""}
                </option>)}
              </select>
            </label> : <div>
              <span className="topbar-label">Monitoring workspace</span>
              <strong>Local environment</strong>
            </div>}
            <div className="topbar-actions">
              <ThemeSwitch />
              <span className={`role-badge ${user.role}`}>{user.role === "admin" ? "Platform admin" : "User"}</span>
              <button className="refresh-button" type="button" onClick={() => void refreshAll()} disabled={serviceState.kind === "loading"}>
                <Icon name="refresh" />
                <span>{serviceState.kind === "loading" ? "Refreshing" : "Refresh data"}</span>
              </button>
              <button className="logout-button" type="button" onClick={() => void onLogout()}>Sign out</button>
            </div>
          </div>
        </header>

        <div className="dashboard-content">
          {serverUnreachable && <p className="connection-notice" role="status">
            Can't reach the SysWatch server. Showing the last data received; retrying automatically.
          </p>}
          {activePage !== "overview" && <section className="dashboard-heading page-heading">
            <div>
              <h1>{dashboardPages[activePage].title}</h1>
              <p>{dashboardPages[activePage].description}</p>
            </div>
          </section>}

          {showPage("overview") && <>
          <section className="dashboard-heading" id="overview">
            <div>
              <h1>System overview</h1>
              <p>{machines.length === 0 ? "Connect a Windows computer to start monitoring." : machines.length === 1 ? `Watching ${machines[0].display_name ?? machines[0].hostname}. Readings arrive every 30 seconds.` : `Watching ${machines.length} computers. ${onlineMachines} online right now.`}</p>
            </div>
            {machines.length > 1 ? <span className={`health-pill ${fleetCounts.attention || fleetCounts.offline ? "attention" : "healthy"}`}>
              <span />{fleetCounts.healthy} of {machines.length} healthy
            </span> : <span className={`health-pill ${deviceHealth.level}`}>
              <span />{deviceHealth.label}
            </span>}
          </section>
          </>}

          {showPage("overview") && machines.length > 0 && <section className={`panel attention-panel ${attentionAlerts.length ? "has-items" : "clear"}`} aria-labelledby="attention-title">
            <div className="panel-heading">
              <div><h2 id="attention-title">{attentionAlerts.length ? "Needs your attention" : "Nothing needs your attention"}</h2></div>
              {attentionAlerts.length > 0 && <a className="table-action-button" href="#alerts">All alerts</a>}
            </div>
            {attentionAlerts.length ? <ul className="attention-list">
              {attentionAlerts.slice(0, 4).map((alert) => <li className={alert.severity} key={alert.id}>
                <span className="attention-dot" aria-hidden="true" />
                <div>
                  <strong>{alert.rule_name}</strong>
                  <small>{machineName(alert.machine_id)} · {alert.status === "acknowledged" ? "acknowledged" : alert.severity} · opened {formatRelativeTime(alert.opened_at)}</small>
                  <p>{explainAlert(alert.metric).action}</p>
                </div>
                <button type="button" className="table-action-button" onClick={() => { setSelectedMachineId(alert.machine_id); setAlertStatusFilter("all"); setAlertMachineFilter(alert.machine_id); window.location.hash = "alerts"; }}>View</button>
              </li>)}
              {attentionAlerts.length > 4 && <li className="attention-more"><a href="#alerts">{attentionAlerts.length - 4} more open alert{attentionAlerts.length - 4 === 1 ? "" : "s"}</a></li>}
            </ul> : <p className="attention-clear">No open alerts on any computer. SysWatch keeps checking and will list problems here, and email you if email alerts are on.</p>}
          </section>}

          {showPage("overview") && machines.length > 1 && <section className="panel fleet-panel" aria-labelledby="fleet-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">At a glance</span><h2 id="fleet-title">All computers</h2></div>
              <span className="fleet-heading-meta"><span className="panel-meta">{fleetCounts.healthy} healthy · {fleetCounts.attention} {fleetCounts.attention === 1 ? "needs" : "need"} attention · {fleetCounts.offline} offline</span><a className="table-action-button" href="#machines">Manage computers</a></span>
            </div>
            <div className="fleet-grid">
              {fleet.map(({ machine, health, openAlerts }) => (
                <button
                  type="button"
                  key={machine.machine_id}
                  className={`fleet-card ${health}${machine.machine_id === selectedMachineId ? " selected" : ""}`}
                  aria-pressed={machine.machine_id === selectedMachineId}
                  onClick={() => setSelectedMachineId(machine.machine_id)}
                >
                  <span className="fleet-card-top">
                    <strong>{machine.display_name ?? machine.hostname}</strong>
                    <span className="fleet-state">{health === "offline" ? `Offline ${formatRelativeTime(machine.last_seen_at)}` : health === "healthy" ? "Healthy" : health === "critical" ? "Action needed" : "Needs attention"}</span>
                  </span>
                  {(["cpu_percent", "ram_percent", "disk_percent"] as const).map((key) => {
                    const value = machine[key];
                    return <span className="fleet-meter" key={key}>
                      <small>{key === "cpu_percent" ? "CPU" : key === "ram_percent" ? "Memory" : "Disk"}</small>
                      <span><i style={{ width: `${Math.min(100, value ?? 0)}%` }} /></span>
                      <b>{value === null ? "--" : `${value.toFixed(0)}%`}</b>
                    </span>;
                  })}
                  {openAlerts > 0 && <span className="fleet-alerts">{openAlerts} open alert{openAlerts === 1 ? "" : "s"}</span>}
                </button>
              ))}
            </div>
          </section>}

          {showPage("overview") && <>
          {initialDataLoaded && <section className={`panel onboarding-panel ${onboardingExpanded ? "expanded" : "collapsed"}${onboardingComplete ? " complete" : ""}`} id="getting-started" aria-labelledby="onboarding-title">
            {onboardingExpanded ? <>
              <div className="onboarding-heading">
                <div><span className="panel-kicker">{onboardingComplete ? "Setup complete" : "First-time setup"}</span><h2 id="onboarding-title">{onboardingComplete ? "You're all set" : "Get useful results in a few steps"}</h2><p>{onboardingComplete ? "Every setup step is done. SysWatch is monitoring your computers and will email you when one needs attention." : "SysWatch fills this checklist automatically as your account receives real data."}</p></div>
                <button type="button" onClick={collapseOnboarding}>{onboardingComplete ? "Hide checklist" : "Hide for now"}</button>
              </div>
              <div className="onboarding-progress" aria-label={`${onboardingCompletedCount} of ${onboardingSteps.length} setup steps complete`}><span style={{ width: `${onboardingCompletedCount / onboardingSteps.length * 100}%` }} /></div>
              <div className="onboarding-steps">
                {onboardingSteps.map((step, index) => <a className={step.done ? "complete" : "pending"} href={`#${step.target}`} key={step.title}>
                  <span>{step.done ? "✓" : index + 1}</span>
                  <div><strong>{step.title}</strong><small>{step.detail}</small></div>
                  <b>{step.done ? "Done" : "Continue"}</b>
                </a>)}
              </div>
              <p className="onboarding-note">Quick Health Check needs no installation. Full Windows monitoring needs the installer only once; afterward it starts and reports automatically when the User signs in to Windows.</p>
            </> : <button className="onboarding-resume" type="button" onClick={showOnboarding}><span><strong>{onboardingComplete ? "Setup complete" : "Continue setting up SysWatch"}</strong><small>{onboardingCompletedCount} of {onboardingSteps.length} steps complete</small></span><b>Show checklist</b></button>}
          </section>}
          </>}

          {showPage("overview") && <>
          <section className={`panel device-health-panel ${deviceHealth.level}`} aria-labelledby="device-health-title">
            <div className="device-health-overview">
              <div className="device-health-score" aria-label={deviceHealth.score === null ? "Computer health score unavailable" : `Computer health score ${deviceHealth.score} out of 100`}>
                <span>{deviceHealth.score === null ? "--" : deviceHealth.score}</span>
                <small>{deviceHealth.score === null ? "No score" : "out of 100"}</small>
              </div>
              <div>
                <span className="panel-kicker">{selectedMachine ? selectedMachine.display_name ?? selectedMachine.hostname : "This computer"}</span>
                <h2 id="device-health-title">{deviceHealth.label}</h2>
                <p>{deviceHealth.summary}</p>
                <small>{sample ? `Last reading ${formatRelativeTime(sample.captured_at)} (${formatCapturedAt(sample.captured_at)})` : "Install and connect the Windows monitor to begin."}</small>
              </div>
            </div>
            {healthMeters.length > 0 && <div className="health-meters">
              {healthMeters.map((meter) => <div className={`health-meter ${meter.level}`} key={meter.name}>
                <div><span>{meter.name}</span><strong>{meter.percent.toFixed(0)}%</strong></div>
                <span className="health-meter-track"><i style={{ width: `${Math.min(100, meter.percent)}%` }} /></span>
                <small>{meter.level === "healthy" ? "Normal" : meter.level === "attention" ? "Review" : "Act now"} · {meter.detail}</small>
              </div>)}
            </div>}
            {problemInsights.length > 0 && <div className="device-health-insights">
              {problemInsights.map((insight) => <article className={insight.level} key={insight.metric}>
                <div><span>{insight.metric}</span><i>{insight.level === "healthy" ? "Normal" : insight.level === "attention" ? "Review" : "Act now"}</i></div>
                <h3>{insight.title}</h3>
                <p>{insight.explanation}</p>
                <small><strong>What to do:</strong> {insight.recommendation}</small>
              </article>)}
            </div>}
            <p className="health-score-note">This score explains the latest installed-monitor reading. It is separate from the browser-only Quick Health Check on the <a href="#health-history">Health checks</a> page and is not a hardware diagnostic.</p>
          </section>
          </>}

          {showPage("overview") && <>
          <section className={`panel daily-summary-panel ${dailySummary?.status ?? "no_data"}`} aria-labelledby="daily-summary-title">
            <div className="daily-summary-heading">
              <div>
                <span className="panel-kicker">Last 24 hours</span>
                <h2 id="daily-summary-title">System recap</h2>
              </div>
              {dailySummary && <span className="daily-summary-coverage">{dailySummary.coverage_percent.toFixed(1)}% coverage</span>}
            </div>
            {dailySummaryLoading && !dailySummary ? <div className="empty-panel"><strong>Building your 24-hour recap</strong><span>Reviewing this computer's private saved measurements.</span></div> : dailySummary ? <>
              <div className="daily-summary-message">
                <span aria-hidden="true" />
                <div><h3>{dailySummary.headline}</h3><p>{dailySummary.summary}</p></div>
              </div>
              <div className="daily-summary-metrics">
                <article><span>CPU average / peak</span><strong>{dailySummary.average_cpu_percent === null ? "--" : `${dailySummary.average_cpu_percent.toFixed(1)}%`} <small>/ {dailySummary.peak_cpu_percent === null ? "--" : `${dailySummary.peak_cpu_percent.toFixed(1)}%`}</small></strong></article>
                <article><span>Memory average / peak</span><strong>{dailySummary.average_ram_percent === null ? "--" : `${dailySummary.average_ram_percent.toFixed(1)}%`} <small>/ {dailySummary.peak_ram_percent === null ? "--" : `${dailySummary.peak_ram_percent.toFixed(1)}%`}</small></strong></article>
                <article><span>Storage peak</span><strong>{dailySummary.peak_disk_percent === null ? "--" : `${dailySummary.peak_disk_percent.toFixed(1)}%`}</strong></article>
                <article><span>Activity</span><strong>{dailySummary.active_alerts} <small>active · {dailySummary.reliability_events} events</small></strong></article>
              </div>
              <p className="daily-summary-action"><strong>Suggested next step:</strong> {dailySummary.recommendation}</p>
              <p className="health-score-note">This recap summarizes {dailySummary.sample_count.toLocaleString()} saved readings. Peaks are context—not proof of a sustained fault or a hardware diagnosis.</p>
            </> : <div className="empty-panel"><strong>Recap unavailable</strong><span>Refresh after the monitoring service is reachable.</span></div>}
          </section>
          </>}

          {showPage("baseline") && <>
          <section className="panel baseline-panel" id="baseline" aria-labelledby="baseline-title">
            <div className="panel-heading history-heading">
              <div><span className="panel-kicker">Personal performance baseline</span><h2 id="baseline-title">Current vs. usual for this computer</h2></div>
              <div className="range-switch" aria-label="Baseline learning range">
                <button type="button" className={baselineRange === 24 ? "active" : ""} onClick={() => setBaselineRange(24)}>24 hours</button>
                <button type="button" className={baselineRange === 168 ? "active" : ""} onClick={() => setBaselineRange(168)}>7 days</button>
              </div>
            </div>
            {baselineLoading ? <div className="empty-panel"><strong>Building the comparison</strong><span>Reading this computer's owner-scoped metric history.</span></div> : baselineComparisons.length ? <>
              <div className="baseline-summary"><div><strong>{baseline?.sample_count.toLocaleString()}</strong><span>samples learned</span></div><p>“Typical” is the middle historical reading. “Usual high” is the 90th-percentile reading—not a safety limit.</p></div>
              <div className="baseline-grid">
                {baselineComparisons.map((comparison) => <article className={comparison.tone} key={comparison.name}>
                  <div><span>{comparison.name}</span><i>{comparison.label}</i></div>
                  <strong>{comparison.current}</strong>
                  <p>{comparison.detail}</p>
                  <BaselineRangeBar {...comparison.values} />
                  <dl><div><dt>Typical</dt><dd>{comparison.typical}</dd></div><div><dt>Usual high</dt><dd>{comparison.high}</dd></div></dl>
                </article>)}
              </div>
            </> : <div className="baseline-learning">
              <div className="baseline-progress" style={{ "--baseline-progress": `${Math.min(100, ((baseline?.sample_count ?? 0) / 20) * 100)}%` } as CSSProperties}><span /></div>
              <div><strong>Learning this computer's normal behavior</strong><p>{baseline?.sample_count ?? 0} of 20 minimum samples collected for this range. Keep the Windows monitor running; no extra command is needed.</p></div>
            </div>}
            <p className="health-score-note">A personal baseline adds context but does not replace fixed safety thresholds. A value can be usual for this computer and still deserve attention if it is consistently too high.</p>
          </section>
          </>}

          {showPage("troubleshoot") && <>
          <section className="panel troubleshooting-panel" id="troubleshoot" aria-labelledby="troubleshooting-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Guided troubleshooting</span><h2 id="troubleshooting-title">What problem are you noticing?</h2></div>
              {troubleshootingIssue && <button className="table-action-button" type="button" onClick={() => setTroubleshootingIssue(null)}>Clear guide</button>}
            </div>
            <p className="troubleshooting-intro">Choose the closest concern. SysWatch will explain the latest measurements and suggest safe checks in order—it will not close apps, delete files, or change Windows automatically.</p>
            <div className="troubleshooting-choices" role="group" aria-label="Choose a troubleshooting concern">
              {([
                ["slow", "Computer feels slow", "CPU, memory, and storage pressure"],
                ["memory", "Memory usage is high", "Available RAM and top applications"],
                ["storage", "Storage is getting full", "Drive capacity and safe cleanup"],
                ["internet", "Internet feels slow", "Latency and current network activity"],
                ["crashes", "Crashes or restarts", "Recent Windows reliability events"],
              ] as [TroubleshootingIssue, string, string][]).map(([value, label, description]) => <button className={troubleshootingIssue === value ? "selected" : ""} type="button" aria-pressed={troubleshootingIssue === value} onClick={() => setTroubleshootingIssue(value)} key={value}><span>{label}</span><small>{description}</small></button>)}
            </div>
            {troubleshootingGuide ? <div className="troubleshooting-result" aria-live="polite">
              <div className="troubleshooting-result-heading"><div><span>Based on the latest available data</span><h3>{troubleshootingGuide.title}</h3><p>{troubleshootingGuide.summary}</p></div><b>{troubleshootingGuide.steps.filter((step) => step.state === "review").length} item{troubleshootingGuide.steps.filter((step) => step.state === "review").length === 1 ? "" : "s"} to review</b></div>
              <div className="troubleshooting-steps">
                {troubleshootingGuide.steps.map((step, index) => <article className={step.state} key={`${step.title}-${index}`}>
                  <span>{index + 1}</span>
                  <div><div><h4>{step.title}</h4><i>{step.state === "normal" ? "Looks normal" : step.state === "review" ? "Review this" : "Next step"}</i></div><p>{step.evidence}</p><small><strong>Action:</strong> {step.action}</small></div>
                </article>)}
              </div>
              <p className="troubleshooting-safety">Use these steps as guidance, not a diagnosis. If crashes repeat, data is at risk, or you are unsure about a Windows process or service, stop and ask a qualified technician.</p>
            </div> : <div className="troubleshooting-empty"><span>1</span><strong>Choose one concern above</strong><small>Your guide will use the selected computer's current telemetry, saved browser estimate, and opted-in diagnostics.</small></div>}
          </section>
          </>}

          {showPage("health-history") && <>
          <section className="panel health-history-panel" id="health-history" aria-labelledby="health-history-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Browser-only estimates</span><h2 id="health-history-title">Quick Health Check history</h2></div>
              {!dashboardCheckOpen && <button className="table-action-button" type="button" onClick={() => void runDashboardQuickCheck()}>Run a new check</button>}
            </div>
            {dashboardCheckOpen && <div className={`dashboard-quick-check ${dashboardCheckState}`} aria-live="polite">
              <div className="dashboard-check-status">
                <span className="dashboard-check-progress" style={{ "--check-progress": `${dashboardCheckProgress * 3.6}deg` } as CSSProperties}><strong>{dashboardCheckState === "complete" && dashboardCheckResult ? dashboardCheckResult.score : `${dashboardCheckProgress}%`}</strong></span>
                <div><span>{dashboardCheckState === "complete" ? "Latest score" : "Browser health check"}</span><h3>{dashboardCheckPhase}</h3><p>{dashboardCheckState === "complete" && dashboardCheckResult ? `${dashboardCheckResult.latencyMs.toFixed(0)} ms latency · ${dashboardCheckResult.responsivenessScore}/100 responsiveness · ${dashboardCheckResult.computeScore}/100 compute · ${healthScoreChange === null ? "first saved result" : healthScoreChange === 0 ? "no change from previous check" : `${healthScoreChange > 0 ? "+" : ""}${healthScoreChange} points from previous check`}` : dashboardCheckError || "Keep this page open for a few seconds while SysWatch measures this browser session."}</p></div>
              </div>
              <div className="dashboard-check-actions">
                {dashboardCheckState !== "running" && <button type="button" onClick={() => void runDashboardQuickCheck()}>{dashboardCheckState === "complete" ? "Check again" : "Try again"}</button>}
                <button type="button" className="quiet" onClick={() => setDashboardCheckOpen(false)}>Close</button>
              </div>
            </div>}
            {latestHealthCheck ? <HealthCheckHistory checks={healthChecks} hideLatest={dashboardCheckOpen && dashboardCheckState === "complete"} />
 : <div className="empty-panel"><strong>No saved health checks yet</strong><span>Run it here in the dashboard. Your result saves automatically.</span><button className="table-action-button" type="button" onClick={() => void runDashboardQuickCheck()}>Start a health check</button></div>}
          </section>
          </>}

          {showPage("performance") && <>
          <section className="dashboard-grid" id="performance">
            <article className="panel performance-panel">
              <div className="panel-heading">
                <div><span className="panel-kicker">Live utilization</span><h2>Current readings</h2></div>
                <span className="panel-meta">Auto-refreshes every 5 seconds</span>
              </div>

              {sample ? (
                <div className="performance-list">
                  <div className="performance-row">
                    <div className="performance-value"><span>CPU</span><strong>{sample.cpu_percent.toFixed(1)}%</strong></div>
                    <div className="progress-track" aria-label={`CPU utilization ${sample.cpu_percent.toFixed(1)} percent`}>
                      <span style={{ width: `${sample.cpu_percent}%` }} />
                    </div>
                    <small>Processor utilization at the latest collection point</small>
                  </div>
                  <div className="performance-row">
                    <div className="performance-value"><span>Memory</span><strong>{sample.ram_percent.toFixed(1)}%</strong></div>
                    <div className="progress-track" aria-label={`Memory utilization ${sample.ram_percent.toFixed(1)} percent`}>
                      <span style={{ width: `${sample.ram_percent}%` }} />
                    </div>
                    <small>{formatBytes(Math.max(0, sample.ram_total_bytes - sample.ram_used_bytes))} available · {formatBytes(sample.ram_used_bytes)} used</small>
                  </div>
                  <div className="performance-row">
                    <div className="performance-value"><span>Storage occupied</span><strong>{sample.disk_percent.toFixed(1)}%</strong></div>
                    <div className="progress-track" aria-label={`System drive space occupied ${sample.disk_percent.toFixed(1)} percent`}>
                      <span style={{ width: `${sample.disk_percent}%` }} />
                    </div>
                    <small>{formatBytes(sample.disk_used_bytes)} used of {formatBytes(sample.disk_total_bytes)} capacity</small>
                  </div>
                  <div className="performance-row activity-row">
                    <div className="performance-value"><span>Disk activity</span><strong>{formatRate(sample.disk_read_bytes_per_second + sample.disk_write_bytes_per_second)}</strong></div>
                    <div className="activity-values"><span><i>Read</i><b>{formatRate(sample.disk_read_bytes_per_second)}</b></span><span><i>Write</i><b>{formatRate(sample.disk_write_bytes_per_second)}</b></span></div>
                    <small>Data being read from and written to all drives during the latest interval</small>
                  </div>
                  <div className="performance-row activity-row">
                    <div className="performance-value"><span>Network activity</span><strong>{formatRate(sample.network_rx_bytes_per_second + sample.network_tx_bytes_per_second)}</strong></div>
                    <div className="activity-values"><span><i>Download</i><b>{formatRate(sample.network_rx_bytes_per_second)}</b></span><span><i>Upload</i><b>{formatRate(sample.network_tx_bytes_per_second)}</b></span></div>
                    <small>Current transfer rate across this computer's network adapters</small>
                  </div>
                </div>
              ) : (
                <div className="empty-panel">
                  <strong>Waiting for the first sample</strong>
                  <span>Enroll an agent, then run syswatch-agent --once to populate this dashboard.</span>
                </div>
              )}
            </article>

            <article className="panel host-panel">
              <div className="panel-heading"><div><span className="panel-kicker">Monitored device</span><h2>Host details</h2></div></div>
              <dl className="detail-list">
                <div><dt>Hostname</dt><dd>{sample?.hostname ?? "--"}</dd></div>
                <div><dt>Sample ID</dt><dd>{sample ? `#${sample.id}` : "--"}</dd></div>
                <div><dt>Total memory</dt><dd>{sample ? formatBytes(sample.ram_total_bytes) : "--"}</dd></div>
                <div><dt>Received</dt><dd>{sample ? formatRelativeTime(sample.received_at) : "--"}</dd></div>
                <div><dt>Operating system</dt><dd>{sample ? `${sample.os_name} ${sample.os_version}` : "--"}</dd></div>
                <div><dt>Uptime</dt><dd>{sample ? formatUptime(sample.uptime_seconds) : "--"}</dd></div>
                <div><dt>Download now</dt><dd>{sample ? formatRate(sample.network_rx_bytes_per_second) : "--"}</dd></div>
                <div><dt>Upload now</dt><dd>{sample ? formatRate(sample.network_tx_bytes_per_second) : "--"}</dd></div>
                <div><dt>Monitor version</dt><dd className="agent-version-value">{sample?.agent_version ?? "--"}{selectedMachine && <span className={`agent-compatibility ${selectedMachine.agent_compatibility}`}>{agentCompatibilityLabel(selectedMachine.agent_compatibility)}</span>}</dd></div>
              </dl>
            </article>
          </section>
          </>}

          {showPage("performance") && <>
          <section className="panel history-panel" aria-labelledby="history-title">
            <div className="panel-heading history-heading">
              <div><span className="panel-kicker">Stored telemetry</span><h2 id="history-title">CPU and memory history</h2></div>
              <div className="range-switch" aria-label="History time range">
                <button type="button" className={historyRange === 1 ? "active" : ""} onClick={() => setHistoryRange(1)}>1 hour</button>
                <button type="button" className={historyRange === 24 ? "active" : ""} onClick={() => setHistoryRange(24)}>24 hours</button>
              </div>
            </div>
            <div className="chart-legend" aria-label="Chart legend"><span className="cpu"><i />CPU</span><span className="ram"><i />Memory</span><span className="alert-mark"><i />Alert</span><span className="event-mark"><i />Reliability event</span><small>{history.length} stored sample{history.length === 1 ? "" : "s"}</small></div>
            {monitoringCoverage && <div className={`coverage-summary ${monitoringCoverage.status}`}>
              <article><small>Data coverage</small><strong>{monitoringCoverage.coverage_percent.toFixed(1)}%</strong><span>{monitoringCoverage.status === "complete" ? "Continuous enough for reliable trends" : monitoringCoverage.status === "partial" ? "Some readings are missing" : monitoringCoverage.status === "sparse" ? "Large parts of this range are missing" : "No readings in this range"}</span></article>
              <article><small>Samples received</small><strong>{monitoringCoverage.received_samples}<i>/ {monitoringCoverage.expected_samples}</i></strong><span>Expected every 30 seconds since the first available sample</span></article>
              <article><small>Largest collection gap</small><strong>{formatDuration(monitoringCoverage.largest_gap_seconds)}</strong><span>{monitoringCoverage.latest_sample_at ? `Latest sample ${formatRelativeTime(monitoringCoverage.latest_sample_at)}` : "Connect the Windows monitor to begin collecting"}</span></article>
            </div>}
            {monitoringCoverage && monitoringCoverage.status !== "complete" && <p className="coverage-guidance">A missing period means SysWatch did not receive samples; it does not mean the computer was healthy or idle. Check whether the computer and Windows monitor stayed running.</p>}
            {historyLoading && history.length === 0 ? (
              <div className="empty-panel"><strong>Loading history</strong><span>Reading stored samples for the selected machine.</span></div>
            ) : history.length >= 2 ? (
              <HistoryChart
                samples={history}
                alerts={alerts.filter((alert) => alert.machine_id === selectedMachineId)}
                reliabilityEvents={reliabilityEvents}
              />
            ) : (
              <div className="empty-panel"><strong>More history is needed</strong><span>Keep the agent running. The chart appears after at least two samples exist in this time range.</span></div>
            )}
          </section>
          </>}

          {showPage("performance") && <>
          <section className="panel drive-panel" aria-labelledby="drive-panel-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Storage capacity by drive</span><h2 id="drive-panel-title">Drive space</h2></div>
              <span className="panel-meta">{visibleDrives.length} drive{visibleDrives.length === 1 ? "" : "s"} detected</span>
            </div>
            {visibleDrives.length ? <div className="drive-grid">
              {visibleDrives.map((drive) => {
                const freeBytes = Math.max(0, drive.total_bytes - drive.used_bytes);
                const level = drive.percent >= 95 ? "critical" : drive.percent >= 85 ? "attention" : "healthy";
                return <article className={level} key={drive.mountpoint}>
                  <div><strong>{drive.mountpoint}</strong><span>{level === "critical" ? "Almost full" : level === "attention" ? "Space getting low" : "Space available"}</span></div>
                  <b>{drive.percent.toFixed(1)}% occupied</b>
                  <span className="drive-meter"><i style={{ width: `${Math.min(100, drive.percent)}%` }} /></span>
                  <small>{formatBytes(freeBytes)} free of {formatBytes(drive.total_bytes)}</small>
                </article>;
              })}
            </div> : <div className="empty-panel"><strong>Waiting for drive details</strong><span>The updated Windows monitor will report each accessible drive on its next sample.</span></div>}
          </section>
          </>}

          {showPage("performance") && <>
          <section className="panel process-diagnostics-panel" aria-labelledby="process-diagnostics-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Opt-in cause finder</span><h2 id="process-diagnostics-title">What's using your resources?</h2></div>
              <span className={`diagnostics-status ${sample?.top_processes.length ? "enabled" : "disabled"}`}>{sample?.top_processes.length ? "Diagnostics enabled" : "Privacy mode"}</span>
            </div>
            {sample?.top_processes.length ? <>
              <p className="process-intro">These are the largest measured application resource users in the latest sample. Review the name before closing anything—Windows and security processes may be essential.</p>
              <div className="process-diagnostics-grid">
                <article>
                  <div className="process-list-heading"><h3>Highest CPU use</h3><span>Share of total processor</span></div>
                  <div className="process-list">
                    {topCpuProcesses.map((process) => <div className="process-row" key={`cpu-${process.pid}`}>
                      <div><strong title={process.name}>{process.name}</strong><small>PID {process.pid}</small></div>
                      <span className="process-meter"><i style={{ width: `${Math.min(100, process.cpu_percent)}%` }} /></span>
                      <b>{process.cpu_percent.toFixed(1)}%</b>
                    </div>)}
                  </div>
                </article>
                <article>
                  <div className="process-list-heading"><h3>Highest memory use</h3><span>Working memory now</span></div>
                  <div className="process-list memory">
                    {topMemoryProcesses.map((process) => <div className="process-row" key={`memory-${process.pid}`}>
                      <div><strong title={process.name}>{process.name}</strong><small>PID {process.pid}</small></div>
                      <span className="process-meter"><i style={{ width: `${Math.min(100, process.memory_percent)}%` }} /></span>
                      <b>{formatProcessMemory(process.memory_bytes)}</b>
                    </div>)}
                  </div>
                </article>
              </div>
              <p className="process-privacy-note">Collected with consent: process name, PID, CPU, and memory usage only. SysWatch does not collect command lines, file paths, usernames, window titles, or file contents.</p>
            </> : <div className="process-disabled-state">
              <div><strong>No process details received</strong><span>General computer monitoring still works. To enable cause finding without terminal commands, run the Windows monitor installer again and answer Yes to process diagnostics.</span></div>
              <a className="table-action-button" href="#setup">Go to Agent setup</a>
            </div>}
          </section>
          </>}

          {showPage("reliability") && <>
          <section className="panel reliability-panel" id="reliability" aria-labelledby="reliability-title">
            <div className="panel-heading history-heading">
              <div><span className="panel-kicker">Opt-in Windows event summary</span><h2 id="reliability-title">Reliability events</h2></div>
              <div className="range-switch" aria-label="Reliability time range">
                <button type="button" className={reliabilityRange === 24 ? "active" : ""} onClick={() => setReliabilityRange(24)}>24 hours</button>
                <button type="button" className={reliabilityRange === 168 ? "active" : ""} onClick={() => setReliabilityRange(168)}>7 days</button>
              </div>
            </div>
            {!reliabilityLoading && (reliabilityEvents.length > 0 || selectedMachine?.reliability_monitoring_enabled) && <div className="reliability-overview">
              <div className={`reliability-verdict ${reliabilityVerdict.tone}`}>
                <span>{reliabilityRange === 168 ? "Last 7 days" : "Last 24 hours"}</span>
                <strong>{reliabilityVerdict.title}</strong>
                <p>{reliabilityVerdict.detail}</p>
              </div>
              <div className="reliability-counts">
                {reliabilityCounts.map((item) => <div className={item.count ? "has-events" : ""} key={item.category}><strong>{item.count}</strong><span>{item.category === "Shutdown" ? "Unexpected shutdowns" : item.category === "Application" ? "App crashes" : item.category === "Service" ? "Service failures" : "Storage warnings"}</span></div>)}
                {reliabilityOther > 0 && <div className="has-events"><strong>{reliabilityOther}</strong><span>Other errors</span></div>}
              </div>
              <div className="reliability-timeline" role="img" aria-label={`Events per ${reliabilityRange === 168 ? "day" : "3 hours"}: ${reliabilityTimeline.map((bucket) => `${bucket.label} ${bucket.count}`).join(", ")}`}>
                {reliabilityTimeline.map((bucket) => <div key={bucket.start} title={`${bucket.count} event${bucket.count === 1 ? "" : "s"}`}>
                  <span className="reliability-bar-track"><i className={bucket.critical ? "critical" : ""} style={{ height: bucket.count ? `${Math.max(12, (bucket.count / reliabilityTimelineMax) * 100)}%` : 0 }} /></span>
                  <b>{bucket.count || ""}</b>
                  <small>{bucket.label}</small>
                </div>)}
              </div>
            </div>}
            {reliabilityLoading ? <div className="empty-panel"><strong>Checking Windows reliability</strong><span>Reading recent owner-scoped event metadata.</span></div> : reliabilityEvents.length ? <div className="reliability-list">
              {reliabilityEvents.slice(0, 12).map((event) => {
                const explanation = explainReliabilityEvent(event);
                return <article className={event.level === 1 ? "critical" : "error"} key={event.id}>
                  <span className="reliability-icon" aria-hidden="true">{event.level === 1 ? "!" : "×"}</span>
                  <div className="reliability-copy">
                    <div><span>{explanation.category}</span><small>{formatCapturedAt(event.occurred_at)}</small></div>
                    <h3>{explanation.title}</h3>
                    <p>{explanation.explanation}</p>
                    <strong>Recommended: <b>{explanation.recommendation}</b></strong>
                  </div>
                  <div className="event-reference"><span>{event.provider}</span><small>Event {event.event_id} · {event.channel}</small></div>
                </article>;
              })}
            </div> : selectedMachine?.reliability_monitoring_enabled ? <div className="reliability-clear-state"><span>✓</span><div><strong>No critical Windows reliability events found</strong><small>Nothing matching the limited System and Application error filter was received in this time range.</small></div></div> : <div className="process-disabled-state"><div><strong>Reliability monitoring is off</strong><span>General performance monitoring still works. Rerun the Windows monitor installer and answer Yes to Windows reliability monitoring to see crash, shutdown, service, and storage event summaries.</span></div><a className="table-action-button" href="#setup">Go to Agent setup</a></div>}
            <p className="process-privacy-note">SysWatch stores only provider, event ID, record ID, severity, channel, and time for seven days. Full event messages and personal details remain on the Windows computer.</p>
          </section>
          </>}

          {showPage("alerts") && <>
          <section className="alerts-grid" id="alerts">
            <article className="panel alerts-panel">
              <div className="panel-heading">
                <div><span className="panel-kicker">Performance conditions</span><h2>Alert history</h2></div>
                <span className={`alert-count ${unresolvedAlerts.length ? "has-alerts" : ""}`}>{unresolvedAlerts.length} unresolved</span>
              </div>
              <div className="alert-stats">
                <button type="button" className={`alert-stat ${alertStats.active ? "hot" : ""}`} onClick={() => setAlertStatusFilter("active")}><strong>{alertStats.active}</strong><span>Active{alertStats.critical ? ` · ${alertStats.critical} critical` : ""}</span></button>
                <button type="button" className="alert-stat" onClick={() => setAlertStatusFilter("acknowledged")}><strong>{alertStats.acknowledged}</strong><span>Acknowledged, still open</span></button>
                <button type="button" className="alert-stat good" onClick={() => setAlertStatusFilter("resolved")}><strong>{alertStats.resolvedThisWeek}</strong><span>Resolved in the last 7 days</span></button>
                <div className="alert-stat"><strong>{alertStats.averageFixSeconds === null ? "--" : formatDuration(alertStats.averageFixSeconds)}</strong><span>Average time to resolve</span></div>
              </div>
              <div className="alert-filter-bar" aria-label="Alert history filters">
                <label>Status<select value={alertStatusFilter} onChange={(event) => setAlertStatusFilter(event.target.value as "all" | AlertItem["status"])}><option value="all">All statuses</option><option value="active">Active</option><option value="acknowledged">Acknowledged</option><option value="resolved">Resolved</option></select></label>
                <label>Severity<select value={alertSeverityFilter} onChange={(event) => setAlertSeverityFilter(event.target.value as "all" | "warning" | "critical")}><option value="all">All severities</option><option value="critical">Critical</option><option value="warning">Warning</option></select></label>
                <label>Computer<select value={alertMachineFilter} onChange={(event) => setAlertMachineFilter(event.target.value)}><option value="all">All computers</option>{machines.map((machine) => <option key={machine.machine_id} value={machine.machine_id}>{machine.display_name ?? machine.hostname}</option>)}</select></label>
                <span>{filteredAlerts.length} matching record{filteredAlerts.length === 1 ? "" : "s"}</span>
              </div>
              {visibleAlerts.length ? (
                <div className="alert-list">
                  {visibleAlerts.map((alert) => (
                    <div className={`alert-item ${alert.status} ${selectedAlertContextId === alert.id ? "context-open" : ""}`} key={alert.id}>
                      <span className={`alert-severity ${alert.severity}`} />
                      <div>
                        <strong>{alert.rule_name}</strong>
                        <small>{alert.hostname} · peak {formatAlertValue(alert.metric, alert.peak_value)} · {formatRelativeTime(alert.opened_at)}</small>
                        <p className="alert-explanation">{explainAlert(alert.metric).reason}</p>
                        <p className="alert-action"><b>Safe next step:</b> {explainAlert(alert.metric).action}</p>
                        <div className="alert-timeline" aria-label="Alert timeline">
                          <span className="complete">Opened <time dateTime={alert.opened_at}>{formatCapturedAt(alert.opened_at)}</time></span>
                          <i />
                          <span className={alert.acknowledged_at ? "complete" : "pending"}>Acknowledged <time>{alert.acknowledged_at ? formatCapturedAt(alert.acknowledged_at) : "Not yet"}</time></span>
                          <i />
                          <span className={alert.resolved_at ? "complete" : "pending"}>Resolved <time>{alert.resolved_at ? formatCapturedAt(alert.resolved_at) : "Not yet"}</time></span>
                        </div>
                        <button className="alert-context-toggle" type="button" aria-expanded={selectedAlertContextId === alert.id} onClick={() => void openAlertContext(alert)}>{selectedAlertContextId === alert.id ? "Close context" : "View context"}</button>
                        {selectedAlertContextId === alert.id && <div className="alert-context" aria-live="polite">
                          {alertContextLoading ? <div className="alert-context-state">Reading the measurements around this alert…</div> : alertContextError ? <div className="alert-context-state error">{alertContextError}</div> : alertContext ? <>
                            <div className="alert-context-heading"><div><span>Incident evidence</span><h4>Before, near, and after the alert</h4></div><small>{formatCapturedAt(alertContext.window_start)} – {formatCapturedAt(alertContext.window_end)}</small></div>
                            {incidentSnapshots(alertContext).length ? <div className="incident-snapshots">
                              {incidentSnapshots(alertContext).map(([label, snapshot]) => {
                                const leadingProcess = leadingIncidentProcess(alert, snapshot);
                                return <article key={`${label}-${snapshot.id}`}>
                                  <div><span>{label}</span><time>{formatCapturedAt(snapshot.captured_at)}</time></div>
                                  <dl><div><dt>CPU</dt><dd>{snapshot.cpu_percent.toFixed(1)}%</dd></div><div><dt>Memory</dt><dd>{snapshot.ram_percent.toFixed(1)}%</dd></div><div><dt>Storage</dt><dd>{snapshot.disk_percent.toFixed(1)}%</dd></div></dl>
                                  <p>{leadingProcess ? <><strong>{leadingProcess.name}</strong> was the highest measured {alert.metric === "cpu_percent" ? "CPU" : "memory"} process near this point. SysWatch cannot confirm it caused the alert.</> : "No opted-in process evidence applies to this snapshot."}</p>
                                </article>;
                              })}
                            </div> : <div className="alert-context-state">No retained performance sample falls within this incident window.</div>}
                            <p className="incident-context-note"><strong>{alertContext.reliability_events.length}</strong> limited Windows reliability event{alertContext.reliability_events.length === 1 ? "" : "s"} occurred in the same 20-minute window. Timing shows correlation only—not confirmed cause.</p>
                          </> : null}
                        </div>}
                      </div>
                      <span className="alert-status">{alert.status}</span>
                      {alert.status === "active" && <button type="button" onClick={() => void acknowledge(alert.id)}>Acknowledge</button>}
                    </div>
                  ))}
                  {visibleAlerts.length < filteredAlerts.length && <button className="show-more-alerts" type="button" onClick={() => setVisibleAlertCount((count) => count + 8)}>Show 8 more</button>}
                </div>
              ) : (
                <div className="empty-panel"><strong>{alerts.length ? "No alerts match these filters" : "No alerts recorded"}</strong><span>{alerts.length ? "Choose a different status, severity, or computer." : "CPU, memory, storage, connectivity, disk, and network conditions will appear here."}</span></div>
              )}
            </article>

            <article className="panel rule-panel">
              <div className="panel-heading"><div><span className="panel-kicker">Configuration</span><h2>Alert rules</h2></div><span className="panel-meta">Six health conditions, configurable by the Platform Administrator</span></div>
              {isAdmin ? <div className="alert-rule-grid">{alertRules.map((rule) => {
                const details = getAlertMetricDetails(rule.metric);
                return (
                  <div className="alert-rule-card" key={rule.id}>
                    <div className="alert-rule-heading"><strong>{rule.name}</strong><small>{details.label}</small></div>
                    <div className="rule-form">
                      <label>Threshold ({details.unit})<input type="number" min="0" max={details.maximum} step="any" value={Number.isFinite(rule.threshold) ? rule.threshold : ""} onChange={(event) => editRule(rule.id, { threshold: event.target.value === "" ? Number.NaN : event.target.valueAsNumber })} /></label>
                      <label>{rule.metric === "agent_offline_seconds" ? "Additional duration (seconds)" : "Duration (seconds)"}<input type="number" min="0" max="3600" step="1" value={Number.isFinite(rule.minimum_duration_seconds) ? rule.minimum_duration_seconds : ""} onChange={(event) => editRule(rule.id, { minimum_duration_seconds: event.target.value === "" ? Number.NaN : event.target.valueAsNumber })} /></label>
                      <label>Severity<select value={rule.severity} onChange={(event) => editRule(rule.id, { severity: event.target.value as "warning" | "critical" })}><option value="warning">Warning</option><option value="critical">Critical</option></select></label>
                      <div className="rule-form-actions">
                        <label className="rule-toggle"><input type="checkbox" checked={rule.enabled} onChange={(event) => editRule(rule.id, { enabled: event.target.checked })} />Enabled</label>
                        <button className="save-rule-button" type="button" onClick={() => void saveRule(rule)}>Save rule</button>
                      </div>
                      {ruleNotices[rule.id] && <p className={`rule-notice ${ruleNotices[rule.id].kind}`} role={ruleNotices[rule.id].kind === "error" ? "alert" : "status"}>{ruleNotices[rule.id].text}</p>}
                    </div>
                  </div>
                );
              })}</div> : <div className="permission-note"><strong>User access</strong><span>You can inspect and acknowledge your alerts. Only the Platform Administrator can change the global alert rules.</span></div>}
            </article>
          </section>
          </>}

          {showPage("reports") && <>
          <section className="panel reports-panel" id="reports">
            <div className="panel-heading">
              <div><span className="panel-kicker">Data export and maintenance</span><h2>Performance report</h2></div>
              <span className="panel-meta">Raw samples are retained for seven days</span>
            </div>
            <div className="report-controls">
              <label>Machine<select value={selectedMachineId ?? ""} onChange={(event) => setSelectedMachineId(event.target.value)}>{machines.map((machine) => <option value={machine.machine_id} key={machine.machine_id}>{machine.display_name ?? machine.hostname}</option>)}</select></label>
              <label>Date range<select value={reportHours} onChange={(event) => setReportHours(Number(event.target.value) as 24 | 168)}><option value={24}>Last 24 hours</option><option value={168}>Last 7 days</option></select></label>
              <div className="report-download-actions">
                <button className="download-report-button" type="button" disabled={!selectedMachineId || reportDownload !== null} onClick={() => void downloadPerformanceReport("csv")}>{reportDownload === "csv" ? "Preparing CSV..." : "Download CSV"}</button>
                <button className="download-report-button pdf" type="button" disabled={!selectedMachineId || reportDownload !== null} onClick={() => void downloadPerformanceReport("pdf")}>{reportDownload === "pdf" ? "Preparing PDF..." : "Download PDF"}</button>
              </div>
            </div>
            {reportNotice && <p className="report-download-notice" role="status">{reportNotice}</p>}
            <div className="report-preview" aria-live="polite">
              <div className="report-preview-heading"><h3>What this report will contain</h3>{reportPreview && <span>{reportPreview.first_sample_at && reportPreview.latest_sample_at ? `${formatCapturedAt(reportPreview.first_sample_at)} – ${formatCapturedAt(reportPreview.latest_sample_at)}` : "No readings in this range"}</span>}</div>
              {reportPreviewLoading && !reportPreview ? <div className="empty-panel"><strong>Reading this computer's saved data</strong><span>The preview appears in a moment.</span></div> : reportPreview ? <>
                <div className="report-preview-grid">
                  <article><span>Readings</span><strong>{reportPreview.sample_count.toLocaleString()}</strong><small>{reportPreview.coverage_percent.toFixed(0)}% of the expected readings</small><i className="report-meter"><b style={{ width: `${Math.min(100, reportPreview.coverage_percent)}%` }} /></i></article>
                  <article><span>CPU average / peak</span><strong>{reportPreview.average_cpu_percent === null ? "--" : `${reportPreview.average_cpu_percent.toFixed(0)}%`} <small>/ {reportPreview.peak_cpu_percent === null ? "--" : `${reportPreview.peak_cpu_percent.toFixed(0)}%`}</small></strong></article>
                  <article><span>Memory average / peak</span><strong>{reportPreview.average_ram_percent === null ? "--" : `${reportPreview.average_ram_percent.toFixed(0)}%`} <small>/ {reportPreview.peak_ram_percent === null ? "--" : `${reportPreview.peak_ram_percent.toFixed(0)}%`}</small></strong></article>
                  <article><span>System drive peak</span><strong>{reportPreview.peak_disk_percent === null ? "--" : `${reportPreview.peak_disk_percent.toFixed(0)}%`}</strong></article>
                  <article><span>Alerts opened / resolved</span><strong>{reportPreview.alerts_opened} <small>/ {reportPreview.alerts_resolved}</small></strong></article>
                  <article><span>Reliability events</span><strong>{reportPreview.reliability_events}</strong></article>
                </div>
                <p className={`report-preview-verdict ${reportPreview.status}`}><strong>{reportPreview.headline}</strong> {reportPreview.summary}</p>
              </> : <div className="empty-panel"><strong>No preview available</strong><span>Choose a computer that has sent readings.</span></div>}
              <div className="report-formats">
                <div><strong>CSV</strong><span>Every saved reading, one row each. Open it in Excel or Google Sheets to sort, filter, or make your own charts.</span></div>
                <div><strong>PDF</strong><span>A short printable summary with charts, ready to hand in or attach to an email.</span></div>
              </div>
            </div>
            <p className="report-note">Backups preserve the complete SQLite database. Run <code>.\scripts\backup-syswatch.ps1</code> from the project root.</p>
          </section>
          </>}

          {showPage("setup") && <>
          <section className="lower-grid single-page">

            {showPage("setup") && <article className="panel setup-panel" id="setup">
              <div className="panel-heading"><div><span className="panel-kicker">Install once</span><h2>Connect a Windows computer</h2></div></div>
              <p>Download the monitor, generate a code, then double-click the installer. No PowerShell commands are required.</p>
              {agentRelease && <div className="agent-release-card">
                <div className="agent-release-heading"><div><small>Windows monitor release</small><strong>Recommended v{agentRelease.recommended_version}</strong></div><span>Minimum v{agentRelease.minimum_supported_version}</span></div>
                {machines.length ? <div className="agent-version-list">{machines.slice(0, 4).map((machine) => <div key={machine.machine_id}><span><strong>{machine.display_name ?? machine.hostname}</strong><small>{machine.agent_version ? `Installed v${machine.agent_version}` : "Version arrives with the first sample"}</small></span><b className={`agent-compatibility ${machine.agent_compatibility}`}>{agentCompatibilityLabel(machine.agent_compatibility)}</b></div>)}{machines.length > 4 && <small className="agent-version-more">+{machines.length - 4} more connected computer{machines.length - 4 === 1 ? "" : "s"}</small>}</div> : <p className="agent-release-empty">No monitor version has been reported yet.</p>}
                <p className="agent-update-note">Updates are never installed silently. If an update is shown, download and run the installer again; an existing registration is reused unless its key was revoked.</p>
              </div>}
              <div className="agent-install-actions">
                <a className="save-rule-button installer-download-button" href={`${apiBaseUrl}/v1/downloads/agent/windows`} download>1. Download Windows monitor</a>
                <button className="save-rule-button enrollment-button" type="button" onClick={() => void generateEnrollmentToken()}>2. Generate device code</button>
              </div>
              {deviceLink && <div className={`token-box device-link-box ${deviceLink.status}`}>
                <div className="device-link-heading"><small>Expires in 15 minutes · use once</small><span>{deviceLink.status === "pending" ? "Waiting for computer" : deviceLink.status === "connected" ? "Connected" : "Expired"}</span></div>
                <strong className="device-code">{deviceLink.device_code}</strong>
                <button className="table-action-button" type="button" onClick={() => void navigator.clipboard.writeText(deviceLink.device_code)}>Copy code</button>
                <div className="installer-values"><span>Server address</span><code>{agentServerUrl}</code></div>
                <p>Extract the ZIP, double-click <strong>Install-SysWatch.cmd</strong>, then paste the server address and code when asked.</p>
              </div>}
              <div className="short-link-box">
                <span>On the other computer, open this short link, sign in, and download the monitor:</span>
                <code>{agentServerUrl}/get</code>
                <button className="table-action-button" type="button" onClick={() => void navigator.clipboard.writeText(`${agentServerUrl}/get`)}>Copy link</button>
              </div>
              <p className="setup-note">The dashboard checks automatically. Once connected, monitoring starts in the background whenever that User signs in to Windows.</p>
              <details className="manual-agent-setup"><summary>Developer/manual setup</summary><code>.\.venv\Scripts\syswatch-agent.exe --device-code CODE --once</code></details>
            </article>}
          </section>
          </>}

          {showPage("setup") && <>
          <section className="panel machines-panel" id="machines" aria-labelledby="machines-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Manage</span><h2 id="machines-title">Connected computers</h2></div>
              <span className="panel-meta">Offline after 90 seconds without a report</span>
            </div>
            {machines.length ? (
              <div className="machine-table-wrap">
                <table className="machine-table">
                  <thead><tr><th>Computer</th><th>Status</th><th>CPU</th><th>Memory</th><th>Last seen</th><th>Manage</th></tr></thead>
                  <tbody>
                    {machines.map((machine) => (
                      <tr key={machine.machine_id} className={machine.machine_id === selectedMachineId ? "selected" : ""}>
                        <td>{editingMachineId === machine.machine_id ? <div className="machine-rename-control"><input autoFocus maxLength={80} value={machineNameDraft} onChange={(event) => setMachineNameDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void saveMachineName(machine); if (event.key === "Escape") setEditingMachineId(null); }} aria-label={`New name for ${machine.hostname}`} /><div><button type="button" disabled={machineSaving} onClick={() => void saveMachineName(machine)}>Save</button><button type="button" disabled={machineSaving} onClick={() => setEditingMachineId(null)}>Cancel</button></div></div> : <button className="machine-name-button" type="button" onClick={() => setSelectedMachineId(machine.machine_id)}><strong>{machine.display_name ?? machine.hostname}</strong><span>{machine.hostname}</span></button>}</td>
                        <td><span className={`machine-status ${machine.status}`}><i />{machine.status}</span></td>
                        <td>{machine.cpu_percent === null ? "--" : `${machine.cpu_percent.toFixed(1)}%`}</td>
                        <td>{machine.ram_percent === null ? "--" : `${machine.ram_percent.toFixed(1)}%`}</td>
                        <td>{formatRelativeTime(machine.last_seen_at)}</td>
                        <td><div className="machine-actions"><button className="table-action-button" type="button" onClick={() => beginMachineRename(machine)}>Rename</button><button className="table-action-button" type="button" onClick={() => void revokeMachine(machine)}>Revoke key</button><button className="table-action-button warning" type="button" onClick={() => void clearMachineHistory(machine)}>Clear data</button><button className="table-action-button danger" type="button" onClick={() => void removeMachine(machine)}>Remove</button></div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-panel"><strong>No connected computers yet</strong><span>Follow the steps above to connect the first one.</span></div>
            )}
            {machineNotice && <p className="machine-management-notice" role="status">{machineNotice}</p>}
          </section>
          </>}

          {showPage("platform-admin") && <>
          {isAdmin && <section className="panel users-panel platform-admin-panel" id="platform-admin" aria-labelledby="platform-admin-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Platform operations</span><h2 id="platform-admin-title">Platform overview</h2></div>
              <button className="table-action-button" type="button" onClick={() => void checkAdminPortal()}>Refresh portal</button>
            </div>
            <div className="platform-stat-grid">
              <article><span>Users</span><strong>{platformOverview?.total_users ?? users.length}</strong><small>{platformOverview?.active_users ?? users.filter((account) => account.is_active).length} active</small></article>
              <article><span>Owned computers</span><strong>{platformOverview?.total_devices ?? machines.length}</strong><small>{platformOverview?.online_devices ?? onlineMachines} online now</small></article>
              <article><span>Telemetry samples</span><strong>{(platformOverview?.metric_samples ?? 0).toLocaleString()}</strong><small>Seven-day retention</small></article>
              <article><span>Quick checks</span><strong>{(platformOverview?.health_checks ?? 0).toLocaleString()}</strong><small>Saved account results</small></article>
            </div>
            <div className="maintenance-panel">
              <div className="maintenance-heading"><div><span className="panel-kicker">Data safety and retention</span><h3>Database maintenance</h3><p>Backups preserve the database before a restore. Retention removes only records older than the documented policy.</p></div><span className="maintenance-backend">{maintenanceStatus?.backend ?? "Checking"}</span></div>
              {maintenanceStatus ? <>
                <div className="maintenance-stat-grid">
                  <article><span>Database size</span><strong>{maintenanceStatus.database_bytes === null ? "Provider managed" : formatFileSize(maintenanceStatus.database_bytes)}</strong><small>{maintenanceStatus.backend === "sqlite" ? "Local SQLite file" : "Use provider storage metrics"}</small></article>
                  <article><span>Retention policy</span><strong>{maintenanceStatus.retention_days} days</strong><small>{maintenanceStatus.metric_samples.toLocaleString()} telemetry samples retained</small></article>
                  <article><span>Eligible for cleanup</span><strong>{(maintenanceStatus.expired_metric_samples + maintenanceStatus.expired_reliability_events).toLocaleString()}</strong><small>{maintenanceStatus.expired_metric_samples} samples · {maintenanceStatus.expired_reliability_events} events</small></article>
                  <article><span>Verified backups</span><strong>{maintenanceStatus.backups.length}</strong><small>{maintenanceStatus.backups[0] ? `Latest ${formatRelativeTime(maintenanceStatus.backups[0].created_at)}` : "No local backup yet"}</small></article>
                </div>
                <div className="maintenance-actions">
                  <button className="save-rule-button" type="button" disabled={!maintenanceStatus.backup_supported || maintenanceBusy !== null} onClick={() => void createVerifiedBackup()}>{maintenanceBusy === "backup" ? "Creating and verifying…" : "Create verified backup"}</button>
                  <button className="table-action-button warning" type="button" disabled={maintenanceBusy !== null || maintenanceStatus.expired_metric_samples + maintenanceStatus.expired_reliability_events === 0} onClick={() => void runRetentionCleanup()}>{maintenanceBusy === "retention" ? "Running cleanup…" : "Run 7-day cleanup"}</button>
                </div>
                {!maintenanceStatus.backup_supported && <p className="maintenance-provider-note">This deployment uses PostgreSQL. Create and restore backups through the database provider or <code>pg_dump</code>; SysWatch will not present a local SQLite backup as equivalent.</p>}
                {maintenanceStatus.backups.length > 0 && <div className="backup-list"><span>Recent verified SQLite backups</span>{maintenanceStatus.backups.slice(0, 5).map((backup) => <a href={`${apiBaseUrl}/v1/admin/backups/${encodeURIComponent(backup.filename)}`} download key={backup.filename}><span><strong>{backup.filename}</strong><small>{formatCapturedAt(backup.created_at)} · {formatFileSize(backup.size_bytes)}</small></span><b>Download</b></a>)}</div>}
              </> : <div className="empty-admin-state">Loading maintenance status…</div>}
            </div>
            <div className="release-readiness-panel">
              <div className="release-readiness-heading">
                <div><span className="panel-kicker">Public release safety gate</span><h3>Deployment readiness</h3><p>Local-first mode continues to work while incomplete public-service requirements stay blocked.</p></div>
                <span className={`readiness-state ${publicReadiness?.ready ? "ready" : "blocked"}`}>{publicReadiness?.ready ? "Ready" : "Not ready"}</span>
              </div>
              {publicReadiness ? <div className="readiness-checks">{publicReadiness.checks.map((check) => <article className={check.passed ? "passed" : "blocked"} key={check.key}>
                <span aria-hidden="true">{check.passed ? "✓" : "!"}</span>
                <div><strong>{check.label}</strong><small>{check.detail}</small></div>
              </article>)}</div> : <div className="empty-admin-state">Loading deployment checks…</div>}
              <p className="readiness-note"><strong>{publicReadiness?.public_deployment_enabled ? "Public mode requested." : "Local mode is active."}</strong> {publicReadiness?.checks.find((check) => check.key === "email_delivery")?.passed ? "Authenticated email delivery is configured. Public mode still requires every other check to pass." : "Transactional email delivery remains blocked until authenticated SMTP is configured; local outbox messages are development-only."}</p>
            </div>
            <div className="users-layout">
              <form className="user-form" onSubmit={(event) => void createHumanUser(event)}>
                <h3>Create managed account</h3>
                <label>Username<input required minLength={3} maxLength={50} pattern={"[A-Za-z0-9._\\-]+"} title="Letters, numbers, periods, underscores, and hyphens" value={newUser.username} onChange={(event) => setNewUser({ ...newUser, username: event.target.value })} /></label>
                <label>Display name<input required minLength={2} value={newUser.display_name} onChange={(event) => setNewUser({ ...newUser, display_name: event.target.value })} /></label>
                <PasswordInput label="Temporary password" minLength={10} autoComplete="new-password" value={newUser.password} onChange={(password) => setNewUser({ ...newUser, password })} />
                <label>Role<select value={newUser.role} onChange={(event) => setNewUser({ ...newUser, role: event.target.value as "admin" | "viewer" })}><option value="viewer">User</option><option value="admin">Platform Admin</option></select></label>
                <button className="save-rule-button" type="submit">Create user</button>
              </form>
              <div className="user-directory">
                <label className="admin-search">Search users<input type="search" placeholder="Name, username, or role" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} /></label>
                <div className="user-list">
                  {filteredUsers.map((account) => <div className="user-row" key={account.id}>
                    <span className="user-avatar">{account.display_name.slice(0, 1).toUpperCase()}</span>
                    <div><strong>{account.display_name}</strong><small>@{account.username} · {account.device_count ?? 0} device{account.device_count === 1 ? "" : "s"}</small></div>
                    <span className={`role-badge ${account.role}`}>{account.role === "admin" ? "Platform admin" : "User"}</span>
                    <span className={`account-state ${account.is_active ? "active" : "inactive"}`}>{account.is_active ? "Active" : "Suspended"}</span>
                    <button className="table-action-button" type="button" disabled={account.id === user.id} onClick={() => void toggleUserActive(account)}>{account.is_active ? "Suspend" : "Reactivate"}</button>
                  </div>)}
                  {filteredUsers.length === 0 && <p className="empty-admin-state">No users match that search.</p>}
                </div>
              </div>
            </div>
            {adminNotice && <p className="admin-notice" role="status">{adminNotice}</p>}
            <div className="audit-section">
              <div><span className="panel-kicker">Accountability</span><h3>Recent audit activity</h3></div>
              <div className="audit-list">
                {auditLogs.map((entry) => <article key={entry.id}>
                  <span className="audit-marker" />
                  <div><strong>{entry.action.replaceAll(".", " ")}</strong><small>@{entry.actor_username} · {entry.details ?? `${entry.target_type} ${entry.target_id ?? ""}`}</small></div>
                  <time dateTime={entry.created_at}>{formatCapturedAt(entry.created_at)}</time>
                </article>)}
                {auditLogs.length === 0 && <p className="empty-admin-state">No platform activity has been recorded yet.</p>}
              </div>
            </div>
          </section>}
          </>}

          {showPage("platform-admin") && isAdmin && <>
          <article className="panel services-panel admin-services-panel" id="services">
            <div className="panel-heading"><div><span className="panel-kicker">Infrastructure</span><h2>Service health</h2></div></div>
            <div className="service-list">
              <div><span className={`service-indicator ${serviceState.kind === "connected" ? "online" : ""}`} /><div><strong>FastAPI</strong><small>{serviceState.kind === "connected" ? `${serviceState.health.service} v${serviceState.health.version}` : "Not connected"}</small></div><b>{serviceState.kind === "connected" ? "Online" : "Offline"}</b></div>
              <div><span className={`service-indicator ${serviceState.kind === "connected" && serviceState.health.database === "connected" ? "online" : ""}`} /><div><strong>SQLite</strong><small>Local telemetry database</small></div><b>{serviceState.kind === "connected" && serviceState.health.database === "connected" ? "Online" : "Offline"}</b></div>
            </div>
          </article>
          </>}

          {showPage("privacy-center") && <>
          <section className="panel privacy-center-panel" id="privacy-center" aria-labelledby="privacy-center-title">
            <div className="panel-heading"><div><span className="panel-kicker">Transparent by design</span><h2 id="privacy-center-title">Privacy & data controls</h2></div><span className="retention-badge">7-day telemetry retention</span></div>
            <p className="privacy-center-intro">SysWatch collects only the monitoring fields needed to explain computer health. It does not collect passwords, file contents, command lines, window titles, or browsing history.</p>
            <div className="privacy-data-grid">
              <article><span className="privacy-data-state active">Standard</span><h3>Performance telemetry</h3><p>{sample ? `The latest reading from ${selectedMachine?.display_name ?? selectedMachine?.hostname ?? "your computer"} includes CPU, memory, storage, network totals, uptime, operating system, monitor version, and timestamps.` : "No Windows performance reading has been received for the selected computer."}</p></article>
              <article><span className={`privacy-data-state ${sample?.top_processes.length ? "optional" : "off"}`}>Optional</span><h3>Process diagnostics</h3><p>{sample?.top_processes.length ? "The latest reading includes process name, PID, CPU, and memory only. Rerun the installer to change this opt-in setting." : "No process details are present in the latest reading. General performance monitoring works without them."}</p></article>
              <article><span className={`privacy-data-state ${selectedMachine?.reliability_monitoring_enabled ? "optional" : "off"}`}>{selectedMachine?.reliability_monitoring_enabled ? "Optional · on" : "Optional · off"}</span><h3>Windows reliability</h3><p>{selectedMachine?.reliability_monitoring_enabled ? "Limited provider, event ID, severity, channel, record ID, and time are enabled. Full event messages remain on the computer." : "Windows reliability summaries are not enabled for the selected computer."}</p></article>
            </div>
            <div className="privacy-control-links">
              <a href="#machines">Clear or remove device data <span aria-hidden="true">→</span></a>
              <a href="#account">Manage or delete account <span aria-hidden="true">→</span></a>
              <a href="/privacy">Read Privacy Notice <span aria-hidden="true">→</span></a>
              <a href="/terms">Read Terms of Use <span aria-hidden="true">→</span></a>
            </div>
          </section>
          </>}

          {showPage("account") && <>
          <section className="panel account-panel" id="account" aria-labelledby="account-title">
            <div className="panel-heading"><div><span className="panel-kicker">Personal settings</span><h2 id="account-title">Profile and security</h2></div><span className={`role-badge ${user.role}`}>{user.role === "admin" ? "Platform admin" : "User"}</span></div>
            <div className="account-layout">
              <form onSubmit={(event) => void saveProfile(event)}>
                <h3>Profile</h3>
                <label>Username<input value={user.username} disabled /></label>
                <label>Display name<input required minLength={2} maxLength={80} value={profileName} onChange={(event) => setProfileName(event.target.value)} /></label>
                <button className="save-rule-button" type="submit">Save profile</button>
              </form>
              <form onSubmit={(event) => void submitPasswordChange(event)}>
                <h3>Change password</h3>
                <PasswordInput label="Current password" autoComplete="current-password" value={currentPassword} onChange={setCurrentPassword} />
                <PasswordInput label="New password" minLength={10} autoComplete="new-password" value={newPassword} onChange={setNewPassword} placeholder="At least 10 characters" />
                <button className="save-rule-button" type="submit">Change password</button>
                <small>Changing your password signs out every existing session.</small>
              </form>
              <form className="account-email-form" onSubmit={(event) => void saveRecoveryEmail(event)}>
                <div className="account-form-heading"><h3>Email and recovery</h3><span className={`email-status ${user.email_verified ? "verified" : "pending"}`}>{user.email_verified ? "Verified" : user.email ? "Pending verification" : "Not configured"}</span></div>
                <label>Email address<input required type="email" autoComplete="email" value={recoveryEmail} onChange={(event) => setRecoveryEmail(event.target.value)} placeholder="you@example.com" /></label>
                <div className="account-email-actions">
                  <button className="save-rule-button" type="submit" disabled={emailSubmitting}>{emailSubmitting ? "Please wait..." : user.email === recoveryEmail ? "Save email" : "Update email"}</button>
                  {user.email && !user.email_verified && <button className="email-resend-button" type="button" disabled={emailSubmitting} onClick={() => void resendEmailVerification()}>Resend verification</button>}
                </div>
                <small>If email sending is not set up on the server, verification and reset links are written to <code>server/data/email-outbox.log</code> instead.</small>
              </form>
              <form className="notification-preferences-form" onSubmit={(event) => void saveNotificationPreferences(event)}>
                <div><span className="panel-kicker">Optional</span><h3>Alert notifications</h3></div>
                <p>Choose how SysWatch tells you about new alerts on your computers. Your choices are saved to your SysWatch account.</p>
                <label className="preference-toggle"><input type="checkbox" checked={notificationPreferences.email_alerts_enabled} onChange={(event) => setNotificationPreferences((current) => ({ ...current, email_alerts_enabled: event.target.checked }))} />Email me alerts{user.email ? ` at ${user.email}` : ""}</label>
                <label className="preference-toggle"><input type="checkbox" checked={notificationPreferences.weekly_summary_enabled} onChange={(event) => setNotificationPreferences((current) => ({ ...current, weekly_summary_enabled: event.target.checked }))} />Email me a weekly health summary</label>
                {(notificationPreferences.email_alerts_enabled || notificationPreferences.weekly_summary_enabled) && !user.email_verified && <p className="rule-notice error">{user.email ? "Verify your email address above first; alert emails go only to verified addresses." : "Add and verify an email address above first."}</p>}
                <label className="preference-toggle"><input type="checkbox" checked={notificationPreferences.browser_notifications_enabled} onChange={(event) => setNotificationPreferences((current) => ({ ...current, browser_notifications_enabled: event.target.checked }))} />Show browser notifications while this dashboard is open</label>
                <div className="notification-severity-options">
                  <label className="preference-toggle"><input type="checkbox" checked={notificationPreferences.notify_critical} onChange={(event) => setNotificationPreferences((current) => ({ ...current, notify_critical: event.target.checked }))} />Critical alerts</label>
                  <label className="preference-toggle"><input type="checkbox" checked={notificationPreferences.notify_warning} onChange={(event) => setNotificationPreferences((current) => ({ ...current, notify_warning: event.target.checked }))} />Warning alerts</label>
                </div>
                <div className="account-email-actions">
                  <button className="save-rule-button" type="submit" disabled={notificationSaving}>{notificationSaving ? "Please wait..." : "Save notification preferences"}</button>
                  {user.email_verified && <button className="email-resend-button" type="button" disabled={notificationSaving} onClick={() => void sendWeeklySummaryNow()}>Send me this week's summary now</button>}
                </div>
                <small>Each alert is emailed once when it opens, for the severities checked above. The summary arrives once a week. Browser permission can also be changed in your browser settings.</small>
              </form>
              {!isAdmin && <form className="account-danger-zone" onSubmit={(event) => void submitAccountDeletion(event)}>
                <div><span className="panel-kicker">Permanent action</span><h3>Delete account</h3></div>
                <p>This permanently removes your connected computers, telemetry, alerts, device codes, and saved health checks.</p>
                <PasswordInput label="Current password" autoComplete="current-password" value={deletePassword} onChange={setDeletePassword} />
                <label>Type DELETE to confirm<input required value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} autoComplete="off" /></label>
                <button className="delete-account-button" type="submit" disabled={deleteSubmitting || deleteConfirmation !== "DELETE"}>{deleteSubmitting ? "Deleting account..." : "Delete my account"}</button>
              </form>}
            </div>
            {accountNotice && <p className="admin-notice" role="status">{accountNotice}</p>}
          </section>
          </>}
        </div>
      </main>
    </div>
  );
}

function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`landing-brand ${compact ? "compact" : ""}`}>
      <span className="landing-brand-mark">
        <svg aria-hidden="true" viewBox="0 0 32 32">
          <path d="M4 17h5l3-8 5 15 4-11 3 4h4" />
        </svg>
      </span>
      <span>SysWatch</span>
    </span>
  );
}

function clampScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function browserLabel() {
  const agent = navigator.userAgent;
  if (agent.includes("Edg/")) return "Microsoft Edge";
  if (agent.includes("Chrome/")) return "Google Chrome";
  if (agent.includes("Firefox/")) return "Mozilla Firefox";
  if (agent.includes("Safari/") && !agent.includes("Chrome/")) return "Safari";
  return "Web browser";
}

async function nextFrame() {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

async function performQuickCheck(onProgress: (progress: number, phase: string) => void): Promise<QuickCheckResult> {
  onProgress(8, "Checking connection latency");
  const latencyReadings: number[] = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const started = performance.now();
    const response = await fetch(`${apiBaseUrl}/health?quick=${Date.now()}-${attempt}`, { cache: "no-store" });
    if (!response.ok) throw new Error("The SysWatch service is unavailable.");
    latencyReadings.push(performance.now() - started);
    onProgress(18 + attempt * 9, "Checking connection latency");
  }

  onProgress(48, "Measuring browser responsiveness");
  const frameGaps: number[] = [];
  let previousFrame = performance.now();
  for (let frame = 0; frame < 8; frame += 1) {
    await nextFrame();
    const now = performance.now();
    frameGaps.push(now - previousFrame);
    previousFrame = now;
    onProgress(48 + frame * 3, "Measuring browser responsiveness");
  }

  onProgress(78, "Running a short browser compute test");
  await nextFrame();
  const computeStarted = performance.now();
  let checksum = 0;
  for (let index = 1; index <= 350_000; index += 1) checksum += Math.sqrt(index) * Math.sin(index % 360);
  const computeMs = performance.now() - computeStarted + Math.abs(checksum) * 0;
  onProgress(86, "Calculating your score");
  await nextFrame();

  const latencyMs = latencyReadings.reduce((total, value) => total + value, 0) / latencyReadings.length;
  const averageFrameGap = frameGaps.reduce((total, value) => total + value, 0) / frameGaps.length;
  const latencyScore = clampScore(105 - latencyMs * 0.7);
  const responsivenessScore = clampScore(112 - Math.max(0, averageFrameGap - 16.7) * 2.2);
  const computeScore = clampScore(112 - Math.max(0, computeMs - 12) * 1.6);
  const score = clampScore(latencyScore * 0.4 + responsivenessScore * 0.3 + computeScore * 0.3);
  const memoryNavigator = navigator as Navigator & { deviceMemory?: number };
  const recommendation = latencyMs > 120
    ? "The connection to SysWatch responded slowly. Close heavy downloads or check the network, then test again."
    : computeScore < 65
      ? "Browser compute was slower than expected. Close heavy tabs and background apps, then compare another run."
      : "This browser session responded well. Install SysWatch Monitor later for real CPU, RAM, disk, and uptime data.";

  onProgress(100, "Health check complete");
  return { score, latencyMs, responsivenessScore, computeScore, browser: browserLabel(), logicalProcessors: navigator.hardwareConcurrency || 0, deviceMemoryGb: memoryNavigator.deviceMemory ?? null, recommendation };
}

function Landing() {
  const [checkState, setCheckState] = useState<"idle" | "running" | "complete" | "error">("idle");
  const [checkProgress, setCheckProgress] = useState(0);
  const [checkPhase, setCheckPhase] = useState("Ready when you are");
  const [checkResult, setCheckResult] = useState<QuickCheckResult | null>(null);
  const [landingUser, setLandingUser] = useState<HumanUser | null>(null);
  const [landingAuthChecked, setLandingAuthChecked] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState("");

  async function refreshLandingAuth(): Promise<HumanUser | null> {
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/auth/status`, { cache: "no-store" });
      const auth = response.ok ? await response.json() as AuthStatus : null;
      const authenticatedUser = auth?.authenticated ? auth.user : null;
      setLandingUser(authenticatedUser);
      return authenticatedUser;
    } catch {
      setLandingUser(null);
      return null;
    } finally {
      setLandingAuthChecked(true);
    }
  }

  useEffect(() => {
    void refreshLandingAuth();
    const checkOnFocus = () => void refreshLandingAuth();
    window.addEventListener("focus", checkOnFocus);
    return () => window.removeEventListener("focus", checkOnFocus);
  }, []);

  async function saveQuickCheck(
    resultToSave: QuickCheckResult | null = checkResult,
    knownUser: HumanUser | null = landingUser,
  ) {
    if (!resultToSave) return;
    setSaveStatus("saving");
    setSaveError("");
    const currentUser = knownUser ?? await refreshLandingAuth();
    if (!currentUser) {
      setSaveStatus("error");
      setSaveError("Your session is no longer active. Sign in again to save this result.");
      return;
    }
    const response = await apiFetch(`${apiBaseUrl}/v1/health-checks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        score: resultToSave.score,
        latency_ms: resultToSave.latencyMs,
        responsiveness_score: resultToSave.responsivenessScore,
        compute_score: resultToSave.computeScore,
        browser: resultToSave.browser,
        logical_processors: resultToSave.logicalProcessors,
        device_memory_gb: resultToSave.deviceMemoryGb,
      }),
    });
    if (response.ok) {
      setSaveStatus("saved");
      return;
    }
    const error = await response.json().catch(() => null) as { detail?: string } | null;
    if (response.status === 401) await refreshLandingAuth();
    setSaveError(apiErrorMessage(error, "The result could not be saved. Please try again."));
    setSaveStatus("error");
  }

  async function runQuickCheck() {
    setCheckState("running");
    setCheckResult(null);
    setSaveStatus("idle");
    setSaveError("");
    setCheckProgress(8);
    setCheckPhase("Checking connection latency");

    try {
      const latencyReadings: number[] = [];
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const started = performance.now();
        const response = await fetch(`${apiBaseUrl}/health?quick=${Date.now()}-${attempt}`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Health endpoint unavailable");
        latencyReadings.push(performance.now() - started);
        setCheckProgress(18 + attempt * 9);
      }

      setCheckPhase("Measuring browser responsiveness");
      const frameGaps: number[] = [];
      let previousFrame = performance.now();
      for (let frame = 0; frame < 8; frame += 1) {
        await nextFrame();
        const now = performance.now();
        frameGaps.push(now - previousFrame);
        previousFrame = now;
        setCheckProgress(48 + frame * 3);
      }

      setCheckPhase("Running a short browser compute test");
      await nextFrame();
      const computeStarted = performance.now();
      let checksum = 0;
      for (let index = 1; index <= 350_000; index += 1) {
        checksum += Math.sqrt(index) * Math.sin(index % 360);
      }
      const computeMs = performance.now() - computeStarted + Math.abs(checksum) * 0;
      setCheckProgress(86);
      await nextFrame();

      const latencyMs = latencyReadings.reduce((total, value) => total + value, 0) / latencyReadings.length;
      const averageFrameGap = frameGaps.reduce((total, value) => total + value, 0) / frameGaps.length;
      const latencyScore = clampScore(105 - latencyMs * 0.7);
      const responsivenessScore = clampScore(112 - Math.max(0, averageFrameGap - 16.7) * 2.2);
      const computeScore = clampScore(112 - Math.max(0, computeMs - 12) * 1.6);
      const score = clampScore(latencyScore * 0.4 + responsivenessScore * 0.3 + computeScore * 0.3);
      const memoryNavigator = navigator as Navigator & { deviceMemory?: number };
      const recommendation = latencyMs > 120
        ? "The connection to SysWatch responded slowly. Close heavy downloads or check the network, then test again."
        : computeScore < 65
          ? "Browser compute was slower than expected. Close heavy tabs and background apps, then compare another run."
          : "This browser session responded well. Install SysWatch Monitor later for real CPU, RAM, disk, and uptime data.";

      setCheckPhase("Health check complete");
      setCheckProgress(100);
      const completedResult: QuickCheckResult = {
        score,
        latencyMs,
        responsivenessScore,
        computeScore,
        browser: browserLabel(),
        logicalProcessors: navigator.hardwareConcurrency || 0,
        deviceMemoryGb: memoryNavigator.deviceMemory ?? null,
        recommendation,
      };
      setCheckResult(completedResult);
      setCheckState("complete");
      const authenticatedUser = landingUser ?? await refreshLandingAuth();
      if (authenticatedUser) {
        void saveQuickCheck(completedResult, authenticatedUser);
      }
    } catch {
      setCheckPhase("The quick check could not reach the SysWatch service.");
      setCheckState("error");
    }
  }

  const scoreLabel = checkResult
    ? checkResult.score >= 85 ? "Excellent" : checkResult.score >= 70 ? "Good" : checkResult.score >= 50 ? "Fair" : "Needs attention"
    : "";

  return (
    <div className="landing-page">
      <header className="landing-header">
        <a href="#top" className="landing-logo-link" aria-label="SysWatch home"><BrandLogo /></a>
        <nav className="landing-nav" aria-label="Landing page navigation">
          <a href="#health-check">Health check</a>
          <a href="#full-monitoring">Full monitoring</a>
          <a href="/privacy">Privacy</a>
        </nav>
        <div className="landing-header-actions">
          <ThemeSwitch />
          {landingAuthChecked
            ? <a className="landing-header-cta" href="/dashboard">{landingUser ? "Back to dashboard" : "Sign in"} <span aria-hidden="true">→</span></a>
            : <span className="landing-header-cta landing-auth-loading" aria-label="Checking account">Checking account…</span>}
        </div>
      </header>

      <main id="top">
        <section className="quick-hero" id="health-check">
          <div className="quick-hero-copy">
            <p className="landing-eyebrow"><span /> Instant browser health check</p>
            <h1>How healthy is<br /><em>your computer?</em></h1>
            <p className="hero-lead">Run a quick performance and connection check in your browser. No account, installation, or terminal command required.</p>
            <div className="hero-trust" aria-label="Quick check qualities">
              <span><i>✓</i>No account required</span>
              <span><i>✓</i>Finishes in seconds</span>
              <span><i>✓</i>No files are scanned</span>
            </div>
          </div>

          <div className={`health-check-card ${checkState}`} aria-live="polite">
            <div className="health-check-topline"><span>Quick Health Check</span><small>Browser estimate</small></div>
            {checkState === "complete" && checkResult ? (
              <div className="health-result">
                <div className="health-score-ring" style={{ "--health-score": `${checkResult.score * 3.6}deg` } as CSSProperties}>
                  <div><strong>{checkResult.score}</strong><span>/ 100</span></div>
                </div>
                <div className="health-result-heading"><span>{scoreLabel}</span><h2>Your browser session looks {scoreLabel.toLowerCase()}.</h2></div>
                <div className="health-result-grid">
                  <article><span>API latency</span><strong>{checkResult.latencyMs.toFixed(0)} ms</strong><small>Connection to this SysWatch server</small></article>
                  <article><span>Responsiveness</span><strong>{checkResult.responsivenessScore}/100</strong><small>Browser frame timing estimate</small></article>
                  <article><span>Compute</span><strong>{checkResult.computeScore}/100</strong><small>Short JavaScript benchmark</small></article>
                </div>
                <div className="health-device-line"><span>{checkResult.browser}</span><span>{checkResult.logicalProcessors || "Unknown"} logical processors</span><span>{checkResult.deviceMemoryGb ? `~${checkResult.deviceMemoryGb} GB reported memory` : "Memory estimate unavailable"}</span></div>
                <p className="health-recommendation">{checkResult.recommendation}</p>
                <div className="health-result-actions">
                  <button type="button" onClick={() => void runQuickCheck()}>Test again</button>
                  {landingUser
                    ? saveStatus === "saved"
                      ? <a href="/dashboard">View saved result <span aria-hidden="true">→</span></a>
                      : <button className="save-health-result" type="button" disabled={saveStatus === "saving"} onClick={() => void saveQuickCheck()}>{saveStatus === "saving" ? "Saving…" : saveStatus === "error" ? "Try saving again" : "Save this result"}</button>
                    : landingAuthChecked
                      ? <a href="/dashboard">Sign in to save <span aria-hidden="true">→</span></a>
                      : <span className="result-auth-loading">Checking your account…</span>}
                </div>
                {saveError && <p className="health-save-error" role="alert">{saveError}</p>}
              </div>
            ) : (
              <div className="health-check-launcher">
                <button className="health-start-button" type="button" onClick={() => void runQuickCheck()} disabled={checkState === "running"} aria-label={checkState === "running" ? checkPhase : "Start quick health check"}>
                  <span className="health-start-ring" style={{ "--check-progress": `${checkProgress * 3.6}deg` } as CSSProperties}>
                    <span>{checkState === "running" ? `${checkProgress}%` : "START"}</span>
                  </span>
                </button>
                <strong>{checkPhase}</strong>
                <p>{checkState === "error" ? "Confirm the SysWatch server is running, then try again." : "Measures connection latency, browser responsiveness, and a short compute sample."}</p>
                {checkState === "error" && <button className="health-retry" type="button" onClick={() => void runQuickCheck()}>Try again</button>}
              </div>
            )}
            <p className="health-disclaimer">This is a browser estimate—not actual Windows CPU, RAM, disk, temperature, or process usage.</p>
          </div>
        </section>

        <section className="landing-section check-details-section" id="full-monitoring">
          <div className="section-heading">
            <p className="landing-eyebrow"><span /> Choose your level of insight</p>
            <h2>Start instantly. Go deeper only when you need to.</h2>
            <p>The public check gives a quick browser snapshot. Full Monitoring adds real Windows telemetry through a one-time agent installation.</p>
          </div>
          <div className="monitoring-choice-grid">
            <article className="choice-card quick"><span className="choice-tag">No installation</span><h3>Quick Health Check</h3><p>Useful for an immediate connection and browser-performance estimate.</p><ul><li>API latency</li><li>Browser responsiveness</li><li>Short compute benchmark</li><li>Basic browser/device information</li></ul><button type="button" onClick={() => { document.querySelector("#health-check")?.scrollIntoView({ behavior: "smooth" }); }}>Run free check</button></article>
            <article className="choice-card full"><span className="choice-tag">Full monitoring</span><h3>SysWatch Monitor</h3><p>Connect an owned Windows computer for actual, continuous system health data.</p><ul><li>Real CPU, RAM, and disk usage</li><li>Network totals and uptime</li><li>Alerts and seven-day history</li><li>Private owner-scoped dashboard</li></ul><a href="/dashboard">{landingUser ? "Back to dashboard" : "Create account or sign in"} <span aria-hidden="true">→</span></a></article>
          </div>
        </section>

        <section className="landing-section workflow-section" id="workflow">
          <div className="section-heading workflow-heading"><p className="landing-eyebrow"><span /> Simple by design</p><h2>One click now. Continuous insight when you are ready.</h2></div>
          <div className="workflow-track">
            <article><span className="step-number">1</span><div><small>Check</small><h3>Run without an account</h3><p>Start the public browser check and review a temporary score in seconds.</p></div></article>
            <span className="workflow-arrow" aria-hidden="true">→</span>
            <article><span className="step-number">2</span><div><small>Save</small><h3>Create your workspace</h3><p>Register only when you want saved results or an owned-device dashboard.</p></div></article>
            <span className="workflow-arrow" aria-hidden="true">→</span>
            <article><span className="step-number">3</span><div><small>Monitor</small><h3>Add a Windows computer</h3><p>Full Monitoring reports real system telemetry automatically after setup.</p></div></article>
          </div>
        </section>

        <section className="landing-section privacy-section" id="privacy">
          <div><p className="landing-eyebrow light"><span /> Honest and privacy-aware</p><h2>We tell you exactly what the browser can see.</h2><p>The quick check sends three small health requests to this SysWatch server and runs short calculations inside your current browser tab. It does not inspect files, running applications, passwords, or actual Windows resource usage.</p></div>
          <div className="privacy-points"><article><strong>Temporary by default</strong><span>Anonymous quick-check results are not saved.</span></article><article><strong>No hidden scanning</strong><span>Full device metrics require a separately installed monitor and user consent.</span></article><article><strong>Your devices stay private</strong><span>Signed-in dashboards are restricted to machines owned by that User.</span></article><div className="privacy-legal-links"><a href="/privacy">Privacy Notice</a><a href="/terms">Terms of Use</a></div></div>
        </section>
      </main>

      <footer className="landing-footer"><BrandLogo /><p>Quick browser checks and optional full Windows monitoring.</p><nav aria-label="Legal links"><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav><a href="/dashboard">{landingUser ? "Back to dashboard" : "Create account or sign in"} <span aria-hidden="true">→</span></a></footer>
    </div>
  );
}

function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const privacy = kind === "privacy";
  return <div className="legal-page">
    <header className="legal-header"><a href="/" aria-label="SysWatch home"><BrandLogo /></a><nav><a href="/">Home</a><a href={privacy ? "/terms" : "/privacy"}>{privacy ? "Terms" : "Privacy"}</a><a className="legal-dashboard-link" href="/dashboard">Dashboard <span aria-hidden="true">→</span></a></nav></header>
    <main className="legal-main">
      <section className="legal-hero"><p className="landing-eyebrow"><span /> Clear and human-readable</p><h1>{privacy ? "Privacy Notice" : "Terms of Use"}</h1><p>{privacy ? "What SysWatch measures, what stays on your computer, and how you control your data." : "The practical rules for using SysWatch as a computer-health guide."}</p><small>Last updated November 18, 2026</small></section>
      {privacy ? <div className="legal-content">
        <section><h2>Quick Health Check</h2><p>The public browser check sends three small requests to this SysWatch server and runs short responsiveness and compute estimates inside the open tab. It can see ordinary browser and device capability information. It cannot read actual Windows CPU or memory usage, files, passwords, running applications, or browsing history.</p><p>Anonymous results are temporary. A result is saved only when a signed-in user starts or saves a check in their workspace; only the latest 30 account results are kept, so you can see how the score changes over time.</p></section>
        <section><h2>Full Windows monitoring</h2><p>After an owner installs and links the Windows monitor, SysWatch receives CPU, memory, disk capacity and activity, network totals, uptime, operating-system information, monitor version, and timestamps. This provides actual system telemetry instead of a browser estimate.</p><p>Optional process diagnostics contain only process name, PID, CPU, and memory. They exclude command lines, file paths, window titles, usernames, and file contents. Optional reliability summaries contain limited provider, event ID, record ID, severity, channel, and time; full Windows event messages stay on the computer.</p></section>
        <section><h2>Ownership and access</h2><p>Every computer, health check, metric, alert, and report belongs to its signed-in owner. Owner checks are enforced by the API, not only by what the dashboard displays. Platform Administrator actions are recorded in an audit trail; passwords and monitor keys are never shown in the portal.</p></section>
        <section><h2>Retention and your controls</h2><p>Device telemetry and limited reliability events are retained for seven days under the current policy. Saved browser checks keep the latest 30 results. In the dashboard you can clear a computer's telemetry, unlink or remove a computer, update account details, or permanently delete a regular user account and its owned data.</p></section>
        <section><h2>Local-first status</h2><p>SysWatch is currently designed to run on the owner's computer or private network. A public deployment is blocked by a readiness gate until HTTPS, PostgreSQL, secure cookies, transactional email delivery, and the other listed safeguards are configured.</p></section>
      </div> : <div className="legal-content">
        <section><h2>Purpose</h2><p>SysWatch explains performance and reliability signals in simpler language. It is an informational monitoring aid, not an automatic repair tool, security product, professional diagnostic service, or guarantee that a computer is healthy.</p></section>
        <section><h2>Authorized use</h2><p>Connect only computers you own or are explicitly authorized to monitor. Do not use SysWatch to access another person's telemetry, evade access controls, overload the service, distribute harmful software, or violate applicable rules.</p></section>
        <section><h2>Accounts and monitor access</h2><p>You are responsible for protecting your password and access to linked computers. Device codes expire and may be used once. Remove a device or revoke its monitor key if the computer changes owner or access may have been exposed.</p></section>
        <section><h2>Availability and decisions</h2><p>Local hardware, browsers, operating-system permissions, sleep states, and network conditions can delay or omit readings. Use the underlying Windows tools or a qualified technician when making high-impact repair, security, or replacement decisions.</p></section>
        <section><h2>Data and deletion</h2><p>The Privacy Notice describes collected fields and retention. Regular users can delete their account and owned data from the dashboard. Platform Administrator accounts require an administrator-safe handover so the service cannot be left unmanaged.</p></section>
      </div>}
    </main>
    <footer className="legal-footer"><BrandLogo compact /><span>Plain-language computer health monitoring.</span><a href={privacy ? "/terms" : "/privacy"}>{privacy ? "Terms of Use" : "Privacy Notice"}</a></footer>
  </div>;
}

function LegacyAccessScreen({ setupRequired, setupTokenRequired, onAuthenticated }: { setupRequired: boolean; setupTokenRequired: boolean; onAuthenticated: (user: HumanUser) => void }) {
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [registering, setRegistering] = useState(false);
  const creatingAccount = setupRequired || registering;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    const endpoint = setupRequired ? "setup" : registering ? "register" : "login";
    const payload = setupRequired
      ? { username, display_name: displayName, password, role: "admin", setup_token: setupTokenRequired ? setupToken : null }
      : registering ? { username, display_name: displayName, password } : { username, password };
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(apiErrorMessage(body, "Access request failed."));
      }
      onAuthenticated((await response.json()) as HumanUser);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not connect to SysWatch.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="access-page">
      <a className="access-home-link" href="/" aria-label="Return to the SysWatch landing page"><BrandLogo /></a>
      <div className="access-layout">
        <section className="access-message">
          <p className="landing-eyebrow"><span /> Protected monitoring workspace</p>
          <h1>{setupRequired ? "Create the first administrator." : registering ? "Create your SysWatch account." : "Welcome back to SysWatch."}</h1>
          <p>{setupRequired
            ? "This one-time setup creates the Platform Administrator that manages the service."
            : registering
              ? "Create a personal workspace for your health checks and owned Windows computers."
              : "Sign in to view live machine health, history, alerts, and reports from your monitored environment."}</p>
          <div className="access-security-list">
            <span><i>✓</i>Passwords stored as salted hashes</span>
            <span><i>✓</i>HttpOnly 12-hour sessions</span>
            <span><i>✓</i>Private, owner-scoped device data</span>
          </div>
        </section>
        <section className="access-card" aria-labelledby="access-title">
          <div className="access-card-heading">
            <span className="access-lock" aria-hidden="true">⌁</span>
            <div><small>{setupRequired ? "First-time setup" : registering ? "Self-service registration" : "Secure access"}</small><h2 id="access-title">{setupRequired ? "Platform Administrator" : registering ? "Create account" : "Sign in"}</h2></div>
          </div>
          <form onSubmit={(event) => void submit(event)}>
            {creatingAccount && <label>Display name<input required minLength={2} autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder={setupRequired ? "System Administrator" : "Your name"} /></label>}
            {setupRequired && setupTokenRequired && <label>Deployment setup token<input required type="password" autoComplete="off" value={setupToken} onChange={(event) => setSetupToken(event.target.value)} placeholder="From the Render environment settings" /></label>}
            <label>Username<input required minLength={3} pattern={creatingAccount ? "[A-Za-z0-9._\\-]+" : undefined} title={creatingAccount ? "Letters, numbers, periods, underscores, and hyphens" : undefined} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Enter your username" /></label>
            <PasswordInput label="Password" minLength={creatingAccount ? 10 : undefined} autoComplete={creatingAccount ? "new-password" : "current-password"} value={password} onChange={setPassword} placeholder={creatingAccount ? "At least 10 characters" : "Enter your password"} />
            {error && <p className="access-error" role="alert">{error}</p>}
            <button type="submit" disabled={submitting}>{submitting ? "Please wait…" : setupRequired ? "Create Platform Administrator" : registering ? "Create my account" : "Sign in to dashboard"}<span aria-hidden="true">→</span></button>
          </form>
          {setupRequired ? <p className="access-help">Setup closes permanently after this account is created.</p> : <div className="access-mode-switch"><span>{registering ? "Already have an account?" : "New to SysWatch?"}</span><button type="button" onClick={() => { setRegistering((current) => !current); setError(""); setPassword(""); }}>{registering ? "Sign in" : "Create account"}</button></div>}
        </section>
      </div>
    </div>
  );
}

type AccessMode = "login" | "register" | "forgot" | "reset";

function AccessScreen({
  setupRequired,
  setupTokenRequired,
  resetToken,
  initialNotice,
  onAuthenticated,
  onResetComplete,
}: {
  setupRequired: boolean;
  setupTokenRequired: boolean;
  resetToken?: string | null;
  initialNotice?: string;
  onAuthenticated: (user: HumanUser) => void;
  onResetComplete?: () => void;
}) {
  const [mode, setMode] = useState<AccessMode>(resetToken ? "reset" : "login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice ?? "");
  const [submitting, setSubmitting] = useState(false);
  const creatingAccount = setupRequired || mode === "register";

  function changeMode(nextMode: AccessMode) {
    setMode(nextMode);
    setError("");
    setNotice("");
    setPassword("");
    setConfirmPassword("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    if (mode === "reset" && password !== confirmPassword) {
      setError("Passwords do not match.");
      setSubmitting(false);
      return;
    }
    const endpoint = setupRequired ? "setup" : mode === "register" ? "register" : mode === "forgot" ? "forgot-password" : mode === "reset" ? "reset-password" : "login";
    const payload = setupRequired
      ? { username, display_name: displayName, password, role: "admin", setup_token: setupTokenRequired ? setupToken : null }
      : mode === "register" ? { username, display_name: displayName, email, password }
        : mode === "forgot" ? { email }
          : mode === "reset" ? { token: resetToken, new_password: password }
            : { username, password };
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(apiErrorMessage(body, "Access request failed."));
      }
      if (mode === "forgot") {
        const body = (await response.json()) as { message: string };
        setNotice(`${body.message}. For local development, open server/data/email-outbox.log.`);
      } else if (mode === "reset") {
        await response.json();
        onResetComplete?.();
        setMode("login");
        setNotice("Password changed. Sign in with your new password.");
        setPassword("");
        setConfirmPassword("");
      } else {
        onAuthenticated((await response.json()) as HumanUser);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not connect to SysWatch.");
    } finally {
      setSubmitting(false);
    }
  }

  const title = setupRequired ? "Create the first administrator." : mode === "register" ? "Create your SysWatch account." : mode === "forgot" ? "Recover your account." : mode === "reset" ? "Choose a new password." : "Welcome back to SysWatch.";
  const cardTitle = setupRequired ? "Platform Administrator" : mode === "register" ? "Create account" : mode === "forgot" ? "Forgot password" : mode === "reset" ? "Reset password" : "Sign in";
  const description = setupRequired
    ? "This one-time setup creates the Platform Administrator that manages the service."
    : mode === "register" ? "Create a personal workspace for your health checks and owned Windows computers."
      : mode === "forgot" ? "Enter your recovery email and SysWatch will create a secure, time-limited reset link."
        : mode === "reset" ? "Your reset link is ready. Use a strong password that you do not reuse elsewhere."
          : "Sign in to view live machine health, history, alerts, and reports from your monitored environment.";

  return (
    <div className="access-page">
      <a className="access-home-link" href="/" aria-label="Return to the SysWatch landing page"><BrandLogo /></a>
      <div className="access-layout">
        <section className="access-message">
          <p className="landing-eyebrow"><span /> Protected monitoring workspace</p>
          <h1>{title}</h1>
          <p>{description}</p>
          <div className="access-security-list">
            <span><i>✓</i>Passwords stored as salted hashes</span>
            <span><i>✓</i>Time-limited recovery links</span>
            <span><i>✓</i>Private, owner-scoped device data</span>
          </div>
        </section>
        <section className="access-card" aria-labelledby="access-title">
          <div className="access-card-heading">
            <span className="access-lock" aria-hidden="true">⌁</span>
            <div><small>{setupRequired ? "First-time setup" : mode === "register" ? "Self-service registration" : mode === "forgot" ? "Account recovery" : mode === "reset" ? "Secure reset" : "Secure access"}</small><h2 id="access-title">{cardTitle}</h2></div>
          </div>
          <form onSubmit={(event) => void submit(event)}>
            {creatingAccount && <label>Display name<input required minLength={2} autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder={setupRequired ? "System Administrator" : "Your name"} /></label>}
            {setupRequired && setupTokenRequired && <label>Deployment setup token<input required type="password" autoComplete="off" value={setupToken} onChange={(event) => setSetupToken(event.target.value)} placeholder="From the environment settings" /></label>}
            {mode === "register" && <label>Email address<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>}
            {mode === "forgot" && <label>Recovery email<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>}
            {mode !== "forgot" && mode !== "reset" && <label>Username<input required minLength={3} pattern={creatingAccount ? "[A-Za-z0-9._\\-]+" : undefined} title={creatingAccount ? "Letters, numbers, periods, underscores, and hyphens" : undefined} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Enter your username" /></label>}
            {mode !== "forgot" && <PasswordInput label={mode === "reset" ? "New password" : "Password"} minLength={creatingAccount || mode === "reset" ? 10 : undefined} autoComplete={creatingAccount || mode === "reset" ? "new-password" : "current-password"} value={password} onChange={setPassword} placeholder={creatingAccount || mode === "reset" ? "At least 10 characters" : "Enter your password"} />}
            {mode === "reset" && <PasswordInput label="Confirm new password" minLength={10} autoComplete="new-password" value={confirmPassword} onChange={setConfirmPassword} placeholder="Enter the new password again" />}
            {error && <p className="access-error" role="alert">{error}</p>}
            {notice && <p className="access-success" role="status">{notice}</p>}
            <button type="submit" disabled={submitting}>{submitting ? "Please wait…" : setupRequired ? "Create Platform Administrator" : mode === "register" ? "Create my account" : mode === "forgot" ? "Send reset link" : mode === "reset" ? "Save new password" : "Sign in to dashboard"}<span aria-hidden="true">→</span></button>
          </form>
          {setupRequired ? <p className="access-help">Setup closes permanently after this account is created.</p> : mode === "reset" ? null : <div className="access-mode-switch"><span>{mode === "register" ? "Already have an account?" : mode === "forgot" ? "Remembered your password?" : "New to SysWatch?"}</span><button type="button" onClick={() => changeMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "Create account" : "Sign in"}</button>{mode === "login" && <button className="forgot-link" type="button" onClick={() => changeMode("forgot")}>Forgot password?</button>}</div>}
        </section>
      </div>
    </div>
  );
}

function DashboardAccess() {
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [loadError, setLoadError] = useState("");
  const [accessNotice, setAccessNotice] = useState("");
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.search).get("reset_token"));
  const verificationStarted = useRef(false);

  async function loadAuth() {
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/auth/status`, { cache: "no-store" });
      if (!response.ok) throw new Error("Authentication service is unavailable.");
      setAuth((await response.json()) as AuthStatus);
      setLoadError("");
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : "Could not connect to SysWatch.");
    }
  }

  useEffect(() => {
    if (verificationStarted.current) return;
    verificationStarted.current = true;
    const verifyToken = new URLSearchParams(window.location.search).get("verify_token");
    const start = async () => {
      if (verifyToken) {
        const url = new URL(window.location.href);
        url.searchParams.delete("verify_token");
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
        try {
          const response = await apiFetch(`${apiBaseUrl}/v1/auth/verify-email`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: verifyToken }),
          });
          if (!response.ok) {
            const body = await response.json().catch(() => null);
            throw new Error(apiErrorMessage(body, "Verification failed."));
          }
          setAccessNotice("Email address verified. You can now sign in.");
        } catch (reason) {
          setAccessNotice(reason instanceof Error ? reason.message : "Verification failed.");
        }
      }
      await loadAuth();
    };
    void start();
  }, []);

  if (loadError) return <div className="access-loading"><BrandLogo /><strong>SysWatch could not start</strong><span>{loadError}</span><button type="button" onClick={() => void loadAuth()}>Try again</button></div>;
  if (auth === null) return <div className="access-loading"><BrandLogo /><span className="access-spinner" /><strong>Checking secure access</strong></div>;
  if (resetToken || !auth.authenticated || !auth.user) return <AccessScreen setupRequired={auth.setup_required} setupTokenRequired={auth.setup_token_required} resetToken={resetToken} initialNotice={accessNotice} onResetComplete={() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("reset_token");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    setResetToken(null);
    setAuth({ setup_required: false, setup_token_required: false, authenticated: false, user: null });
  }} onAuthenticated={(user) => setAuth({ setup_required: false, setup_token_required: false, authenticated: true, user })} />;

  async function logoutUser() {
    await apiFetch(`${apiBaseUrl}/v1/auth/logout`, { method: "POST" });
    setAuth({ setup_required: false, setup_token_required: false, authenticated: false, user: null });
  }

  return <Dashboard user={auth.user} onLogout={logoutUser} onUserUpdated={(user) => setAuth({ ...auth, user })} />;
}

function App() {
  const path = window.location.pathname;
  const isDashboard = path === "/dashboard" || path.startsWith("/dashboard/");
  const legalKind = path === "/privacy" ? "privacy" : path === "/terms" ? "terms" : null;

  useEffect(() => {
    document.title = legalKind === "privacy" ? "Privacy Notice - SysWatch" : legalKind === "terms" ? "Terms of Use - SysWatch" : isDashboard ? "SysWatch - System Monitoring Dashboard" : "SysWatch - Quick Computer Health Check";
    const description = document.querySelector('meta[name="description"]');
    description?.setAttribute(
      "content",
      legalKind === "privacy" ? "Learn what SysWatch measures, retains, and keeps private." : legalKind === "terms" ? "Terms for authorized and responsible use of SysWatch." : isDashboard
        ? "Live SysWatch system monitoring and performance dashboard"
        : "Run a free browser health check, then optionally connect Windows computers for private full monitoring.",
    );
  }, [isDashboard, legalKind]);

  return legalKind ? <LegalPage kind={legalKind} /> : isDashboard ? <DashboardAccess /> : <Landing />;
}

export default App;
