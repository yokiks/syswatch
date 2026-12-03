// The "alerts" dashboard page.
import { formatCapturedAt, formatDuration, formatRelativeTime } from "../../lib/format";
import { explainAlert, formatAlertValue, getAlertMetricDetails, incidentSnapshots, leadingIncidentProcess } from "../../lib/insights";
import { AlertItem } from "../../types";
import { type DashboardState } from "../useDashboard";

export function AlertsPage({ d }: { d: DashboardState }) {
  const { machines, alertRules, ruleNotices, alerts, selectedAlertContextId, alertContext, alertContextLoading, alertContextError, alertStatusFilter, setAlertStatusFilter, alertSeverityFilter, setAlertSeverityFilter, alertMachineFilter, setAlertMachineFilter, setVisibleAlertCount, isAdmin, unresolvedAlerts, alertStats, filteredAlerts, visibleAlerts, acknowledge, openAlertContext, editRule, saveRule, showPage } = d;
  return (
    <>
    {showPage("alerts") && <>
          <section className="alerts-grid" id="alerts">
            <article className="panel alerts-panel">
              <div className="panel-heading">
                <div><span className="panel-kicker">Performance conditions</span><h2>Alert history</h2></div>
                <span className={`alert-count ${unresolvedAlerts.length ? "has-alerts" : ""}`}>{unresolvedAlerts.length} unresolved</span>
              </div>
              <div className="alert-stats">
                <button type="button" className={`alert-stat ${alertStats.active ? "hot" : ""}`} onClick={() => setAlertStatusFilter("active")}><strong>{alertStats.active}</strong><span>Active{alertStats.critical ? ` · ${alertStats.critical} critical` : ""}</span></button>
                <button type="button" className="alert-stat" onClick={() => setAlertStatusFilter("acknowledged")}><strong>{alertStats.acknowledged}</strong><span>Acknowledged, still open</span></button>
                <button type="button" className="alert-stat good" onClick={() => setAlertStatusFilter("resolved")}><strong>{alertStats.resolvedThisWeek}</strong><span>Resolved in the last 7 days</span></button>
                <div className="alert-stat"><strong>{alertStats.averageFixSeconds === null ? "--" : formatDuration(alertStats.averageFixSeconds)}</strong><span>Average time to resolve</span></div>
              </div>
              <div className="alert-filter-bar" aria-label="Alert history filters">
                <label>Status<select value={alertStatusFilter} onChange={(event) => setAlertStatusFilter(event.target.value as "all" | AlertItem["status"])}><option value="all">All statuses</option><option value="active">Active</option><option value="acknowledged">Acknowledged</option><option value="resolved">Resolved</option></select></label>
                <label>Severity<select value={alertSeverityFilter} onChange={(event) => setAlertSeverityFilter(event.target.value as "all" | "warning" | "critical")}><option value="all">All severities</option><option value="critical">Critical</option><option value="warning">Warning</option></select></label>
                <label>Computer<select value={alertMachineFilter} onChange={(event) => setAlertMachineFilter(event.target.value)}><option value="all">All computers</option>{machines.map((machine) => <option key={machine.machine_id} value={machine.machine_id}>{machine.display_name ?? machine.hostname}</option>)}</select></label>
                <span>{filteredAlerts.length} matching record{filteredAlerts.length === 1 ? "" : "s"}</span>
              </div>
              {visibleAlerts.length ? (
                <div className="alert-list">
                  {visibleAlerts.map((alert) => (
                    <div className={`alert-item ${alert.status} ${selectedAlertContextId === alert.id ? "context-open" : ""}`} key={alert.id}>
                      <span className={`alert-severity ${alert.severity}`} />
                      <div>
                        <strong>{alert.rule_name}</strong>
                        <small>{alert.hostname} · peak {formatAlertValue(alert.metric, alert.peak_value)} · {formatRelativeTime(alert.opened_at)}</small>
                        <p className="alert-explanation">{explainAlert(alert.metric).reason}</p>
                        <p className="alert-action"><b>Safe next step:</b> {explainAlert(alert.metric).action}</p>
                        <div className="alert-timeline" aria-label="Alert timeline">
                          <span className="complete">Opened <time dateTime={alert.opened_at}>{formatCapturedAt(alert.opened_at)}</time></span>
                          <i />
                          <span className={alert.acknowledged_at ? "complete" : "pending"}>Acknowledged <time>{alert.acknowledged_at ? formatCapturedAt(alert.acknowledged_at) : "Not yet"}</time></span>
                          <i />
                          <span className={alert.resolved_at ? "complete" : "pending"}>Resolved <time>{alert.resolved_at ? formatCapturedAt(alert.resolved_at) : "Not yet"}</time></span>
                        </div>
                        <button className="alert-context-toggle" type="button" aria-expanded={selectedAlertContextId === alert.id} onClick={() => void openAlertContext(alert)}>{selectedAlertContextId === alert.id ? "Close context" : "View context"}</button>
                        {selectedAlertContextId === alert.id && <div className="alert-context" aria-live="polite">
                          {alertContextLoading ? <div className="alert-context-state">Reading the measurements around this alert…</div> : alertContextError ? <div className="alert-context-state error">{alertContextError}</div> : alertContext ? <>
                            <div className="alert-context-heading"><div><span>Incident evidence</span><h4>Before, near, and after the alert</h4></div><small>{formatCapturedAt(alertContext.window_start)} – {formatCapturedAt(alertContext.window_end)}</small></div>
                            {incidentSnapshots(alertContext).length ? <div className="incident-snapshots">
                              {incidentSnapshots(alertContext).map(([label, snapshot]) => {
                                const leadingProcess = leadingIncidentProcess(alert, snapshot);
                                return <article key={`${label}-${snapshot.id}`}>
                                  <div><span>{label}</span><time>{formatCapturedAt(snapshot.captured_at)}</time></div>
                                  <dl><div><dt>CPU</dt><dd>{snapshot.cpu_percent.toFixed(1)}%</dd></div><div><dt>Memory</dt><dd>{snapshot.ram_percent.toFixed(1)}%</dd></div><div><dt>Storage</dt><dd>{snapshot.disk_percent.toFixed(1)}%</dd></div></dl>
                                  <p>{leadingProcess ? <><strong>{leadingProcess.name}</strong> was the highest measured {alert.metric === "cpu_percent" ? "CPU" : "memory"} process near this point. SysWatch cannot confirm it caused the alert.</> : "No opted-in process evidence applies to this snapshot."}</p>
                                </article>;
                              })}
                            </div> : <div className="alert-context-state">No retained performance sample falls within this incident window.</div>}
                            <p className="incident-context-note"><strong>{alertContext.reliability_events.length}</strong> limited Windows reliability event{alertContext.reliability_events.length === 1 ? "" : "s"} occurred in the same 20-minute window. Timing shows correlation only—not confirmed cause.</p>
                          </> : null}
                        </div>}
                      </div>
                      <span className="alert-status">{alert.status}</span>
                      {alert.status === "active" && <button type="button" onClick={() => void acknowledge(alert.id)}>Acknowledge</button>}
                    </div>
                  ))}
                  {visibleAlerts.length < filteredAlerts.length && <button className="show-more-alerts" type="button" onClick={() => setVisibleAlertCount((count) => count + 8)}>Show 8 more</button>}
                </div>
              ) : (
                <div className="empty-panel"><strong>{alerts.length ? "No alerts match these filters" : "No alerts recorded"}</strong><span>{alerts.length ? "Choose a different status, severity, or computer." : "CPU, memory, storage, connectivity, disk, and network conditions will appear here."}</span></div>
              )}
            </article>

            <article className="panel rule-panel">
              <div className="panel-heading"><div><span className="panel-kicker">Configuration</span><h2>Alert rules</h2></div><span className="panel-meta">Six health conditions, configurable by the Platform Administrator</span></div>
              {isAdmin ? <div className="alert-rule-grid">{alertRules.map((rule) => {
                const details = getAlertMetricDetails(rule.metric);
                return (
                  <div className="alert-rule-card" key={rule.id}>
                    <div className="alert-rule-heading"><strong>{rule.name}</strong><small>{details.label}</small></div>
                    <div className="rule-form">
                      <label>Threshold ({details.unit})<input type="number" min="0" max={details.maximum} step="any" value={Number.isFinite(rule.threshold) ? rule.threshold : ""} onChange={(event) => editRule(rule.id, { threshold: event.target.value === "" ? Number.NaN : event.target.valueAsNumber })} /></label>
                      <label>{rule.metric === "agent_offline_seconds" ? "Additional duration (seconds)" : "Duration (seconds)"}<input type="number" min="0" max="3600" step="1" value={Number.isFinite(rule.minimum_duration_seconds) ? rule.minimum_duration_seconds : ""} onChange={(event) => editRule(rule.id, { minimum_duration_seconds: event.target.value === "" ? Number.NaN : event.target.valueAsNumber })} /></label>
                      <label>Severity<select value={rule.severity} onChange={(event) => editRule(rule.id, { severity: event.target.value as "warning" | "critical" })}><option value="warning">Warning</option><option value="critical">Critical</option></select></label>
                      <div className="rule-form-actions">
                        <label className="rule-toggle"><input type="checkbox" checked={rule.enabled} onChange={(event) => editRule(rule.id, { enabled: event.target.checked })} />Enabled</label>
                        <button className="save-rule-button" type="button" onClick={() => void saveRule(rule)}>Save rule</button>
                      </div>
                      {ruleNotices[rule.id] && <p className={`rule-notice ${ruleNotices[rule.id].kind}`} role={ruleNotices[rule.id].kind === "error" ? "alert" : "status"}>{ruleNotices[rule.id].text}</p>}
                    </div>
                  </div>
                );
              })}</div> : <div className="permission-note"><strong>User access</strong><span>You can inspect and acknowledge your alerts. Only the Platform Administrator can change the global alert rules.</span></div>}
            </article>
          </section>
          </>}
    </>
  );
}
