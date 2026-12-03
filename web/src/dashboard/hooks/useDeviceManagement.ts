// Connecting, renaming, revoking, clearing, and removing computers.
import { useEffect, useState } from "react";
import { apiBaseUrl, apiErrorMessage, apiFetch } from "../../lib/api";
import { AgentRelease, DailySummary, DeviceLinkRequest, MachineSummary } from "../../types";
import { type AlertsState } from "./useAlerts";
import { type ComputerHistoryState } from "./useComputerHistory";
import { type CoreDataState } from "./useCoreData";
import { type PlatformAdminState } from "./usePlatformAdmin";

export function useDeviceManagement({ alertMachineFilter, checkAlerts, checkMachines, selectedMachineId, setAdminNotice, setAlertMachineFilter, setBaseline, setDailySummary, setHistory, setMonitoringCoverage, setReliabilityEvents }: Pick<PlatformAdminState, "setAdminNotice"> & Pick<CoreDataState, "checkMachines" | "selectedMachineId"> & Pick<AlertsState, "alertMachineFilter" | "checkAlerts" | "setAlertMachineFilter"> & Pick<ComputerHistoryState, "setBaseline" | "setDailySummary" | "setHistory" | "setMonitoringCoverage" | "setReliabilityEvents">) {
  const [deviceLink, setDeviceLink] = useState<DeviceLinkRequest | null>(null);

  const [agentRelease, setAgentRelease] = useState<AgentRelease | null>(null);

  const [editingMachineId, setEditingMachineId] = useState<string | null>(null);

  const [machineNameDraft, setMachineNameDraft] = useState("");

  const [machineSaving, setMachineSaving] = useState(false);

  const [machineNotice, setMachineNotice] = useState("");

  async function checkAgentRelease() {
    const response = await apiFetch(`${apiBaseUrl}/v1/agent/release`);
    if (response.ok) setAgentRelease((await response.json()) as AgentRelease);
  }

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

  async function generateEnrollmentToken() {
    const response = await apiFetch(`${apiBaseUrl}/v1/agent/enrollment-tokens`, { method: "POST" });
    if (response.ok) {
      const data = (await response.json()) as { device_code: string; request_id: number; expires_at: string };
      setDeviceLink({ ...data, status: "pending" });
      setAdminNotice("Device code generated. It expires in 15 minutes and works once.");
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

  return {
    deviceLink,
    setDeviceLink,
    agentRelease,
    setAgentRelease,
    editingMachineId,
    setEditingMachineId,
    machineNameDraft,
    setMachineNameDraft,
    machineSaving,
    setMachineSaving,
    machineNotice,
    setMachineNotice,
    checkAgentRelease,
    generateEnrollmentToken,
    revokeMachine,
    beginMachineRename,
    saveMachineName,
    removeMachine,
    clearMachineHistory,
  };
}

export type DeviceManagementState = ReturnType<typeof useDeviceManagement>;
