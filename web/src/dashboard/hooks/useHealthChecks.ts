// Saved browser Quick Health Checks and running a new one from the dashboard.
import { useState } from "react";
import { apiBaseUrl, apiFetch } from "../../lib/api";
import { performQuickCheck } from "../../lib/quickCheck";
import { QuickCheckResult, SavedHealthCheck } from "../../types";

export function useHealthChecks() {
  const [healthChecks, setHealthChecks] = useState<SavedHealthCheck[]>([]);

  const [dashboardCheckOpen, setDashboardCheckOpen] = useState(false);

  const [dashboardCheckState, setDashboardCheckState] = useState<"idle" | "running" | "complete" | "error">("idle");

  const [dashboardCheckProgress, setDashboardCheckProgress] = useState(0);

  const [dashboardCheckPhase, setDashboardCheckPhase] = useState("Ready to run in your dashboard");

  const [dashboardCheckResult, setDashboardCheckResult] = useState<QuickCheckResult | null>(null);

  const [dashboardCheckError, setDashboardCheckError] = useState("");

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

  const latestHealthCheck = healthChecks[0];

  const healthScoreChange = healthChecks.length >= 2 ? healthChecks[0].score - healthChecks[1].score : null;

  return {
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
    checkHealthChecks,
    runDashboardQuickCheck,
    latestHealthCheck,
    healthScoreChange,
  };
}

export type HealthChecksState = ReturnType<typeof useHealthChecks>;
