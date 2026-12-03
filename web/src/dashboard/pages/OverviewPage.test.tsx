import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DashboardState } from "../useDashboard";
import { OverviewPage } from "./OverviewPage";

const machine = (id: string, name: string, status: "online" | "offline") => ({
  machine_id: id, hostname: id.toUpperCase(), display_name: name, status,
  last_seen_at: new Date().toISOString(), sample_id: 1, cpu_percent: 30, ram_percent: 50, disk_percent: 40,
});

function overview(overrides: Partial<Record<string, unknown>> = {}) {
  const machines = [machine("pc-1", "Front desk", "online"), machine("pc-2", "Library", "offline")];
  const alert = {
    id: 7, machine_id: "pc-2", hostname: "PC-2", rule_name: "Monitor offline", metric: "agent_offline_seconds",
    threshold: 90, severity: "critical", status: "active", opened_at: new Date().toISOString(),
    acknowledged_at: null, resolved_at: null, peak_value: 300,
  };
  const d = {
    machines, selectedMachineId: "pc-1", setSelectedMachineId: vi.fn(), selectedMachine: machines[0],
    dailySummary: null, dailySummaryLoading: false, setAlertStatusFilter: vi.fn(), setAlertMachineFilter: vi.fn(),
    initialDataLoaded: true, onboardingExpanded: true, sample: null, onlineMachines: 1,
    deviceHealth: { score: null, level: "unavailable", label: "Waiting for monitor", summary: "No reading yet.", insights: [] },
    machineName: (id: string) => machines.find((item) => item.machine_id === id)?.display_name ?? "Removed computer",
    attentionAlerts: [alert], healthMeters: [], problemInsights: [],
    fleet: [{ machine: machines[0], health: "healthy", openAlerts: 0 }, { machine: machines[1], health: "offline", openAlerts: 1 }],
    fleetCounts: { healthy: 1, attention: 0, offline: 1 },
    onboardingSteps: [{ title: "Account ready", detail: "", done: true, target: "account" }],
    onboardingCompletedCount: 1, onboardingComplete: true,
    showOnboarding: vi.fn(), collapseOnboarding: vi.fn(),
    showPage: (...pages: string[]) => pages.includes("overview"),
    ...overrides,
  };
  render(<OverviewPage d={d as unknown as DashboardState} />);
  return d;
}

describe("Overview page", () => {
  it("lists open alerts and opens the right computer's alerts", () => {
    const d = overview();
    expect(screen.getByRole("heading", { name: "Needs your attention" })).toBeTruthy();
    expect(screen.getByText("Monitor offline")).toBeTruthy();
    expect(screen.getByText("1 of 2 healthy")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(d.setSelectedMachineId).toHaveBeenCalledWith("pc-2");
    expect(d.setAlertMachineFilter).toHaveBeenCalledWith("pc-2");
    expect(window.location.hash).toBe("#alerts");
  });

  it("says so when nothing needs attention", () => {
    overview({ attentionAlerts: [] });
    expect(screen.getByRole("heading", { name: "Nothing needs your attention" })).toBeTruthy();
  });

  it("keeps the finished setup checklist, with a way to hide it", () => {
    const d = overview();
    expect(screen.getByRole("heading", { name: "You're all set" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hide checklist" }));
    expect(d.collapseOnboarding).toHaveBeenCalled();
  });
});
