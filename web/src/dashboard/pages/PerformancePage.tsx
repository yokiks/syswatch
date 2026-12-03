// The "performance" dashboard page.
import { HistoryChart } from "../../components/charts";
import { formatBytes, formatDuration, formatProcessMemory, formatRate, formatRelativeTime, formatUptime } from "../../lib/format";
import { agentCompatibilityLabel } from "../../lib/insights";
import { type DashboardState } from "../useDashboard";

export function PerformancePage({ d }: { d: DashboardState }) {
  const { selectedMachineId, historyRange, setHistoryRange, history, historyLoading, monitoringCoverage, reliabilityEvents, alerts, selectedMachine, sample, topCpuProcesses, topMemoryProcesses, visibleDrives, showPage } = d;
  return (
    <>
    {showPage("performance") && <>
          <section className="dashboard-grid" id="performance">
            <article className="panel performance-panel">
              <div className="panel-heading">
                <div><span className="panel-kicker">Live utilization</span><h2>Current readings</h2></div>
                <span className="panel-meta">Auto-refreshes every 5 seconds</span>
              </div>

              {sample ? (
                <div className="performance-list">
                  <div className="performance-row">
                    <div className="performance-value"><span>CPU</span><strong>{sample.cpu_percent.toFixed(1)}%</strong></div>
                    <div className="progress-track" aria-label={`CPU utilization ${sample.cpu_percent.toFixed(1)} percent`}>
                      <span style={{ width: `${sample.cpu_percent}%` }} />
                    </div>
                    <small>Processor utilization at the latest collection point</small>
                  </div>
                  <div className="performance-row">
                    <div className="performance-value"><span>Memory</span><strong>{sample.ram_percent.toFixed(1)}%</strong></div>
                    <div className="progress-track" aria-label={`Memory utilization ${sample.ram_percent.toFixed(1)} percent`}>
                      <span style={{ width: `${sample.ram_percent}%` }} />
                    </div>
                    <small>{formatBytes(Math.max(0, sample.ram_total_bytes - sample.ram_used_bytes))} available · {formatBytes(sample.ram_used_bytes)} used</small>
                  </div>
                  <div className="performance-row">
                    <div className="performance-value"><span>Storage occupied</span><strong>{sample.disk_percent.toFixed(1)}%</strong></div>
                    <div className="progress-track" aria-label={`System drive space occupied ${sample.disk_percent.toFixed(1)} percent`}>
                      <span style={{ width: `${sample.disk_percent}%` }} />
                    </div>
                    <small>{formatBytes(sample.disk_used_bytes)} used of {formatBytes(sample.disk_total_bytes)} capacity</small>
                  </div>
                  <div className="performance-row activity-row">
                    <div className="performance-value"><span>Disk activity</span><strong>{formatRate(sample.disk_read_bytes_per_second + sample.disk_write_bytes_per_second)}</strong></div>
                    <div className="activity-values"><span><i>Read</i><b>{formatRate(sample.disk_read_bytes_per_second)}</b></span><span><i>Write</i><b>{formatRate(sample.disk_write_bytes_per_second)}</b></span></div>
                    <small>Data being read from and written to all drives during the latest interval</small>
                  </div>
                  <div className="performance-row activity-row">
                    <div className="performance-value"><span>Network activity</span><strong>{formatRate(sample.network_rx_bytes_per_second + sample.network_tx_bytes_per_second)}</strong></div>
                    <div className="activity-values"><span><i>Download</i><b>{formatRate(sample.network_rx_bytes_per_second)}</b></span><span><i>Upload</i><b>{formatRate(sample.network_tx_bytes_per_second)}</b></span></div>
                    <small>Current transfer rate across this computer's network adapters</small>
                  </div>
                </div>
              ) : (
                <div className="empty-panel">
                  <strong>Waiting for the first sample</strong>
                  <span>Enroll an agent, then run syswatch-agent --once to populate this dashboard.</span>
                </div>
              )}
            </article>

            <article className="panel host-panel">
              <div className="panel-heading"><div><span className="panel-kicker">Monitored device</span><h2>Host details</h2></div></div>
              <dl className="detail-list">
                <div><dt>Hostname</dt><dd>{sample?.hostname ?? "--"}</dd></div>
                <div><dt>Sample ID</dt><dd>{sample ? `#${sample.id}` : "--"}</dd></div>
                <div><dt>Total memory</dt><dd>{sample ? formatBytes(sample.ram_total_bytes) : "--"}</dd></div>
                <div><dt>Received</dt><dd>{sample ? formatRelativeTime(sample.received_at) : "--"}</dd></div>
                <div><dt>Operating system</dt><dd>{sample ? `${sample.os_name} ${sample.os_version}` : "--"}</dd></div>
                <div><dt>Uptime</dt><dd>{sample ? formatUptime(sample.uptime_seconds) : "--"}</dd></div>
                <div><dt>Download now</dt><dd>{sample ? formatRate(sample.network_rx_bytes_per_second) : "--"}</dd></div>
                <div><dt>Upload now</dt><dd>{sample ? formatRate(sample.network_tx_bytes_per_second) : "--"}</dd></div>
                <div><dt>Monitor version</dt><dd className="agent-version-value">{sample?.agent_version ?? "--"}{selectedMachine && <span className={`agent-compatibility ${selectedMachine.agent_compatibility}`}>{agentCompatibilityLabel(selectedMachine.agent_compatibility)}</span>}</dd></div>
              </dl>
            </article>
          </section>
          </>}

    {showPage("performance") && <>
          <section className="panel history-panel" aria-labelledby="history-title">
            <div className="panel-heading history-heading">
              <div><span className="panel-kicker">Stored telemetry</span><h2 id="history-title">CPU and memory history</h2></div>
              <div className="range-switch" aria-label="History time range">
                <button type="button" className={historyRange === 1 ? "active" : ""} onClick={() => setHistoryRange(1)}>1 hour</button>
                <button type="button" className={historyRange === 24 ? "active" : ""} onClick={() => setHistoryRange(24)}>24 hours</button>
              </div>
            </div>
            <div className="chart-legend" aria-label="Chart legend"><span className="cpu"><i />CPU</span><span className="ram"><i />Memory</span><span className="alert-mark"><i />Alert</span><span className="event-mark"><i />Reliability event</span><small>{history.length} stored sample{history.length === 1 ? "" : "s"}</small></div>
            {monitoringCoverage && <div className={`coverage-summary ${monitoringCoverage.status}`}>
              <article><small>Data coverage</small><strong>{monitoringCoverage.coverage_percent.toFixed(1)}%</strong><span>{monitoringCoverage.status === "complete" ? "Continuous enough for reliable trends" : monitoringCoverage.status === "partial" ? "Some readings are missing" : monitoringCoverage.status === "sparse" ? "Large parts of this range are missing" : "No readings in this range"}</span></article>
              <article><small>Samples received</small><strong>{monitoringCoverage.received_samples}<i>/ {monitoringCoverage.expected_samples}</i></strong><span>Expected every 30 seconds since the first available sample</span></article>
              <article><small>Largest collection gap</small><strong>{formatDuration(monitoringCoverage.largest_gap_seconds)}</strong><span>{monitoringCoverage.latest_sample_at ? `Latest sample ${formatRelativeTime(monitoringCoverage.latest_sample_at)}` : "Connect the Windows monitor to begin collecting"}</span></article>
            </div>}
            {monitoringCoverage && monitoringCoverage.status !== "complete" && <p className="coverage-guidance">A missing period means SysWatch did not receive samples; it does not mean the computer was healthy or idle. Check whether the computer and Windows monitor stayed running.</p>}
            {historyLoading && history.length === 0 ? (
              <div className="empty-panel"><strong>Loading history</strong><span>Reading stored samples for the selected machine.</span></div>
            ) : history.length >= 2 ? (
              <HistoryChart
                samples={history}
                alerts={alerts.filter((alert) => alert.machine_id === selectedMachineId)}
                reliabilityEvents={reliabilityEvents}
              />
            ) : (
              <div className="empty-panel"><strong>More history is needed</strong><span>Keep the agent running. The chart appears after at least two samples exist in this time range.</span></div>
            )}
          </section>
          </>}

    {showPage("performance") && <>
          <section className="panel drive-panel" aria-labelledby="drive-panel-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Storage capacity by drive</span><h2 id="drive-panel-title">Drive space</h2></div>
              <span className="panel-meta">{visibleDrives.length} drive{visibleDrives.length === 1 ? "" : "s"} detected</span>
            </div>
            {visibleDrives.length ? <div className="drive-grid">
              {visibleDrives.map((drive) => {
                const freeBytes = Math.max(0, drive.total_bytes - drive.used_bytes);
                const level = drive.percent >= 95 ? "critical" : drive.percent >= 85 ? "attention" : "healthy";
                return <article className={level} key={drive.mountpoint}>
                  <div><strong>{drive.mountpoint}</strong><span>{level === "critical" ? "Almost full" : level === "attention" ? "Space getting low" : "Space available"}</span></div>
                  <b>{drive.percent.toFixed(1)}% occupied</b>
                  <span className="drive-meter"><i style={{ width: `${Math.min(100, drive.percent)}%` }} /></span>
                  <small>{formatBytes(freeBytes)} free of {formatBytes(drive.total_bytes)}</small>
                </article>;
              })}
            </div> : <div className="empty-panel"><strong>Waiting for drive details</strong><span>The updated Windows monitor will report each accessible drive on its next sample.</span></div>}
          </section>
          </>}

    {showPage("performance") && <>
          <section className="panel process-diagnostics-panel" aria-labelledby="process-diagnostics-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Opt-in cause finder</span><h2 id="process-diagnostics-title">What's using your resources?</h2></div>
              <span className={`diagnostics-status ${sample?.top_processes.length ? "enabled" : "disabled"}`}>{sample?.top_processes.length ? "Diagnostics enabled" : "Privacy mode"}</span>
            </div>
            {sample?.top_processes.length ? <>
              <p className="process-intro">These are the largest measured application resource users in the latest sample. Review the name before closing anything—Windows and security processes may be essential.</p>
              <div className="process-diagnostics-grid">
                <article>
                  <div className="process-list-heading"><h3>Highest CPU use</h3><span>Share of total processor</span></div>
                  <div className="process-list">
                    {topCpuProcesses.map((process) => <div className="process-row" key={`cpu-${process.pid}`}>
                      <div><strong title={process.name}>{process.name}</strong><small>PID {process.pid}</small></div>
                      <span className="process-meter"><i style={{ width: `${Math.min(100, process.cpu_percent)}%` }} /></span>
                      <b>{process.cpu_percent.toFixed(1)}%</b>
                    </div>)}
                  </div>
                </article>
                <article>
                  <div className="process-list-heading"><h3>Highest memory use</h3><span>Working memory now</span></div>
                  <div className="process-list memory">
                    {topMemoryProcesses.map((process) => <div className="process-row" key={`memory-${process.pid}`}>
                      <div><strong title={process.name}>{process.name}</strong><small>PID {process.pid}</small></div>
                      <span className="process-meter"><i style={{ width: `${Math.min(100, process.memory_percent)}%` }} /></span>
                      <b>{formatProcessMemory(process.memory_bytes)}</b>
                    </div>)}
                  </div>
                </article>
              </div>
              <p className="process-privacy-note">Collected with consent: process name, PID, CPU, and memory usage only. SysWatch does not collect command lines, file paths, usernames, window titles, or file contents.</p>
            </> : <div className="process-disabled-state">
              <div><strong>No process details received</strong><span>General computer monitoring still works. To enable cause finding without terminal commands, run the Windows monitor installer again and answer Yes to process diagnostics.</span></div>
              <a className="table-action-button" href="#setup">Go to Agent setup</a>
            </div>}
          </section>
          </>}
    </>
  );
}
