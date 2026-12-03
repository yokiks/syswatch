// All signed-in dashboard state: data loading, polling, and actions.
// Pages receive the returned object as `d` and take only what they need.
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Icon, IconName } from "../components/ui";
import { useInstallPrompt } from "../installPrompt";
import { apiBaseUrl, apiErrorMessage, apiFetch } from "../lib/api";
import { compareToBaseline, formatBytes, formatRate } from "../lib/format";
import { TroubleshootingIssue, assessDeviceHealth, buildTroubleshootingGuide, explainAlert, explainReliabilityEvent, getAlertMetricDetails } from "../lib/insights";
import { performQuickCheck } from "../lib/quickCheck";
import { DashboardPage, dashboardPages, pageFromHash } from "../navigation";
import { AgentRelease, AlertContext, AlertItem, AlertRule, AuditLog, BackupSummary, DailySummary, DeviceLinkRequest, DriveMetric, HealthResponse, HumanUser, MachineBaseline, MachineSummary, MaintenanceStatus, MetricSample, MonitoringCoverage, NotificationPreferences, PlatformOverview, PublicReadiness, QuickCheckResult, ReliabilityEvent, SavedHealthCheck, ServiceState } from "../types";

export type DashboardProps = { user: HumanUser; onLogout: () => Promise<void>; onUserUpdated: (user: HumanUser) => void };

export function useDashboard({ user, onLogout, onUserUpdated }: DashboardProps) {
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

  return {
    user,
    onLogout,
    onUserUpdated,
    agentServerUrl,
    serviceState,
    setServiceState,
    machines,
    setMachines,
    canInstallApp,
    installApp,
    serverUnreachable,
    setServerUnreachable,
    selectedMachineId,
    setSelectedMachineId,
    historyRange,
    setHistoryRange,
    history,
    setHistory,
    historyLoading,
    setHistoryLoading,
    monitoringCoverage,
    setMonitoringCoverage,
    dailySummary,
    setDailySummary,
    dailySummaryLoading,
    setDailySummaryLoading,
    baseline,
    setBaseline,
    baselineRange,
    setBaselineRange,
    baselineLoading,
    setBaselineLoading,
    reliabilityEvents,
    setReliabilityEvents,
    reliabilityRange,
    setReliabilityRange,
    reliabilityLoading,
    setReliabilityLoading,
    alertRules,
    setAlertRules,
    editedRuleIds,
    ruleNotices,
    setRuleNotices,
    alerts,
    setAlerts,
    selectedAlertContextId,
    setSelectedAlertContextId,
    alertContext,
    setAlertContext,
    alertContextLoading,
    setAlertContextLoading,
    alertContextError,
    setAlertContextError,
    alertStatusFilter,
    setAlertStatusFilter,
    alertSeverityFilter,
    setAlertSeverityFilter,
    alertMachineFilter,
    setAlertMachineFilter,
    visibleAlertCount,
    setVisibleAlertCount,
    alertsLoaded,
    setAlertsLoaded,
    notificationPreferences,
    setNotificationPreferences,
    notificationSaving,
    setNotificationSaving,
    seenAlertIds,
    notificationsInitialized,
    reportHours,
    setReportHours,
    reportDownload,
    setReportDownload,
    reportNotice,
    setReportNotice,
    reportPreview,
    setReportPreview,
    reportPreviewLoading,
    setReportPreviewLoading,
    users,
    setUsers,
    platformOverview,
    setPlatformOverview,
    maintenanceStatus,
    setMaintenanceStatus,
    publicReadiness,
    setPublicReadiness,
    maintenanceBusy,
    setMaintenanceBusy,
    auditLogs,
    setAuditLogs,
    userSearch,
    setUserSearch,
    deviceLink,
    setDeviceLink,
    agentRelease,
    setAgentRelease,
    adminNotice,
    setAdminNotice,
    editingMachineId,
    setEditingMachineId,
    machineNameDraft,
    setMachineNameDraft,
    machineSaving,
    setMachineSaving,
    machineNotice,
    setMachineNotice,
    newUser,
    setNewUser,
    healthChecks,
    setHealthChecks,
    dashboardCheckOpen,
    setDashboardCheckOpen,
    dashboardCheckState,
    setDashboardCheckState,
    dashboardCheckProgress,
    setDashboardCheckProgress,
    dashboardCheckPhase,
    setDashboardCheckPhase,
    dashboardCheckResult,
    setDashboardCheckResult,
    dashboardCheckError,
    setDashboardCheckError,
    troubleshootingIssue,
    setTroubleshootingIssue,
    profileName,
    setProfileName,
    recoveryEmail,
    setRecoveryEmail,
    emailSubmitting,
    setEmailSubmitting,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    deletePassword,
    setDeletePassword,
    deleteConfirmation,
    setDeleteConfirmation,
    deleteSubmitting,
    setDeleteSubmitting,
    accountNotice,
    setAccountNotice,
    initialDataLoaded,
    setInitialDataLoaded,
    onboardingExpanded,
    setOnboardingExpanded,
    isAdmin,
    checkHealth,
    checkMachines,
    checkAlerts,
    refreshAll,
    checkAgentRelease,
    checkNotificationPreferences,
    checkHealthChecks,
    runDashboardQuickCheck,
    checkAdminPortal,
    page,
    setPage,
    hashTarget,
    setHashTarget,
    activePage,
    selectedMachine,
    sample,
    onlineMachines,
    servicesConnected,
    unresolvedAlerts,
    weekAgo,
    resolvedThisWeek,
    alertStats,
    filteredAlerts,
    visibleAlerts,
    selectedMachineAlerts,
    deviceHealth,
    machineName,
    attentionAlerts,
    insightLevel,
    healthMeters,
    problemInsights,
    topCpuProcesses,
    topMemoryProcesses,
    visibleDrives,
    latestHealthCheck,
    healthScoreChange,
    troubleshootingGuide,
    reliabilityCounts,
    reliabilityOther,
    reliabilityShutdowns,
    reliabilityVerdict,
    reliabilityBucketHours,
    reliabilityBucketCount,
    reliabilityTimelineEnd,
    reliabilityTimeline,
    reliabilityTimelineMax,
    baselineComparisons,
    fleet,
    fleetCounts,
    onboardingSteps,
    onboardingCompletedCount,
    onboardingComplete,
    normalizedUserSearch,
    filteredUsers,
    acknowledge,
    showOnboarding,
    collapseOnboarding,
    openAlertContext,
    editRule,
    saveRule,
    downloadPerformanceReport,
    generateEnrollmentToken,
    createHumanUser,
    toggleUserActive,
    createVerifiedBackup,
    runRetentionCleanup,
    revokeMachine,
    beginMachineRename,
    saveMachineName,
    removeMachine,
    clearMachineHistory,
    saveProfile,
    submitPasswordChange,
    saveRecoveryEmail,
    resendEmailVerification,
    sendWeeklySummaryNow,
    saveNotificationPreferences,
    submitAccountDeletion,
    showPage,
    navLink,
  };
}

export type DashboardState = ReturnType<typeof useDashboard>;
