// The "setup" dashboard page.
import { apiBaseUrl } from "../../lib/api";
import { formatRelativeTime } from "../../lib/format";
import { agentCompatibilityLabel } from "../../lib/insights";
import { type DashboardState } from "../useDashboard";

export function AgentSetupPage({ d }: { d: DashboardState }) {
  const { agentServerUrl, machines, selectedMachineId, setSelectedMachineId, deviceLink, agentRelease, editingMachineId, setEditingMachineId, machineNameDraft, setMachineNameDraft, machineSaving, machineNotice, generateEnrollmentToken, revokeMachine, beginMachineRename, saveMachineName, removeMachine, clearMachineHistory, showPage } = d;
  return (
    <>
    {showPage("setup") && <>
          <section className="lower-grid single-page">

            {showPage("setup") && <article className="panel setup-panel" id="setup">
              <div className="panel-heading"><div><span className="panel-kicker">Install once</span><h2>Connect a Windows computer</h2></div></div>
              <p>Download the monitor, generate a code, then double-click the installer. No PowerShell commands are required.</p>
              {agentRelease && <div className="agent-release-card">
                <div className="agent-release-heading"><div><small>Windows monitor release</small><strong>Recommended v{agentRelease.recommended_version}</strong></div><span>Minimum v{agentRelease.minimum_supported_version}</span></div>
                {machines.length ? <div className="agent-version-list">{machines.slice(0, 4).map((machine) => <div key={machine.machine_id}><span><strong>{machine.display_name ?? machine.hostname}</strong><small>{machine.agent_version ? `Installed v${machine.agent_version}` : "Version arrives with the first sample"}</small></span><b className={`agent-compatibility ${machine.agent_compatibility}`}>{agentCompatibilityLabel(machine.agent_compatibility)}</b></div>)}{machines.length > 4 && <small className="agent-version-more">+{machines.length - 4} more connected computer{machines.length - 4 === 1 ? "" : "s"}</small>}</div> : <p className="agent-release-empty">No monitor version has been reported yet.</p>}
                <p className="agent-update-note">Updates are never installed silently. If an update is shown, download and run the installer again; the computer stays connected. If you used Revoke key or Remove, generate a new device code first: the installer asks for it.</p>
              </div>}
              <div className="agent-install-actions">
                {agentRelease?.download_available === false
                  ? <p className="setup-note download-unavailable" role="status">The Windows monitor download is not set up on this server yet. Ask your administrator to publish it.</p>
                  : <a className="save-rule-button installer-download-button" href={`${apiBaseUrl}/v1/downloads/agent/windows`} download>1. Download Windows monitor</a>}
                <button className="save-rule-button enrollment-button" type="button" onClick={() => void generateEnrollmentToken()}>2. Generate device code</button>
              </div>
              {deviceLink && <div className={`token-box device-link-box ${deviceLink.status}`}>
                <div className="device-link-heading"><small>Expires in 15 minutes · use once</small><span>{deviceLink.status === "pending" ? "Waiting for computer" : deviceLink.status === "connected" ? "Connected" : "Expired"}</span></div>
                <strong className="device-code">{deviceLink.device_code}</strong>
                <button className="table-action-button" type="button" onClick={() => void navigator.clipboard.writeText(deviceLink.device_code)}>Copy code</button>
                <div className="installer-values"><span>Server address</span><code>{agentServerUrl}</code></div>
                <p>Right-click the ZIP and choose <strong>Extract All</strong>, open the extracted folder, double-click <strong>Install-SysWatch.cmd</strong>, then paste the server address and code when asked.</p>
                <p className="setup-note">Windows may warn that the file came from the internet or that it "protected your PC". Choose <strong>Run</strong> (or <strong>More info</strong>, then <strong>Run anyway</strong>). The monitor is not code-signed yet.</p>
              </div>}
              <div className="short-link-box">
                <span>On the other computer, open this short link, sign in, and download the monitor:</span>
                <code>{agentServerUrl}/get</code>
                <button className="table-action-button" type="button" onClick={() => void navigator.clipboard.writeText(`${agentServerUrl}/get`)}>Copy link</button>
              </div>
              <p className="setup-note">The dashboard checks automatically. Once connected, monitoring starts in the background whenever that User signs in to Windows.</p>
              <details className="manual-agent-setup"><summary>Developer/manual setup (not needed with the installer)</summary><code>.\.venv\Scripts\syswatch-agent.exe --server-url {agentServerUrl} --device-code CODE --once</code></details>
            </article>}
          </section>
          </>}

    {showPage("setup") && <>
          <section className="panel machines-panel" id="machines" aria-labelledby="machines-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Manage</span><h2 id="machines-title">Connected computers</h2></div>
              <span className="panel-meta">Offline after 90 seconds without a report</span>
            </div>
            {machines.length ? (
              <div className="machine-table-wrap">
                <table className="machine-table">
                  <thead><tr><th>Computer</th><th>Status</th><th>CPU</th><th>Memory</th><th>Last seen</th><th>Manage</th></tr></thead>
                  <tbody>
                    {machines.map((machine) => (
                      <tr key={machine.machine_id} className={machine.machine_id === selectedMachineId ? "selected" : ""}>
                        <td>{editingMachineId === machine.machine_id ? <div className="machine-rename-control"><input autoFocus maxLength={80} value={machineNameDraft} onChange={(event) => setMachineNameDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void saveMachineName(machine); if (event.key === "Escape") setEditingMachineId(null); }} aria-label={`New name for ${machine.hostname}`} /><div><button type="button" disabled={machineSaving} onClick={() => void saveMachineName(machine)}>Save</button><button type="button" disabled={machineSaving} onClick={() => setEditingMachineId(null)}>Cancel</button></div></div> : <button className="machine-name-button" type="button" onClick={() => setSelectedMachineId(machine.machine_id)}><strong>{machine.display_name ?? machine.hostname}</strong><span>{machine.hostname}</span></button>}</td>
                        <td><span className={`machine-status ${machine.status}`}><i />{machine.status}</span></td>
                        <td>{machine.cpu_percent === null ? "--" : `${machine.cpu_percent.toFixed(1)}%`}</td>
                        <td>{machine.ram_percent === null ? "--" : `${machine.ram_percent.toFixed(1)}%`}</td>
                        <td>{formatRelativeTime(machine.last_seen_at)}</td>
                        <td><div className="machine-actions"><button className="table-action-button" type="button" onClick={() => beginMachineRename(machine)}>Rename</button><button className="table-action-button" type="button" onClick={() => void revokeMachine(machine)}>Revoke key</button><button className="table-action-button warning" type="button" onClick={() => void clearMachineHistory(machine)}>Clear data</button><button className="table-action-button danger" type="button" onClick={() => void removeMachine(machine)}>Remove</button></div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-panel"><strong>No connected computers yet</strong><span>Follow the steps above to connect the first one.</span></div>
            )}
            {machineNotice && <p className="machine-management-notice" role="status">{machineNotice}</p>}
          </section>
          </>}
    </>
  );
}
