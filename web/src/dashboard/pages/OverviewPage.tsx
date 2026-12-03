// The "overview" dashboard page.
import { formatCapturedAt, formatRelativeTime } from "../../lib/format";
import { explainAlert } from "../../lib/insights";
import { type DashboardState } from "../useDashboard";

export function OverviewPage({ d }: { d: DashboardState }) {
  const { machines, selectedMachineId, setSelectedMachineId, dailySummary, dailySummaryLoading, setAlertStatusFilter, setAlertMachineFilter, initialDataLoaded, onboardingExpanded, selectedMachine, sample, onlineMachines, deviceHealth, machineName, attentionAlerts, healthMeters, problemInsights, fleet, fleetCounts, onboardingSteps, onboardingCompletedCount, onboardingComplete, showOnboarding, collapseOnboarding, showPage } = d;
  return (
    <>
    {showPage("overview") && <>
          <section className="dashboard-heading" id="overview">
            <div>
              <h1>System overview</h1>
              <p>{machines.length === 0 ? "Connect a Windows computer to start monitoring." : machines.length === 1 ? `Watching ${machines[0].display_name ?? machines[0].hostname}. Readings arrive every 30 seconds.` : `Watching ${machines.length} computers. ${onlineMachines} online right now.`}</p>
            </div>
            {machines.length > 1 ? <span className={`health-pill ${fleetCounts.attention || fleetCounts.offline ? "attention" : "healthy"}`}>
              <span />{fleetCounts.healthy} of {machines.length} healthy
            </span> : <span className={`health-pill ${deviceHealth.level}`}>
              <span />{deviceHealth.label}
            </span>}
          </section>
          </>}

    {showPage("overview") && machines.length > 0 && <section className={`panel attention-panel ${attentionAlerts.length ? "has-items" : "clear"}`} aria-labelledby="attention-title">
            <div className="panel-heading">
              <div><h2 id="attention-title">{attentionAlerts.length ? "Needs your attention" : "Nothing needs your attention"}</h2></div>
              {attentionAlerts.length > 0 && <a className="table-action-button" href="#alerts">All alerts</a>}
            </div>
            {attentionAlerts.length ? <ul className="attention-list">
              {attentionAlerts.slice(0, 4).map((alert) => <li className={alert.severity} key={alert.id}>
                <span className="attention-dot" aria-hidden="true" />
                <div>
                  <strong>{alert.rule_name}</strong>
                  <small>{machineName(alert.machine_id)} · {alert.status === "acknowledged" ? "acknowledged" : alert.severity} · opened {formatRelativeTime(alert.opened_at)}</small>
                  <p>{explainAlert(alert.metric).action}</p>
                </div>
                <button type="button" className="table-action-button" onClick={() => { setSelectedMachineId(alert.machine_id); setAlertStatusFilter("all"); setAlertMachineFilter(alert.machine_id); window.location.hash = "alerts"; }}>View</button>
              </li>)}
              {attentionAlerts.length > 4 && <li className="attention-more"><a href="#alerts">{attentionAlerts.length - 4} more open alert{attentionAlerts.length - 4 === 1 ? "" : "s"}</a></li>}
            </ul> : <p className="attention-clear">No open alerts on any computer. SysWatch keeps checking and will list problems here, and email you if email alerts are on.</p>}
          </section>}

    {showPage("overview") && machines.length > 1 && <section className="panel fleet-panel" aria-labelledby="fleet-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">At a glance</span><h2 id="fleet-title">All computers</h2></div>
              <span className="fleet-heading-meta"><span className="panel-meta">{fleetCounts.healthy} healthy · {fleetCounts.attention} {fleetCounts.attention === 1 ? "needs" : "need"} attention · {fleetCounts.offline} offline</span><a className="table-action-button" href="#machines">Manage computers</a></span>
            </div>
            <div className="fleet-grid">
              {fleet.map(({ machine, health, openAlerts }) => (
                <button
                  type="button"
                  key={machine.machine_id}
                  className={`fleet-card ${health}${machine.machine_id === selectedMachineId ? " selected" : ""}`}
                  aria-pressed={machine.machine_id === selectedMachineId}
                  onClick={() => setSelectedMachineId(machine.machine_id)}
                >
                  <span className="fleet-card-top">
                    <strong>{machine.display_name ?? machine.hostname}</strong>
                    <span className="fleet-state">{health === "offline" ? `Offline ${formatRelativeTime(machine.last_seen_at)}` : health === "healthy" ? "Healthy" : health === "critical" ? "Action needed" : "Needs attention"}</span>
                  </span>
                  {(["cpu_percent", "ram_percent", "disk_percent"] as const).map((key) => {
                    const value = machine[key];
                    return <span className="fleet-meter" key={key}>
                      <small>{key === "cpu_percent" ? "CPU" : key === "ram_percent" ? "Memory" : "Disk"}</small>
                      <span><i style={{ width: `${Math.min(100, value ?? 0)}%` }} /></span>
                      <b>{value === null ? "--" : `${value.toFixed(0)}%`}</b>
                    </span>;
                  })}
                  {openAlerts > 0 && <span className="fleet-alerts">{openAlerts} open alert{openAlerts === 1 ? "" : "s"}</span>}
                </button>
              ))}
            </div>
          </section>}

    {showPage("overview") && <>
          {initialDataLoaded && <section className={`panel onboarding-panel ${onboardingExpanded ? "expanded" : "collapsed"}${onboardingComplete ? " complete" : ""}`} id="getting-started" aria-labelledby="onboarding-title">
            {onboardingExpanded ? <>
              <div className="onboarding-heading">
                <div><span className="panel-kicker">{onboardingComplete ? "Setup complete" : "First-time setup"}</span><h2 id="onboarding-title">{onboardingComplete ? "You're all set" : "Get useful results in a few steps"}</h2><p>{onboardingComplete ? "Every setup step is done. SysWatch is monitoring your computers and will email you when one needs attention." : "SysWatch fills this checklist automatically as your account receives real data."}</p></div>
                <button type="button" onClick={collapseOnboarding}>{onboardingComplete ? "Hide checklist" : "Hide for now"}</button>
              </div>
              <div className="onboarding-progress" aria-label={`${onboardingCompletedCount} of ${onboardingSteps.length} setup steps complete`}><span style={{ width: `${onboardingCompletedCount / onboardingSteps.length * 100}%` }} /></div>
              <div className="onboarding-steps">
                {onboardingSteps.map((step, index) => <a className={step.done ? "complete" : "pending"} href={`#${step.target}`} key={step.title}>
                  <span>{step.done ? "✓" : index + 1}</span>
                  <div><strong>{step.title}</strong><small>{step.detail}</small></div>
                  <b>{step.done ? "Done" : "Continue"}</b>
                </a>)}
              </div>
              <p className="onboarding-note">Quick Health Check needs no installation. Full Windows monitoring needs the installer only once; afterward it starts and reports automatically when the User signs in to Windows.</p>
            </> : <button className="onboarding-resume" type="button" onClick={showOnboarding}><span><strong>{onboardingComplete ? "Setup complete" : "Continue setting up SysWatch"}</strong><small>{onboardingCompletedCount} of {onboardingSteps.length} steps complete</small></span><b>Show checklist</b></button>}
          </section>}
          </>}

    {showPage("overview") && <>
          <section className={`panel device-health-panel ${deviceHealth.level}`} aria-labelledby="device-health-title">
            <div className="device-health-overview">
              <div className="device-health-score" aria-label={deviceHealth.score === null ? "Computer health score unavailable" : `Computer health score ${deviceHealth.score} out of 100`}>
                <span>{deviceHealth.score === null ? "--" : deviceHealth.score}</span>
                <small>{deviceHealth.score === null ? "No score" : "out of 100"}</small>
              </div>
              <div>
                <span className="panel-kicker">{selectedMachine ? selectedMachine.display_name ?? selectedMachine.hostname : "This computer"}</span>
                <h2 id="device-health-title">{deviceHealth.label}</h2>
                <p>{deviceHealth.summary}</p>
                <small>{sample ? `Last reading ${formatRelativeTime(sample.captured_at)} (${formatCapturedAt(sample.captured_at)})` : "Install and connect the Windows monitor to begin."}</small>
              </div>
            </div>
            {healthMeters.length > 0 && <div className="health-meters">
              {healthMeters.map((meter) => <div className={`health-meter ${meter.level}`} key={meter.name}>
                <div><span>{meter.name}</span><strong>{meter.percent.toFixed(0)}%</strong></div>
                <span className="health-meter-track"><i style={{ width: `${Math.min(100, meter.percent)}%` }} /></span>
                <small>{meter.level === "healthy" ? "Normal" : meter.level === "attention" ? "Review" : "Act now"} · {meter.detail}</small>
              </div>)}
            </div>}
            {problemInsights.length > 0 && <div className="device-health-insights">
              {problemInsights.map((insight) => <article className={insight.level} key={insight.metric}>
                <div><span>{insight.metric}</span><i>{insight.level === "healthy" ? "Normal" : insight.level === "attention" ? "Review" : "Act now"}</i></div>
                <h3>{insight.title}</h3>
                <p>{insight.explanation}</p>
                <small><strong>What to do:</strong> {insight.recommendation}</small>
              </article>)}
            </div>}
            <p className="health-score-note">This score explains the latest installed-monitor reading. It is separate from the browser-only Quick Health Check on the <a href="#health-history">Health checks</a> page and is not a hardware diagnostic.</p>
          </section>
          </>}

    {showPage("overview") && <>
          <section className={`panel daily-summary-panel ${dailySummary?.status ?? "no_data"}`} aria-labelledby="daily-summary-title">
            <div className="daily-summary-heading">
              <div>
                <span className="panel-kicker">Last 24 hours</span>
                <h2 id="daily-summary-title">System recap</h2>
              </div>
              {dailySummary && <span className="daily-summary-coverage">{dailySummary.coverage_percent.toFixed(1)}% coverage</span>}
            </div>
            {dailySummaryLoading && !dailySummary ? <div className="empty-panel"><strong>Building your 24-hour recap</strong><span>Reviewing this computer's private saved measurements.</span></div> : dailySummary ? <>
              <div className="daily-summary-message">
                <span aria-hidden="true" />
                <div><h3>{dailySummary.headline}</h3><p>{dailySummary.summary}</p></div>
              </div>
              <div className="daily-summary-metrics">
                <article><span>CPU average / peak</span><strong>{dailySummary.average_cpu_percent === null ? "--" : `${dailySummary.average_cpu_percent.toFixed(1)}%`} <small>/ {dailySummary.peak_cpu_percent === null ? "--" : `${dailySummary.peak_cpu_percent.toFixed(1)}%`}</small></strong></article>
                <article><span>Memory average / peak</span><strong>{dailySummary.average_ram_percent === null ? "--" : `${dailySummary.average_ram_percent.toFixed(1)}%`} <small>/ {dailySummary.peak_ram_percent === null ? "--" : `${dailySummary.peak_ram_percent.toFixed(1)}%`}</small></strong></article>
                <article><span>Storage peak</span><strong>{dailySummary.peak_disk_percent === null ? "--" : `${dailySummary.peak_disk_percent.toFixed(1)}%`}</strong></article>
                <article><span>Activity</span><strong>{dailySummary.active_alerts} <small>active · {dailySummary.reliability_events} events</small></strong></article>
              </div>
              <p className="daily-summary-action"><strong>Suggested next step:</strong> {dailySummary.recommendation}</p>
              <p className="health-score-note">This recap summarizes {dailySummary.sample_count.toLocaleString()} saved readings. Peaks are context—not proof of a sustained fault or a hardware diagnosis.</p>
            </> : <div className="empty-panel"><strong>Recap unavailable</strong><span>Refresh after the monitoring service is reachable.</span></div>}
          </section>
          </>}
    </>
  );
}
