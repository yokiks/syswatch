// The "health-history" dashboard page.
import { type CSSProperties } from "react";
import { HealthCheckHistory } from "../../components/charts";
import { type DashboardState } from "../useDashboard";

export function HealthChecksPage({ d }: { d: DashboardState }) {
  const { healthChecks, dashboardCheckOpen, setDashboardCheckOpen, dashboardCheckState, dashboardCheckProgress, dashboardCheckPhase, dashboardCheckResult, dashboardCheckError, runDashboardQuickCheck, latestHealthCheck, healthScoreChange, showPage } = d;
  return (
    <>
    {showPage("health-history") && <>
          <section className="panel health-history-panel" id="health-history" aria-labelledby="health-history-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Browser-only estimates</span><h2 id="health-history-title">Quick Health Check history</h2></div>
              {!dashboardCheckOpen && <button className="table-action-button" type="button" onClick={() => void runDashboardQuickCheck()}>Run a new check</button>}
            </div>
            {dashboardCheckOpen && <div className={`dashboard-quick-check ${dashboardCheckState}`} aria-live="polite">
              <div className="dashboard-check-status">
                <span className="dashboard-check-progress" style={{ "--check-progress": `${dashboardCheckProgress * 3.6}deg` } as CSSProperties}><strong>{dashboardCheckState === "complete" && dashboardCheckResult ? dashboardCheckResult.score : `${dashboardCheckProgress}%`}</strong></span>
                <div><span>{dashboardCheckState === "complete" ? "Latest score" : "Browser health check"}</span><h3>{dashboardCheckPhase}</h3><p>{dashboardCheckState === "complete" && dashboardCheckResult ? `${dashboardCheckResult.latencyMs.toFixed(0)} ms latency · ${dashboardCheckResult.responsivenessScore}/100 responsiveness · ${dashboardCheckResult.computeScore}/100 compute · ${healthScoreChange === null ? "first saved result" : healthScoreChange === 0 ? "no change from previous check" : `${healthScoreChange > 0 ? "+" : ""}${healthScoreChange} points from previous check`}` : dashboardCheckError || "Keep this page open for a few seconds while SysWatch measures this browser session."}</p></div>
              </div>
              <div className="dashboard-check-actions">
                {dashboardCheckState !== "running" && <button type="button" onClick={() => void runDashboardQuickCheck()}>{dashboardCheckState === "complete" ? "Check again" : "Try again"}</button>}
                <button type="button" className="quiet" onClick={() => setDashboardCheckOpen(false)}>Close</button>
              </div>
            </div>}
            {latestHealthCheck ? <HealthCheckHistory checks={healthChecks} hideLatest={dashboardCheckOpen && dashboardCheckState === "complete"} />
 : <div className="empty-panel"><strong>No saved health checks yet</strong><span>Run it here in the dashboard. Your result saves automatically.</span><button className="table-action-button" type="button" onClick={() => void runDashboardQuickCheck()}>Start a health check</button></div>}
          </section>
          </>}
    </>
  );
}
