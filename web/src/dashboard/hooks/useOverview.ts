// Overview summaries: health score, attention list, computer grid, setup checklist, troubleshooting guide.
import { useState } from "react";
import { formatBytes } from "../../lib/format";
import { TroubleshootingIssue, assessDeviceHealth, buildTroubleshootingGuide } from "../../lib/insights";
import { MetricSample } from "../../types";
import { type DashboardProps } from "../useDashboard";
import { type AccountSettingsState } from "./useAccountSettings";
import { type AlertsState } from "./useAlerts";
import { type ComputerHistoryState } from "./useComputerHistory";
import { type CoreDataState } from "./useCoreData";
import { type HealthChecksState } from "./useHealthChecks";

export function useOverview({ healthChecks, latestHealthCheck, machines, notificationPreferences, reliabilityEvents, sample, selectedMachine, servicesConnected, unresolvedAlerts, user }: Pick<DashboardProps, "user"> & Pick<AlertsState, "unresolvedAlerts"> & Pick<CoreDataState, "machines" | "selectedMachine" | "servicesConnected"> & Pick<ComputerHistoryState, "reliabilityEvents" | "sample"> & Pick<HealthChecksState, "healthChecks" | "latestHealthCheck"> & Pick<AccountSettingsState, "notificationPreferences">) {
  const [troubleshootingIssue, setTroubleshootingIssue] = useState<TroubleshootingIssue | null>(null);

  const [onboardingExpanded, setOnboardingExpanded] = useState(() => {
    try {
      return window.localStorage.getItem(`syswatch-onboarding-${user.id}`) !== "collapsed";
    } catch {
      return true;
    }
  });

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

  const troubleshootingGuide = troubleshootingIssue ? buildTroubleshootingGuide(troubleshootingIssue, sample, selectedMachine?.status, reliabilityEvents, latestHealthCheck) : null;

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

  return {
    troubleshootingIssue,
    setTroubleshootingIssue,
    onboardingExpanded,
    setOnboardingExpanded,
    selectedMachineAlerts,
    deviceHealth,
    machineName,
    attentionAlerts,
    insightLevel,
    healthMeters,
    problemInsights,
    troubleshootingGuide,
    fleet,
    fleetCounts,
    onboardingSteps,
    onboardingCompletedCount,
    onboardingComplete,
    showOnboarding,
    collapseOnboarding,
  };
}

export type OverviewState = ReturnType<typeof useOverview>;
