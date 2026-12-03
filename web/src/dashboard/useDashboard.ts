// Signed-in dashboard state, composed from one hook per feature (see ./hooks).
// The hooks run in a fixed order; each receives only what it needs from earlier ones.
// This file also owns the refresh loop that keeps every feature up to date.
import { useEffect } from "react";
import type { HumanUser } from "../types";
import { useCoreData } from "./hooks/useCoreData";
import { usePageNavigation } from "./hooks/usePageNavigation";
import { useAccountSettings } from "./hooks/useAccountSettings";
import { useHealthChecks } from "./hooks/useHealthChecks";
import { useAlerts } from "./hooks/useAlerts";
import { useComputerHistory } from "./hooks/useComputerHistory";
import { useReports } from "./hooks/useReports";
import { usePlatformAdmin } from "./hooks/usePlatformAdmin";
import { useDeviceManagement } from "./hooks/useDeviceManagement";
import { useOverview } from "./hooks/useOverview";

export type DashboardProps = { user: HumanUser; onLogout: () => Promise<void>; onUserUpdated: (user: HumanUser) => void };

export function useDashboard(props: DashboardProps) {
  const { user, onLogout, onUserUpdated } = props;
  const core = useCoreData({ user });
  const navigation = usePageNavigation({ isAdmin: core.isAdmin });
  const account = useAccountSettings({ onLogout, onUserUpdated, user });
  const healthChecks = useHealthChecks();
  const alerts = useAlerts({ notificationPreferences: account.notificationPreferences, setSelectedMachineId: core.setSelectedMachineId });
  const machineData = useComputerHistory({ selectedMachine: core.selectedMachine, selectedMachineId: core.selectedMachineId });
  const reports = useReports({ activePage: navigation.activePage, selectedMachineId: core.selectedMachineId });
  const admin = usePlatformAdmin({ checkMachines: core.checkMachines, isAdmin: core.isAdmin, checkAlerts: alerts.checkAlerts });
  const devices = useDeviceManagement({ setAdminNotice: admin.setAdminNotice, checkMachines: core.checkMachines, selectedMachineId: core.selectedMachineId, alertMachineFilter: alerts.alertMachineFilter, checkAlerts: alerts.checkAlerts, setAlertMachineFilter: alerts.setAlertMachineFilter, setBaseline: machineData.setBaseline, setDailySummary: machineData.setDailySummary, setHistory: machineData.setHistory, setMonitoringCoverage: machineData.setMonitoringCoverage, setReliabilityEvents: machineData.setReliabilityEvents });
  const overview = useOverview({ user, unresolvedAlerts: alerts.unresolvedAlerts, machines: core.machines, selectedMachine: core.selectedMachine, servicesConnected: core.servicesConnected, reliabilityEvents: machineData.reliabilityEvents, sample: machineData.sample, healthChecks: healthChecks.healthChecks, latestHealthCheck: healthChecks.latestHealthCheck, notificationPreferences: account.notificationPreferences });

  const { checkHealth, checkMachines, isAdmin, setInitialDataLoaded } = core;
  const { checkAlerts } = alerts;
  const { checkHealthChecks } = healthChecks;
  const { checkNotificationPreferences } = account;
  const { checkAgentRelease } = devices;
  const { checkAdminPortal } = admin;

  async function refreshAll() {
    try {
      await Promise.all([checkHealth(), checkMachines(), checkAlerts(), checkHealthChecks(), checkNotificationPreferences(), checkAgentRelease(), isAdmin ? checkAdminPortal() : Promise.resolve()]);
    } finally {
      setInitialDataLoaded(true);
    }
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

  return {
    ...props,
    ...core,
    ...navigation,
    ...account,
    ...healthChecks,
    ...alerts,
    ...machineData,
    ...reports,
    ...admin,
    ...devices,
    ...overview,
    refreshAll,
  };
}

export type DashboardState = ReturnType<typeof useDashboard>;
