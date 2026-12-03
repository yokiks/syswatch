// The "platform-admin" dashboard page.
import { PasswordInput } from "../../components/ui";
import { apiBaseUrl } from "../../lib/api";
import { formatCapturedAt, formatFileSize, formatRelativeTime } from "../../lib/format";
import { type DashboardState } from "../useDashboard";

export function PlatformAdminPage({ d }: { d: DashboardState }) {
  const { user, serviceState, machines, users, platformOverview, maintenanceStatus, publicReadiness, maintenanceBusy, auditLogs, userSearch, setUserSearch, adminNotice, newUser, setNewUser, isAdmin, checkAdminPortal, onlineMachines, filteredUsers, createHumanUser, toggleUserActive, createVerifiedBackup, runRetentionCleanup, showPage } = d;
  return (
    <>
    {showPage("platform-admin") && <>
          {isAdmin && <section className="panel users-panel platform-admin-panel" id="platform-admin" aria-labelledby="platform-admin-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Platform operations</span><h2 id="platform-admin-title">Platform overview</h2></div>
              <button className="table-action-button" type="button" onClick={() => void checkAdminPortal()}>Refresh portal</button>
            </div>
            <div className="platform-stat-grid">
              <article><span>Users</span><strong>{platformOverview?.total_users ?? users.length}</strong><small>{platformOverview?.active_users ?? users.filter((account) => account.is_active).length} active</small></article>
              <article><span>Owned computers</span><strong>{platformOverview?.total_devices ?? machines.length}</strong><small>{platformOverview?.online_devices ?? onlineMachines} online now</small></article>
              <article><span>Telemetry samples</span><strong>{(platformOverview?.metric_samples ?? 0).toLocaleString()}</strong><small>Seven-day retention</small></article>
              <article><span>Quick checks</span><strong>{(platformOverview?.health_checks ?? 0).toLocaleString()}</strong><small>Saved account results</small></article>
            </div>
            <div className="maintenance-panel">
              <div className="maintenance-heading"><div><span className="panel-kicker">Data safety and retention</span><h3>Database maintenance</h3><p>Backups preserve the database before a restore. Retention removes only records older than the documented policy.</p></div><span className="maintenance-backend">{maintenanceStatus?.backend ?? "Checking"}</span></div>
              {maintenanceStatus ? <>
                <div className="maintenance-stat-grid">
                  <article><span>Database size</span><strong>{maintenanceStatus.database_bytes === null ? "Provider managed" : formatFileSize(maintenanceStatus.database_bytes)}</strong><small>{maintenanceStatus.backend === "sqlite" ? "Local SQLite file" : "Use provider storage metrics"}</small></article>
                  <article><span>Retention policy</span><strong>{maintenanceStatus.retention_days} days</strong><small>{maintenanceStatus.metric_samples.toLocaleString()} telemetry samples retained</small></article>
                  <article><span>Eligible for cleanup</span><strong>{(maintenanceStatus.expired_metric_samples + maintenanceStatus.expired_reliability_events).toLocaleString()}</strong><small>{maintenanceStatus.expired_metric_samples} samples · {maintenanceStatus.expired_reliability_events} events</small></article>
                  <article><span>Verified backups</span><strong>{maintenanceStatus.backups.length}</strong><small>{maintenanceStatus.backups[0] ? `Latest ${formatRelativeTime(maintenanceStatus.backups[0].created_at)}` : "No local backup yet"}</small></article>
                </div>
                <div className="maintenance-actions">
                  <button className="save-rule-button" type="button" disabled={!maintenanceStatus.backup_supported || maintenanceBusy !== null} onClick={() => void createVerifiedBackup()}>{maintenanceBusy === "backup" ? "Creating and verifying…" : "Create verified backup"}</button>
                  <button className="table-action-button warning" type="button" disabled={maintenanceBusy !== null || maintenanceStatus.expired_metric_samples + maintenanceStatus.expired_reliability_events === 0} onClick={() => void runRetentionCleanup()}>{maintenanceBusy === "retention" ? "Running cleanup…" : "Run 7-day cleanup"}</button>
                </div>
                {!maintenanceStatus.backup_supported && <p className="maintenance-provider-note">This deployment uses PostgreSQL. Create and restore backups through the database provider or <code>pg_dump</code>; SysWatch will not present a local SQLite backup as equivalent.</p>}
                {maintenanceStatus.backups.length > 0 && <div className="backup-list"><span>Recent verified SQLite backups</span>{maintenanceStatus.backups.slice(0, 5).map((backup) => <a href={`${apiBaseUrl}/v1/admin/backups/${encodeURIComponent(backup.filename)}`} download key={backup.filename}><span><strong>{backup.filename}</strong><small>{formatCapturedAt(backup.created_at)} · {formatFileSize(backup.size_bytes)}</small></span><b>Download</b></a>)}</div>}
              </> : <div className="empty-admin-state">Loading maintenance status…</div>}
            </div>
            <div className="release-readiness-panel">
              <div className="release-readiness-heading">
                <div><span className="panel-kicker">Public release safety gate</span><h3>Deployment readiness</h3><p>Local-first mode continues to work while incomplete public-service requirements stay blocked.</p></div>
                <span className={`readiness-state ${publicReadiness?.ready ? "ready" : "blocked"}`}>{publicReadiness?.ready ? "Ready" : "Not ready"}</span>
              </div>
              {publicReadiness ? <div className="readiness-checks">{publicReadiness.checks.map((check) => <article className={check.passed ? "passed" : "blocked"} key={check.key}>
                <span aria-hidden="true">{check.passed ? "✓" : "!"}</span>
                <div><strong>{check.label}</strong><small>{check.detail}</small></div>
              </article>)}</div> : <div className="empty-admin-state">Loading deployment checks…</div>}
              <p className="readiness-note"><strong>{publicReadiness?.public_deployment_enabled ? "Public mode requested." : "Local mode is active."}</strong> {publicReadiness?.checks.find((check) => check.key === "email_delivery")?.passed ? "Authenticated email delivery is configured. Public mode still requires every other check to pass." : "Transactional email delivery remains blocked until authenticated SMTP is configured; local outbox messages are development-only."}</p>
            </div>
            <div className="users-layout">
              <form className="user-form" onSubmit={(event) => void createHumanUser(event)}>
                <h3>Create managed account</h3>
                <label>Username<input required minLength={3} maxLength={50} pattern={"[A-Za-z0-9._\\-]+"} title="Letters, numbers, periods, underscores, and hyphens" value={newUser.username} onChange={(event) => setNewUser({ ...newUser, username: event.target.value })} /></label>
                <label>Display name<input required minLength={2} value={newUser.display_name} onChange={(event) => setNewUser({ ...newUser, display_name: event.target.value })} /></label>
                <PasswordInput label="Temporary password" minLength={10} autoComplete="new-password" value={newUser.password} onChange={(password) => setNewUser({ ...newUser, password })} />
                <label>Role<select value={newUser.role} onChange={(event) => setNewUser({ ...newUser, role: event.target.value as "admin" | "viewer" })}><option value="viewer">User</option><option value="admin">Platform Admin</option></select></label>
                <button className="save-rule-button" type="submit">Create user</button>
              </form>
              <div className="user-directory">
                <label className="admin-search">Search users<input type="search" placeholder="Name, username, or role" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} /></label>
                <div className="user-list">
                  {filteredUsers.map((account) => <div className="user-row" key={account.id}>
                    <span className="user-avatar">{account.display_name.slice(0, 1).toUpperCase()}</span>
                    <div><strong>{account.display_name}</strong><small>@{account.username} · {account.device_count ?? 0} device{account.device_count === 1 ? "" : "s"}</small></div>
                    <span className={`role-badge ${account.role}`}>{account.role === "admin" ? "Platform admin" : "User"}</span>
                    <span className={`account-state ${account.is_active ? "active" : "inactive"}`}>{account.is_active ? "Active" : "Suspended"}</span>
                    <button className="table-action-button" type="button" disabled={account.id === user.id} onClick={() => void toggleUserActive(account)}>{account.is_active ? "Suspend" : "Reactivate"}</button>
                  </div>)}
                  {filteredUsers.length === 0 && <p className="empty-admin-state">No users match that search.</p>}
                </div>
              </div>
            </div>
            {adminNotice && <p className="admin-notice" role="status">{adminNotice}</p>}
            <div className="audit-section">
              <div><span className="panel-kicker">Accountability</span><h3>Recent audit activity</h3></div>
              <div className="audit-list">
                {auditLogs.map((entry) => <article key={entry.id}>
                  <span className="audit-marker" />
                  <div><strong>{entry.action.replaceAll(".", " ")}</strong><small>@{entry.actor_username} · {entry.details ?? `${entry.target_type} ${entry.target_id ?? ""}`}</small></div>
                  <time dateTime={entry.created_at}>{formatCapturedAt(entry.created_at)}</time>
                </article>)}
                {auditLogs.length === 0 && <p className="empty-admin-state">No platform activity has been recorded yet.</p>}
              </div>
            </div>
          </section>}
          </>}

    {showPage("platform-admin") && isAdmin && <>
          <article className="panel services-panel admin-services-panel" id="services">
            <div className="panel-heading"><div><span className="panel-kicker">Infrastructure</span><h2>Service health</h2></div></div>
            <div className="service-list">
              <div><span className={`service-indicator ${serviceState.kind === "connected" ? "online" : ""}`} /><div><strong>FastAPI</strong><small>{serviceState.kind === "connected" ? `${serviceState.health.service} v${serviceState.health.version}` : "Not connected"}</small></div><b>{serviceState.kind === "connected" ? "Online" : "Offline"}</b></div>
              <div><span className={`service-indicator ${serviceState.kind === "connected" && serviceState.health.database === "connected" ? "online" : ""}`} /><div><strong>SQLite</strong><small>Local telemetry database</small></div><b>{serviceState.kind === "connected" && serviceState.health.database === "connected" ? "Online" : "Offline"}</b></div>
            </div>
          </article>
          </>}
    </>
  );
}
