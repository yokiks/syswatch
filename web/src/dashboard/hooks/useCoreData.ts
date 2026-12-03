// Server status, the list of computers, and which one is selected.
import { useState } from "react";
import { useInstallPrompt } from "../../installPrompt";
import { apiBaseUrl, apiFetch } from "../../lib/api";
import { HealthResponse, MachineSummary, ServiceState } from "../../types";
import { type DashboardProps } from "../useDashboard";

export function useCoreData({ user }: Pick<DashboardProps, "user">) {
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

  const [initialDataLoaded, setInitialDataLoaded] = useState(false);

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

  const selectedMachine = machines.find((machine) => machine.machine_id === selectedMachineId) ?? machines[0];

  const onlineMachines = machines.filter((machine) => machine.status === "online").length;

  const servicesConnected = serviceState.kind === "connected";

  return {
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
    initialDataLoaded,
    setInitialDataLoaded,
    isAdmin,
    checkHealth,
    checkMachines,
    selectedMachine,
    onlineMachines,
    servicesConnected,
  };
}

export type CoreDataState = ReturnType<typeof useCoreData>;
