// Privacy Notice and Terms pages.
import { BrandLogo } from "../components/ui";

export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const privacy = kind === "privacy";
  return <div className="legal-page">
    <header className="legal-header"><a href="/" aria-label="SysWatch home"><BrandLogo /></a><nav><a href="/">Home</a><a href={privacy ? "/terms" : "/privacy"}>{privacy ? "Terms" : "Privacy"}</a><a className="legal-dashboard-link" href="/dashboard">Dashboard <span aria-hidden="true">→</span></a></nav></header>
    <main className="legal-main">
      <section className="legal-hero"><p className="landing-eyebrow"><span /> Clear and human-readable</p><h1>{privacy ? "Privacy Notice" : "Terms of Use"}</h1><p>{privacy ? "What SysWatch measures, what stays on your computer, and how you control your data." : "The practical rules for using SysWatch as a computer-health guide."}</p><small>Last updated November 18, 2026</small></section>
      {privacy ? <div className="legal-content">
        <section><h2>Quick Health Check</h2><p>The public browser check sends three small requests to this SysWatch server and runs short responsiveness and compute estimates inside the open tab. It can see ordinary browser and device capability information. It cannot read actual Windows CPU or memory usage, files, passwords, running applications, or browsing history.</p><p>Anonymous results are temporary. A result is saved only when a signed-in user starts or saves a check in their workspace; only the latest 30 account results are kept, so you can see how the score changes over time.</p></section>
        <section><h2>Full Windows monitoring</h2><p>After an owner installs and links the Windows monitor, SysWatch receives CPU, memory, disk capacity and activity, network totals, uptime, operating-system information, monitor version, and timestamps. This provides actual system telemetry instead of a browser estimate.</p><p>Optional process diagnostics contain only process name, PID, CPU, and memory. They exclude command lines, file paths, window titles, usernames, and file contents. Optional reliability summaries contain limited provider, event ID, record ID, severity, channel, and time; full Windows event messages stay on the computer.</p></section>
        <section><h2>Ownership and access</h2><p>Every computer, health check, metric, alert, and report belongs to its signed-in owner. Owner checks are enforced by the API, not only by what the dashboard displays. Platform Administrator actions are recorded in an audit trail; passwords and monitor keys are never shown in the portal.</p></section>
        <section><h2>Retention and your controls</h2><p>Device telemetry and limited reliability events are retained for seven days under the current policy. Saved browser checks keep the latest 30 results. In the dashboard you can clear a computer's telemetry, unlink or remove a computer, update account details, or permanently delete a regular user account and its owned data.</p></section>
        <section><h2>Local-first status</h2><p>SysWatch is currently designed to run on the owner's computer or private network. A public deployment is blocked by a readiness gate until HTTPS, PostgreSQL, secure cookies, transactional email delivery, and the other listed safeguards are configured.</p></section>
      </div> : <div className="legal-content">
        <section><h2>Purpose</h2><p>SysWatch explains performance and reliability signals in simpler language. It is an informational monitoring aid, not an automatic repair tool, security product, professional diagnostic service, or guarantee that a computer is healthy.</p></section>
        <section><h2>Authorized use</h2><p>Connect only computers you own or are explicitly authorized to monitor. Do not use SysWatch to access another person's telemetry, evade access controls, overload the service, distribute harmful software, or violate applicable rules.</p></section>
        <section><h2>Accounts and monitor access</h2><p>You are responsible for protecting your password and access to linked computers. Device codes expire and may be used once. Remove a device or revoke its monitor key if the computer changes owner or access may have been exposed.</p></section>
        <section><h2>Availability and decisions</h2><p>Local hardware, browsers, operating-system permissions, sleep states, and network conditions can delay or omit readings. Use the underlying Windows tools or a qualified technician when making high-impact repair, security, or replacement decisions.</p></section>
        <section><h2>Data and deletion</h2><p>The Privacy Notice describes collected fields and retention. Regular users can delete their account and owned data from the dashboard. Platform Administrator accounts require an administrator-safe handover so the service cannot be left unmanaged.</p></section>
      </div>}
    </main>
    <footer className="legal-footer"><BrandLogo compact /><span>Plain-language computer health monitoring.</span><a href={privacy ? "/terms" : "/privacy"}>{privacy ? "Terms of Use" : "Privacy Notice"}</a></footer>
  </div>;
}
