// Alerts and alert rules: loading, filters, acknowledging, incident context, browser notifications.
import { useEffect, useRef, useState } from "react";
import { apiBaseUrl, apiErrorMessage, apiFetch } from "../../lib/api";
import { explainAlert, getAlertMetricDetails } from "../../lib/insights";
import { AlertContext, AlertItem, AlertRule } from "../../types";
import { type AccountSettingsState } from "./useAccountSettings";
import { type CoreDataState } from "./useCoreData";

export function useAlerts({ notificationPreferences, setSelectedMachineId }: Pick<AccountSettingsState, "notificationPreferences"> & Pick<CoreDataState, "setSelectedMachineId">) {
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

  const seenAlertIds = useRef<Set<number>>(new Set());

  const notificationsInitialized = useRef(false);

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

  async function acknowledge(alertId: number) {
    const response = await apiFetch(`${apiBaseUrl}/v1/alerts/${alertId}/acknowledge`, { method: "POST" });
    if (response.ok) await checkAlerts();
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

  return {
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
    seenAlertIds,
    notificationsInitialized,
    checkAlerts,
    unresolvedAlerts,
    weekAgo,
    resolvedThisWeek,
    alertStats,
    filteredAlerts,
    visibleAlerts,
    acknowledge,
    openAlertContext,
    editRule,
    saveRule,
  };
}

export type AlertsState = ReturnType<typeof useAlerts>;
