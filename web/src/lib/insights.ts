// Turning raw readings into plain-language explanations and advice.
import { AlertContext, AlertItem, MachineSummary, MetricSample, ReliabilityEvent, SavedHealthCheck } from "../types";
import { formatBytes, formatDuration, formatProcessMemory, formatRate } from "./format";

export const alertMetricDetails: Record<string, { label: string; unit: string; maximum: number }> = {
  cpu_percent: { label: "CPU utilization", unit: "%", maximum: 100 },
  ram_percent: { label: "Memory utilization", unit: "%", maximum: 100 },
  disk_percent: { label: "Storage occupied", unit: "%", maximum: 100 },
  agent_offline_seconds: { label: "Monitor offline", unit: "seconds", maximum: 86_400 },
  disk_activity_mib_per_second: { label: "Disk activity", unit: "MiB/s", maximum: 100_000 },
  network_activity_mib_per_second: { label: "Network activity", unit: "MiB/s", maximum: 100_000 },
};

export function getAlertMetricDetails(metric: string) {
  return alertMetricDetails[metric] ?? { label: metric, unit: "", maximum: 1_000_000 };
}

export function formatAlertValue(metric: string, value: number) {
  if (metric === "agent_offline_seconds") return formatDuration(value);
  const details = getAlertMetricDetails(metric);
  return `${value.toFixed(1)}${details.unit === "%" ? "%" : ` ${details.unit}`}`;
}

export function agentCompatibilityLabel(status: MachineSummary["agent_compatibility"]) {
  if (status === "current") return "Current";
  if (status === "update_available") return "Update available";
  if (status === "unsupported") return "Unsupported";
  return "Waiting for version";
}

export function explainAlert(metric: string) {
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

export function incidentSnapshots(context: AlertContext) {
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

export function leadingIncidentProcess(alert: AlertItem, sample: MetricSample) {
  if (!sample.top_processes.length) return null;
  if (alert.metric === "cpu_percent") return [...sample.top_processes].sort((left, right) => right.cpu_percent - left.cpu_percent)[0];
  if (alert.metric === "ram_percent") return [...sample.top_processes].sort((left, right) => right.memory_bytes - left.memory_bytes)[0];
  return null;
}

export type DeviceHealthLevel = "healthy" | "attention" | "critical" | "unavailable";

export type DeviceHealthInsight = {
  metric: string;
  level: Exclude<DeviceHealthLevel, "unavailable">;
  title: string;
  explanation: string;
  recommendation: string;
};

export type DeviceHealthAssessment = {
  score: number | null;
  level: DeviceHealthLevel;
  label: string;
  summary: string;
  insights: DeviceHealthInsight[];
};

export function explainReliabilityEvent(event: ReliabilityEvent) {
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

export type TroubleshootingIssue = "slow" | "memory" | "storage" | "internet" | "crashes";

export type TroubleshootingStep = { state: "normal" | "review" | "next"; title: string; evidence: string; action: string };

export function buildTroubleshootingGuide(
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

export function assessDeviceHealth(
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

// ----- Health checks page -----

export function healthRating(score: number): { label: string; tone: "good" | "fair" | "poor" } {
  if (score >= 85) return { label: "Excellent", tone: "good" };
  if (score >= 70) return { label: "Good", tone: "good" };
  if (score >= 50) return { label: "Fair", tone: "fair" };
  return { label: "Needs attention", tone: "poor" };
}

export function connectionRating(latencyMs: number): { label: string; tone: "good" | "fair" | "poor" } {
  if (latencyMs <= 50) return { label: "Fast", tone: "good" };
  if (latencyMs <= 120) return { label: "OK", tone: "fair" };
  return { label: "Slow", tone: "poor" };
}

export function healthCheckAdvice(check: SavedHealthCheck): string {
  if (check.latency_ms > 120) return "The connection to SysWatch was slow. Pause large downloads or check the network, then test again.";
  if (check.responsiveness_score < 65) return "The page was slow to respond. Close tabs or apps you are not using, then test again.";
  if (check.compute_score < 65) return "Calculations ran slower than expected. Close heavy tabs and background apps, then compare another check.";
  return "This browser session responded well. For real CPU, memory and disk readings, connect the computer with SysWatch Monitor.";
}
