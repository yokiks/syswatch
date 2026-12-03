// History, coverage, recap, baseline, and reliability data for the selected computer.
import { useEffect, useState } from "react";
import { apiBaseUrl, apiFetch } from "../../lib/api";
import { compareToBaseline, formatRate } from "../../lib/format";
import { explainReliabilityEvent } from "../../lib/insights";
import { DailySummary, DriveMetric, MachineBaseline, MetricSample, MonitoringCoverage, ReliabilityEvent } from "../../types";
import { type CoreDataState } from "./useCoreData";

export function useComputerHistory({ selectedMachine, selectedMachineId }: Pick<CoreDataState, "selectedMachine" | "selectedMachineId">) {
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

  const topCpuProcesses = [...(sample?.top_processes ?? [])].sort((left, right) => right.cpu_percent - left.cpu_percent).slice(0, 5);

  const topMemoryProcesses = [...(sample?.top_processes ?? [])].sort((left, right) => right.memory_bytes - left.memory_bytes).slice(0, 5);

  const visibleDrives: DriveMetric[] = sample?.drives.length ? sample.drives : sample ? [{ mountpoint: "System drive", total_bytes: sample.disk_total_bytes, used_bytes: sample.disk_used_bytes, percent: sample.disk_percent }] : [];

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

  return {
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
    sample,
    topCpuProcesses,
    topMemoryProcesses,
    visibleDrives,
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
  };
}

export type ComputerHistoryState = ReturnType<typeof useComputerHistory>;
