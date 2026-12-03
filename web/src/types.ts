// Shapes of the data the SysWatch API returns.

export type HealthResponse = {
  status: "healthy" | "unhealthy";
  service: string;
  version: string;
  database: "connected" | "unavailable";
};

export type MetricSample = {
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

export type ProcessMetric = {
  pid: number;
  name: string;
  cpu_percent: number;
  memory_percent: number;
  memory_bytes: number;
};

export type DriveMetric = {
  mountpoint: string;
  total_bytes: number;
  used_bytes: number;
  percent: number;
};

export type ReliabilityEvent = {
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

export type BaselineMetric = { average: number; median: number; p90: number };

export type MachineBaseline = {
  machine_id: string;
  hours: 24 | 168;
  sample_count: number;
  ready: boolean;
  cpu_percent: BaselineMetric | null;
  ram_percent: BaselineMetric | null;
  disk_activity_bytes_per_second: BaselineMetric | null;
  network_activity_bytes_per_second: BaselineMetric | null;
};

export type MonitoringCoverage = {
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

export type DailySummary = {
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

export type MachineSummary = {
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

export type AlertRule = {
  id: number;
  name: string;
  metric: string;
  threshold: number;
  minimum_duration_seconds: number;
  severity: "warning" | "critical";
  enabled: boolean;
};

export type AlertItem = {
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

export type AlertContext = {
  alert: AlertItem;
  samples: MetricSample[];
  reliability_events: ReliabilityEvent[];
  window_start: string;
  window_end: string;
};

export type NotificationPreferences = {
  browser_notifications_enabled: boolean;
  notify_critical: boolean;
  notify_warning: boolean;
  email_alerts_enabled: boolean;
  weekly_summary_enabled: boolean;
  updated_at?: string | null;
};

export type HumanUser = {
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

export type AuthStatus = {
  setup_required: boolean;
  setup_token_required: boolean;
  authenticated: boolean;
  user: HumanUser | null;
};

export type DeviceLinkRequest = {
  device_code: string;
  request_id: number;
  expires_at: string;
  status: "pending" | "connected" | "expired";
};

export type AgentRelease = {
  recommended_version: string;
  minimum_supported_version: string;
  download_url: string;
  download_available: boolean;
  automatic_updates: boolean;
};

export type PlatformOverview = {
  total_users: number;
  active_users: number;
  total_devices: number;
  online_devices: number;
  metric_samples: number;
  health_checks: number;
};

export type BackupSummary = {
  filename: string;
  size_bytes: number;
  created_at: string;
};

export type MaintenanceStatus = {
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

export type PublicReadiness = {
  ready: boolean;
  public_deployment_enabled: boolean;
  checks: { key: string; label: string; passed: boolean; detail: string }[];
};

export type AuditLog = {
  id: number;
  actor_username: string;
  action: string;
  target_type: string;
  target_id: string | null;
  details: string | null;
  created_at: string;
};

export type QuickCheckResult = {
  score: number;
  latencyMs: number;
  responsivenessScore: number;
  computeScore: number;
  browser: string;
  logicalProcessors: number;
  deviceMemoryGb: number | null;
  recommendation: string;
};

export type SavedHealthCheck = Omit<QuickCheckResult, "recommendation" | "latencyMs" | "responsivenessScore" | "computeScore" | "logicalProcessors" | "deviceMemoryGb"> & {
  id: number;
  latency_ms: number;
  responsiveness_score: number;
  compute_score: number;
  logical_processors: number;
  device_memory_gb: number | null;
  created_at: string;
};

export type ServiceState =
  | { kind: "loading" }
  | { kind: "connected"; health: HealthResponse }
  | { kind: "error"; message: string };
