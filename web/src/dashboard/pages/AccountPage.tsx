// The "account" dashboard page.
import { PasswordInput } from "../../components/ui";
import { type DashboardState } from "../useDashboard";

export function AccountPage({ d }: { d: DashboardState }) {
  const { user, notificationPreferences, setNotificationPreferences, notificationSaving, profileName, setProfileName, recoveryEmail, setRecoveryEmail, emailSubmitting, currentPassword, setCurrentPassword, newPassword, setNewPassword, deletePassword, setDeletePassword, deleteConfirmation, setDeleteConfirmation, deleteSubmitting, accountNotice, isAdmin, saveProfile, submitPasswordChange, saveRecoveryEmail, resendEmailVerification, sendWeeklySummaryNow, saveNotificationPreferences, submitAccountDeletion, showPage } = d;
  return (
    <>
    {showPage("account") && <>
          <section className="panel account-panel" id="account" aria-labelledby="account-title">
            <div className="panel-heading"><div><span className="panel-kicker">Personal settings</span><h2 id="account-title">Profile and security</h2></div><span className={`role-badge ${user.role}`}>{user.role === "admin" ? "Platform admin" : "User"}</span></div>
            <div className="account-layout">
              <form onSubmit={(event) => void saveProfile(event)}>
                <h3>Profile</h3>
                <label>Username<input value={user.username} disabled /></label>
                <label>Display name<input required minLength={2} maxLength={80} value={profileName} onChange={(event) => setProfileName(event.target.value)} /></label>
                <button className="save-rule-button" type="submit">Save profile</button>
              </form>
              <form onSubmit={(event) => void submitPasswordChange(event)}>
                <h3>Change password</h3>
                <PasswordInput label="Current password" autoComplete="current-password" value={currentPassword} onChange={setCurrentPassword} />
                <PasswordInput label="New password" minLength={10} autoComplete="new-password" value={newPassword} onChange={setNewPassword} placeholder="At least 10 characters" />
                <button className="save-rule-button" type="submit">Change password</button>
                <small>Changing your password signs out every existing session.</small>
              </form>
              <form className="account-email-form" onSubmit={(event) => void saveRecoveryEmail(event)}>
                <div className="account-form-heading"><h3>Email and recovery</h3><span className={`email-status ${user.email_verified ? "verified" : "pending"}`}>{user.email_verified ? "Verified" : user.email ? "Pending verification" : "Not configured"}</span></div>
                <label>Email address<input required type="email" autoComplete="email" value={recoveryEmail} onChange={(event) => setRecoveryEmail(event.target.value)} placeholder="you@example.com" /></label>
                <div className="account-email-actions">
                  <button className="save-rule-button" type="submit" disabled={emailSubmitting}>{emailSubmitting ? "Please wait..." : user.email === recoveryEmail ? "Save email" : "Update email"}</button>
                  {user.email && !user.email_verified && <button className="email-resend-button" type="button" disabled={emailSubmitting} onClick={() => void resendEmailVerification()}>Resend verification</button>}
                </div>
                <small>If email sending is not set up on the server, verification and reset links are written to <code>server/data/email-outbox.log</code> instead.</small>
              </form>
              <form className="notification-preferences-form" onSubmit={(event) => void saveNotificationPreferences(event)}>
                <div><span className="panel-kicker">Optional</span><h3>Alert notifications</h3></div>
                <p>Choose how SysWatch tells you about new alerts on your computers. Your choices are saved to your SysWatch account.</p>
                <label className="preference-toggle"><input type="checkbox" checked={notificationPreferences.email_alerts_enabled} onChange={(event) => setNotificationPreferences((current) => ({ ...current, email_alerts_enabled: event.target.checked }))} />Email me alerts{user.email ? ` at ${user.email}` : ""}</label>
                <label className="preference-toggle"><input type="checkbox" checked={notificationPreferences.weekly_summary_enabled} onChange={(event) => setNotificationPreferences((current) => ({ ...current, weekly_summary_enabled: event.target.checked }))} />Email me a weekly health summary</label>
                {(notificationPreferences.email_alerts_enabled || notificationPreferences.weekly_summary_enabled) && !user.email_verified && <p className="rule-notice error">{user.email ? "Verify your email address above first; alert emails go only to verified addresses." : "Add and verify an email address above first."}</p>}
                <label className="preference-toggle"><input type="checkbox" checked={notificationPreferences.browser_notifications_enabled} onChange={(event) => setNotificationPreferences((current) => ({ ...current, browser_notifications_enabled: event.target.checked }))} />Show browser notifications while this dashboard is open</label>
                <div className="notification-severity-options">
                  <label className="preference-toggle"><input type="checkbox" checked={notificationPreferences.notify_critical} onChange={(event) => setNotificationPreferences((current) => ({ ...current, notify_critical: event.target.checked }))} />Critical alerts</label>
                  <label className="preference-toggle"><input type="checkbox" checked={notificationPreferences.notify_warning} onChange={(event) => setNotificationPreferences((current) => ({ ...current, notify_warning: event.target.checked }))} />Warning alerts</label>
                </div>
                <div className="account-email-actions">
                  <button className="save-rule-button" type="submit" disabled={notificationSaving}>{notificationSaving ? "Please wait..." : "Save notification preferences"}</button>
                  {user.email_verified && <button className="email-resend-button" type="button" disabled={notificationSaving} onClick={() => void sendWeeklySummaryNow()}>Send me this week's summary now</button>}
                </div>
                <small>Each alert is emailed once when it opens, for the severities checked above. The summary arrives once a week. Browser permission can also be changed in your browser settings.</small>
              </form>
              {!isAdmin && <form className="account-danger-zone" onSubmit={(event) => void submitAccountDeletion(event)}>
                <div><span className="panel-kicker">Permanent action</span><h3>Delete account</h3></div>
                <p>This permanently removes your connected computers, telemetry, alerts, device codes, and saved health checks.</p>
                <PasswordInput label="Current password" autoComplete="current-password" value={deletePassword} onChange={setDeletePassword} />
                <label>Type DELETE to confirm<input required value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} autoComplete="off" /></label>
                <button className="delete-account-button" type="submit" disabled={deleteSubmitting || deleteConfirmation !== "DELETE"}>{deleteSubmitting ? "Deleting account..." : "Delete my account"}</button>
              </form>}
            </div>
            {accountNotice && <p className="admin-notice" role="status">{accountNotice}</p>}
          </section>
          </>}
    </>
  );
}
