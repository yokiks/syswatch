# SysWatch

SysWatch is a local-first system monitoring application for Windows computers. It includes:

- a **Windows monitor** (Python agent) that reports CPU, memory, drives, network, top programs (opt-in), and Windows reliability events (opt-in) every 30 seconds;
- a **FastAPI server** with SQLite (or PostgreSQL in the cloud) that stores readings for seven days and opens alerts;
- a **React dashboard**: Overview with "Needs your attention" and an all-computers grid, Performance history, Alerts, Reliability, Baseline, guided Troubleshoot, browser Health checks, Reports (CSV/PDF with a preview), Agent setup, Privacy & data, Account, and Platform admin;
- **email**: verification and password reset, an email when an alert opens, and an optional weekly summary, all as designed HTML emails with a plain-text copy;
- an **installable desktop app** (from Edge or Chrome) and **light / dark / automatic appearance**;
- device-code enrollment, owner-only access to each computer, rate limits, verified backups, and retention.

**New to SysWatch?** Read the [User Guide](./USER_GUIDE.md) for what each page does and how to use it.

The detailed product and sprint plan is in [SYSTEM_PLAN.md](./SYSTEM_PLAN.md).
The temporary cloud-demo procedure is in [CLOUD_DEPLOYMENT.md](./CLOUD_DEPLOYMENT.md).

## Simplest way to run it

After completing the one-time dependency setup and frontend build, start both background components with one command from the repository root:

```powershell
.\scripts\start-syswatch.ps1
```

Then open http://127.0.0.1:8000 for the landing page. Select **Open dashboard** or go directly to http://127.0.0.1:8000/dashboard. On a new database, the first visit creates the initial Administrator account. FastAPI serves the API, landing page, and compiled dashboard, so Vite is not required for normal use.

To stop the local background processes:

```powershell
.\scripts\stop-syswatch.ps1
```

The `npm run dev` workflow below is only for frontend development.

## Project structure

| Folder | What is in it |
|---|---|
| `server/app/` | FastAPI server: `main.py` (API), `database.py` (SQLite/PostgreSQL), `alert_emails.py` and `weekly_summary.py` (scheduled emails), `email_templates.py` (HTML email layout) |
| `agent/` | Windows monitor and its installer |
| `web/src/App.tsx` | Chooses the home page, legal pages, or the dashboard |
| `web/src/dashboard/useDashboard.ts` | Combines the feature hooks and runs the 5-second refresh |
| `web/src/dashboard/hooks/` | One hook per feature: computers, page navigation, alerts, computer history, reports, devices, health checks, account, platform admin, overview |
| `web/src/dashboard/Dashboard.tsx` | Sidebar, top bar, and page switching |
| `web/src/dashboard/pages/` | One file per dashboard page (`OverviewPage.tsx`, `AlertsPage.tsx`, ...) |
| `web/src/lib/` | API calls, formatting, health scoring and explanations, Quick Health Check |
| `web/src/components/` | Shared pieces: icons, theme switch, charts |
| `web/src/styles.css` | All styles; colours are theme variables with light and dark values at the top |
| `scripts/` | Start, stop, demo, setup, verify, backup, and restore scripts |

### Running the tests

```powershell
cd server; .\.venv\Scripts\python.exe -m pytest -q      # server tests
cd ..\web; npm test                                      # web app tests (Vitest)
```

`.\scripts\verify-syswatch.ps1` runs both, plus the agent checks and the production build. GitHub Actions runs the same checks on every push.

## Presentation demo mode

To show SysWatch with realistic data and no real agent installed:

```powershell
.\scripts\start-demo.ps1
```

This builds a separate demo database (`server/data/demo.db`); your real `syswatch.db` is never touched. The script prints the demo sign-in details. The demo contains:

- **Lab PC 01:** healthy, reporting live every 30 seconds, with a resolved CPU spike from yesterday (caused by a Defender scan) on its chart.
- **Lab PC 02:** reporting live, with an active "drive space low" warning, a resolved memory alert, and application-crash events.
- **Library PC 03:** stopped reporting 3 hours ago, so a "Monitor offline" alert is shown.

Use `-Port 8001` if port 8000 is busy, or `-KeepData` to reuse the existing demo database. Stop it with `.\scripts\stop-syswatch.ps1`.

## Clean first-time setup

After installing Python 3.12+ and Node.js 22+, a new team member can prepare the entire project from the repository root:

```powershell
.\scripts\setup-syswatch.ps1
```

To run all backend tests, dependency checks, Python compilation checks, and the frontend production build:

```powershell
.\scripts\verify-syswatch.ps1
```

## Prerequisites

- Python 3.12 or newer
- Node.js 22 or newer
- npm 10 or newer

On Windows, install Python from https://www.python.org/downloads/ and select **Add Python to PATH** during installation.

After installing Python, close and reopen PowerShell so the updated PATH is loaded. If `python --version` still opens the Microsoft Store, use `py -3.12` in place of `python` in the commands below.

## 1. Start the API server

Open PowerShell in the repository root:

```powershell
cd server
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e .
python -m uvicorn app.main:app --reload
```

Check the API:

- Health endpoint: http://127.0.0.1:8000/api/health
- API documentation: http://127.0.0.1:8000/docs

The first server start creates `server/data/syswatch.db` automatically.

## 2. Send a metric sample

Open a second PowerShell window in the repository root:

```powershell
cd agent
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e .
syswatch-agent --device-code "XXXX-XXXX-XXXX" --once
```

Before a machine's first run, sign in as its owner, open **Agent setup**, and generate a one-time device code. The code expires after 15 minutes and works once. The agent then saves its machine ID and secret key in `agent/data/agent.json`; later runs no longer need the device code.

To keep the agent running every 30 seconds:

```powershell
syswatch-agent
```

Press `Ctrl+C` to stop it. Keep this command running so the dashboard can mark the computer online. A machine becomes offline after 90 seconds without a report.

## 3. Start the web application

Open another PowerShell window in the repository root:

```powershell
cd web
npm install
npm run dev
```

Open http://127.0.0.1:5173. The page should show **API connected**, **SQLite connected**, and the latest CPU and RAM sample.

## 4. Verify a production frontend build

```powershell
cd web
npm run build
```

The compiled files will be written to `web/dist`.

After building, restarting FastAPI makes the dashboard available directly at http://127.0.0.1:8000.

## Optional automatic Windows startup

After verifying that the dashboard and agent work normally, open PowerShell as Administrator and run:

```powershell
.\scripts\install-windows-startup.ps1
```

This creates two scheduled tasks for the current Windows user:

- `SysWatch Server` starts the API and dashboard at logon.
- `SysWatch Agent` starts metric collection at logon.

After that, the ordinary user only opens http://127.0.0.1:8000 in a browser. No terminal commands are required during normal use.

To remove the automatic-start tasks:

```powershell
.\scripts\uninstall-windows-startup.ps1
```

The dashboard now requires a human login, but the local SQLite deployment is still intended for a trusted private network. Use HTTPS and secure cookies before any public deployment.

### Reset a forgotten Administrator password

Run this only on the SysWatch server computer. The password is entered through a hidden terminal prompt and is never passed as a command-line argument:

```powershell
.\scripts\reset-admin-password.ps1 -Username "YOUR-ADMIN-USERNAME"
```

The new password must contain at least 10 characters. A successful reset signs out every existing session for that Administrator.

## Trusted LAN deployment

On the designated server computer, start SysWatch in LAN mode:

```powershell
.\scripts\start-syswatch.ps1 -Lan
```

The administrator must allow inbound TCP port `8000` in Windows Firewall for the **Private** network profile only. Do not enable it for Public networks. Other computers then open:

```text
http://SERVER_IPV4_ADDRESS:8000
```

On each additional monitored computer:

1. Copy the `agent` folder or clone the project.
2. Create/install its agent environment once.
3. In the owner's dashboard, generate a one-time device code.
4. Before the agent's first run, set the server address and pass the code:

```powershell
$env:SYSWATCH_SERVER_URL = "http://SERVER_IPV4_ADDRESS:8000"
.\.venv\Scripts\syswatch-agent.exe --device-code "XXXX-XXXX-XXXX"
```

The first run registers that computer and saves its credentials locally. Keep the agent running or install its automatic-start task. Do not expose port `8000` through router port-forwarding; public hosting requires HTTPS, `SYSWATCH_SECURE_COOKIES=true`, and the separate cloud-deployment sprint.

## Environment variables

The application has safe local defaults. To override them in PowerShell:

```powershell
$env:SYSWATCH_HOST = "127.0.0.1"
$env:SYSWATCH_PORT = "8000"
$env:SYSWATCH_DATABASE_PATH = "./data/syswatch.db"
$env:SYSWATCH_SERVER_URL = "http://127.0.0.1:8000"
$env:SYSWATCH_AGENT_INTERVAL_SECONDS = "30"
$env:SYSWATCH_AGENT_CONFIG_PATH = "./data/agent.json"
$env:SYSWATCH_DEVICE_CODE = "XXXX-XXXX-XXXX"
$env:SYSWATCH_SECURE_COOKIES = "false"
```

See `.env.example` for the supported settings. Do not commit real secrets or agent keys.

`start-syswatch.ps1` and direct server startup load settings from the ignored root `.env` (then `server/.env` for values not already defined). Existing PowerShell environment variables take priority. Restart SysWatch after changing either file.

### Local verification versus real email

The safe default does not contact an email provider. After registering or choosing **Resend verification**, inspect the latest local message:

```powershell
Get-Content .\server\data\email-outbox.log -Tail 1
```

Copy the complete dashboard link from its `message` field into the browser. To deliver to a real Gmail inbox for local testing:

1. Enable 2-Step Verification on the sender Google Account and create a dedicated App Password. Do not use or share the normal account password.
2. Copy `.env.example` to `.env`, then set these values in the ignored `.env`:

```dotenv
SYSWATCH_EMAIL_DELIVERY=smtp
SYSWATCH_SMTP_HOST=smtp.gmail.com
SYSWATCH_SMTP_PORT=587
SYSWATCH_SMTP_USERNAME=sender@gmail.com
SYSWATCH_SMTP_PASSWORD=the-16-character-app-password
SYSWATCH_SMTP_FROM=SysWatch <sender@gmail.com>
SYSWATCH_SMTP_SECURITY=starttls
```

3. Stop and restart SysWatch, sign in, and choose **Resend verification**. Never paste the App Password into chat, screenshots, source files, or `.env.example`.

## Sprint 0 completion check

- [ ] Every member can install the backend dependencies.
- [ ] `GET /api/health` reports both the API and SQLite as healthy.
- [ ] Every member can install the frontend dependencies.
- [ ] The browser displays `SysWatch is running`.
- [ ] The browser shows that the API and SQLite are connected.
- [ ] `npm run build` completes successfully.
- [ ] Another member has tested these instructions from a clean checkout.

Do not add login, charts, alerts, reports, or cloud hosting until this checklist passes.

## Sprint 1 completion check

Verified on the development workstation on 29 October 2026:

- [x] The agent reads the real hostname, CPU utilization, and RAM utilization.
- [x] One command submits a valid metric sample to FastAPI.
- [x] FastAPI rejects invalid percentages and timestamps.
- [x] SQLite stores the machine and every accepted sample.
- [x] `GET /api/v1/metrics/latest` returns the newest stored sample.
- [x] The React dashboard displays the same CPU and RAM values returned by the API.
- [x] The agent submitted more than 20 consecutive samples when run continuously.

This Sprint 1 checklist remains as the verified baseline for the Sprint 2 implementation.

## Sprint 2 completion check

- [x] A first-run agent registers and receives a unique machine ID and secret key.
- [x] Agent credentials are stored outside source control.
- [x] Valid credentials can submit metrics.
- [x] Invalid credentials receive HTTP 401.
- [x] Duplicate hostname registration is rejected.
- [x] `GET /api/v1/machines` returns registered machines and their latest metrics.
- [x] A machine becomes offline after 90 seconds without a report.
- [x] The one-page dashboard displays online/offline machine status.

Repeat agent installation on a second computer to complete the real LAN multi-machine demonstration.

## Sprint 3 progress

- [x] Collect system-drive utilization.
- [x] Collect cumulative network received/sent counters.
- [x] Collect Windows version, system uptime, and agent version.
- [x] Select a machine from the dashboard table to inspect its current metrics.
- [x] Provide a real per-machine metric-history API.
- [x] Add one-hour and 24-hour CPU/RAM history charts using only stored samples.
- [ ] Validate machine selection using two physical computers on the LAN.

## Sprint 4 completion check

- [x] A CPU rule supports threshold, sustained duration, severity, and enabled state.
- [x] High CPU must remain above the threshold for the configured duration before an alert opens.
- [x] The same sustained condition creates only one unresolved alert.
- [x] Active alerts can be acknowledged from the dashboard.
- [x] A normal CPU sample automatically resolves the alert.
- [x] Active, acknowledged, and resolved timestamps are stored.
- [x] Dashboard alert controls and rule configuration use real API data.

Sprint 4 intentionally excludes email/SMS delivery, additional metric-rule types, and automatic remediation.

## Sprint 5 completion check

- [x] Export one selected machine for the last 24 hours or seven days as CSV.
- [x] Export the same owner-scoped machine and date range as a formatted PDF report.
- [x] PDF reports include utilization summaries, telemetry rows, repeated table headers, and page numbers.
- [x] Exported rows contain the actual stored CPU, RAM, disk, network, uptime, OS, and agent-version fields.
- [x] Raw metric samples older than seven days are deleted at server startup.
- [x] SQLite backup uses the online backup API and passes an integrity check.
- [x] Restore requires an explicit `-Force` option and creates a safety backup first.
- [x] Dashboard includes real machine/range report controls.

Create a backup from the project root:

```powershell
.\scripts\backup-syswatch.ps1
```

To restore, stop SysWatch first and explicitly select a backup:

```powershell
.\scripts\restore-syswatch.ps1 -BackupPath ".\server\backups\syswatch-YYYYMMDD-HHMMSS.db" -Force
```

## Sprint 6 completion check

- [x] One setup script creates both Python environments, installs dependencies, and builds the dashboard.
- [x] One verification script runs compilation checks, eight backend tests, dependency checks, and the production build.
- [x] Local mode binds only to `127.0.0.1` by default.
- [x] Explicit `-Lan` mode binds to `0.0.0.0` and displays the no-login trusted-network warning.
- [x] The production dashboard and `/api/health` are served together on port 8000.
- [x] Browser responses include content-type, frame, referrer, permissions, and content-security protections.
- [x] Background start/stop scripts work without leaving visible terminal windows.
- [ ] Install from a clean checkout on a second physical computer using only this README.
- [ ] Connect a second physical agent and complete the full LAN presentation flow.

The local Sprint 6 acceptance checks pass. The two remaining items require another computer or group member and cannot be validated by running a second process on the same PC.

## Sprint 7 completion check

- [x] A responsive landing/marketing page is served at `/`.
- [x] The monitoring interface is available directly at `/dashboard` and remains refresh-safe.
- [x] The page explains real implemented features without invented statistics, customers, or testimonials.
- [x] The agent → FastAPI/SQLite → dashboard workflow is explained in three steps.
- [x] Local-first deployment and trusted-network limitations are stated clearly.
- [x] Desktop and mobile layouts pass browser-level visual checks.
- [x] Landing and dashboard routes use distinct descriptive browser titles.
- [x] Existing `/api` endpoints and dashboard behavior remain unchanged.

Sprint 7 intentionally excludes pricing, payment, contact-form storage, tracking analytics, and public-cloud publication.

## Sprint 8 completion check

- [x] The first-run flow creates exactly one initial Administrator.
- [x] Passwords are salted and hashed with scrypt; plaintext passwords are never stored.
- [x] Login creates an opaque, hashed, expiring HttpOnly session and logout invalidates it.
- [x] Unauthenticated monitoring API requests return HTTP 401.
- [x] Viewers can read metrics, history, alerts, and reports.
- [x] Viewers receive HTTP 403 for alert-rule changes, user creation, and machine registration.
- [x] Administrators can create/disable users, configure alerts, acknowledge alerts, and revoke agent keys.
- [x] New agents require an owner-generated, single-use device code that expires after 15 minutes.
- [x] Backend authorization and enrollment behavior are covered by the automated test suite.
- [x] Admin and Viewer browser flows pass UI verification with zero current-page console errors.

Sprint 8 intentionally excludes social login, password-reset email, multi-factor authentication, and additional role types.

## Sprint 9 cloud-readiness check

- [x] SQLite remains the default database for local/LAN installations.
- [x] A secret `DATABASE_URL` switches the same application to PostgreSQL.
- [x] PostgreSQL schema and query-placeholder compatibility are covered by automated tests.
- [x] The PostgreSQL driver is declared and passes dependency validation.
- [x] A multi-stage Docker build compiles React and packages it with FastAPI.
- [x] `render.yaml` defines one free Docker web service, HTTPS-only cookies, health checks, and secret inputs.
- [x] Public first-run Admin creation can require a generated `SYSWATCH_SETUP_TOKEN`.
- [x] SQLite-only backup/restore commands stop with a clear message in PostgreSQL mode.
- [x] Render + Supabase setup, remote-agent steps, retention, and free-tier limits are documented.
- [ ] Create the Supabase project and add its secret Session pooler URL to Render.
- [ ] Connect a private Git repository and complete the first Render deployment.
- [ ] Submit from a real remote agent and verify records survive a redeploy.

The repository is cloud-ready, but the last three checks require the project owner's external accounts and deployment credentials. Do not put the Supabase URL, database password, setup token, or agent keys in source control.

## Sprint 10 public-deployment hardening check

- [x] Login attempts are limited to 5 per username every 5 minutes.
- [x] Initial setup attempts are limited to 10 every 10 minutes.
- [x] Agent registration is limited to 30 requests per identity every minute.
- [x] Each machine can submit up to 120 telemetry requests per minute; the normal agent sends only 2.
- [x] Enrollment-token creation is limited to 20 per Administrator every hour.
- [x] Limited requests return HTTP 429 and a standard `Retry-After` header.
- [x] Expired sessions are removed at startup, and old device-link records are retained briefly for status reporting before cleanup.
- [x] Rate-limit and security-cleanup behavior is covered by the automated test suite.

These controls are process-local and fit the current single-instance local or Render demo deployment. A future multi-instance production deployment should move rate-limit state to a shared store such as Redis.

## Sprint 11 self-service ownership check

- [x] Visitors can create a regular User account from the sign-in screen after initial Platform Admin setup.
- [x] Public registration always creates a regular User; it cannot create a Platform Admin.
- [x] The existing Administrator is presented as the Platform Administrator.
- [x] Every newly enrolled machine is linked to the User who generated its one-time token.
- [x] Existing machines are safely assigned to the first Platform Administrator during migration.
- [x] Users see only their owned machines, metric history, alerts, latest reading, and CSV rows.
- [x] Users can acknowledge their own alerts and revoke their own agent keys.
- [x] Different Users can own computers with the same hostname on newly created and migrated databases.
- [x] Cross-user list, history, report, and revocation isolation is covered by automated tests.

This sprint intentionally keeps username-based registration for the local prototype. Email verification, password-reset email, saved browser-only health checks, and the one-click Windows installer remain later sprints.

## Sprint 12 quick-health-check and landing-page check

- [x] The public homepage leads with an Ookla-style **Start** interaction instead of requiring an account.
- [x] The temporary check measures same-origin API latency, browser frame responsiveness, and a short JavaScript compute sample.
- [x] Results show an overall estimate, individual measurements, detected browser, logical processors, and reported memory when supported.
- [x] The page gives a result-specific recommendation and supports an immediate retest.
- [x] The page clearly states that browser checks cannot read actual Windows CPU, RAM, disk, temperature, processes, or files.
- [x] Anonymous Sprint 12 results remain in browser memory only and are not saved to the database.
- [x] The redesigned landing page explains Quick Check versus optional Full Monitoring, the three-step journey, and privacy behavior.
- [x] Public metadata now describes the quick computer health check rather than the previous local-only positioning.
- [x] The interaction and result layout are responsive and keyboard-operable.

Saving and comparing quick-check results belongs to Sprint 13. Actual full system metrics still require the SysWatch Agent; a one-click Windows installer belongs to Sprint 15.

## Sprint 13 saved-results and account check

- [x] Signed-in Users can explicitly save a completed Quick Health Check from the public homepage.
- [x] Anonymous checks remain temporary and offer a sign-in path instead of silently storing data.
- [x] Saved checks include the overall score, latency, responsiveness, compute estimate, browser, processor count, reported memory, and server timestamp.
- [x] Each User can retrieve only their own saved check history.
- [x] The dashboard shows the latest score, change from the previous saved check, and the three retained results.
- [x] Account settings let a User update their display name.
- [x] Password changes require the current password, require a different new password of at least 10 characters, and sign out all existing sessions.
- [x] Saved-result isolation and profile/password behavior are covered by automated tests.

Email-based recovery, email verification, and account deletion remain part of the public-deployment security sprint because they require an outbound email provider and a finalized retention policy.

## Sprint 14 simplified device-linking check

- [x] Every signed-in User can generate a human-readable `XXXX-XXXX-XXXX` device code.
- [x] Device codes use an ambiguity-safe alphabet, expire after 15 minutes, and work once.
- [x] Only a hash of the code is stored in the database.
- [x] The dashboard polls a request ID—not the secret code—and shows Waiting, Connected, or Expired status.
- [x] A User cannot inspect another User's device-link request.
- [x] The agent accepts `--device-code` and `SYSWATCH_DEVICE_CODE` while retaining the old enrollment option as a compatibility alias.
- [x] A successfully linked machine remains owner-scoped and appears automatically in the User's dashboard.
- [x] The dashboard provides a copy button and an exact first-run command.

## Sprint 15 Windows monitor installer check

- [x] The dashboard provides an authenticated Windows monitor download.
- [x] The ZIP contains a self-contained `SysWatchAgent.exe`; the monitored computer does not need Python.
- [x] `Install-SysWatch.cmd` asks for the displayed server address and device code without requiring PowerShell commands from the User.
- [x] The installer links the computer, stores credentials under the current User's local AppData, and starts monitoring immediately.
- [x] Monitoring starts hidden on later Windows sign-ins through the current User's startup registry entry.
- [x] Installation does not require Administrator privileges.
- [x] The bundle provides an uninstall option; local credentials are retained by default to support a safe reinstall.
- [x] The executable and five-file ZIP contents were built and validated on Windows.

Build or refresh the downloadable bundle from the repository root:

```powershell
.\scripts\build-agent-installer.ps1
```

The generated file is `server/downloads/SysWatch-Agent-Windows.zip`. This development build is not code-signed, so Windows SmartScreen may show an Unknown Publisher warning. A trusted code-signing certificate and hosted update channel belong in the production-release sprint.

## Sprint 16 Platform Admin portal check

- [x] Platform Admin receives a separate portal section that regular Users cannot access.
- [x] Summary cards show total/active Users, owned/online computers, telemetry samples, and saved quick checks.
- [x] The User directory supports instant search by display name, username, or role.
- [x] Each User row shows role, account state, and owned-device count.
- [x] Platform Admin can suspend and reactivate accounts; suspension invalidates the User's active sessions.
- [x] An Administrator cannot suspend their own account or leave the platform without an active Platform Admin.
- [x] Durable audit records cover initial setup, registration, managed-user creation, suspension/reactivation, alert-rule changes, and agent-key revocation.
- [x] Audit records identify the actor and target without storing passwords or agent keys.
- [x] Platform endpoints reject regular User access and are covered by automated tests.

The Platform Admin manages the service itself. Regular Users still own their saved checks, device codes, computers, and monitoring data.

## Sprint 16.1 responsive stabilization check

- [x] Dashboard and topbar share a fluid, centered content width that uses large screens without oversized side gutters.
- [x] Wide two-column panels collapse before their contents become cramped.
- [x] Cards use their natural content height instead of creating artificial white space.
- [x] Installer actions, forms, history, admin controls, and tables adapt to phone widths.
- [x] Landing sections use tighter responsive spacing and avoid oversized empty bands.
- [x] Signed-in Quick Health Checks save automatically and return to saved history.
- [x] Private API responses are not browser-cached, keeping account state current.
- [x] The complete backend, dependency, agent, and production frontend verification passes.

## Sprint 17 public-release security foundation check

- [x] Regular Users can permanently delete their own account only after entering the current password, typing `DELETE`, and accepting a final confirmation.
- [x] Account deletion removes owned computers, telemetry samples, alerts, pending device codes, saved Quick Health Checks, and active sessions through enforced database relationships.
- [x] The deletion audit record remains without retaining the deleted database user ID; the username is retained in the operational audit trail.
- [x] Platform Admin accounts cannot use self-service deletion, preventing accidental loss of platform control.
- [x] SQLite foreign-key enforcement is enabled on every application connection, matching PostgreSQL cascade behavior.
- [x] Public responses include content, framing, referrer, permissions, opener, and cross-domain policy headers; HSTS is enabled when secure cookies are configured.
- [x] Automated tests cover wrong-password rejection, complete owner-data cleanup, audit retention, Admin protection, and security headers.

Telemetry samples still use the existing seven-day retention policy. Email verification, password-reset email, and the first live Render/Supabase deployment remain external-account tasks for the next public-release sprint.

## Sprint 18A email identity and recovery foundation check

- [x] Existing accounts migrate safely with nullable email fields and remain usable.
- [x] Email addresses are normalized and protected by a unique database index.
- [x] Verification and password-reset tokens are random, stored only as hashes, expire, and work once.
- [x] Forgot-password responses are identical for existing and unknown email addresses.
- [x] A successful password reset invalidates every previous session.
- [x] Local development messages are written outside source control to `server/data/email-outbox.log`.
- [x] Expired and consumed account tokens are removed by the existing security cleanup.
- [x] Automated tests cover verification, reset, token reuse, raw-token non-storage, and legacy migration.

Sprint 18A provides the backend security foundation. Sprint 18B exposes it through registration, account settings, verification links, and forgot/reset-password screens while retaining the credential-free local outbox.

For local development, inspect the latest generated verification or reset message with:

```powershell
Get-Content .\server\data\email-outbox.log -Tail 1
```

## Sprint 18B local email recovery experience check

- [x] The public registration form requires an email and automatically creates a verification message.
- [x] Account settings show the saved address, verification state, and a resend action.
- [x] The sign-in screen includes a forgot-password flow with an account-enumeration-safe response.
- [x] Verification and reset links are handled directly by the dashboard access screen.
- [x] Password reset requires matching passwords and returns the User to sign-in after invalidating old sessions.
- [x] Local email delivery remains credential-free in `server/data/email-outbox.log`.

To test locally, register or request a reset, copy the link from the latest outbox line, and open it in the browser. A real transactional email provider is intentionally deferred until public deployment; it is not required for local-first use.

## Sprint 19 understandable computer health check

- [x] The dashboard calculates a 0-100 computer-health score from actual installed-monitor telemetry.
- [x] Offline monitors, unavailable services, and missing samples cannot be presented as healthy.
- [x] CPU, memory, and system-drive capacity receive clear Normal, Review, or Act now states.
- [x] Every metric includes a plain-language explanation and a safe next action.
- [x] Unresolved alerts reduce the score and place the computer in a needs-attention state.
- [x] System-drive percentage is correctly described as occupied capacity, not disk activity.
- [x] Actual Windows health is visually and verbally separated from the browser-only Quick Health Check.

The score summarizes the latest reading with fixed, visible rules. Sprint 20 can now add an application-level cause when the device owner explicitly enables process diagnostics.

## Sprint 20 opt-in process cause finder check

- [x] Process diagnostics are disabled by default and require a clear Yes choice in the Windows installer.
- [x] Existing agent configuration files remain compatible and default to privacy mode.
- [x] Enabled agents submit at most ten top-process records with name, PID, CPU share, and memory usage.
- [x] Command lines, executable paths, usernames, window titles, open files, and file contents are not collected.
- [x] Process measurements inherit owner isolation, account deletion, and the existing seven-day telemetry retention.
- [x] The dashboard shows highest-CPU and highest-memory applications separately.
- [x] High-resource health recommendations reference the measured application while warning the User not to close an unknown or essential process.
- [x] Automated API coverage verifies the exact allowed process fields and the production frontend build succeeds.

To enable the feature without terminal commands, download and run the Windows monitor installer again and answer **Yes** when asked about process diagnostics. An already connected computer reuses its saved registration, so it does not need another device code. Running the installer again and answering **No** disables process diagnostics while keeping general CPU, memory, storage, network, uptime, alert, and history monitoring active.

## Sprint 21 better Windows performance metrics check

- [x] Available memory is shown separately from used memory.
- [x] Disk read and write counters are translated into current bytes-per-second activity.
- [x] Network received and sent totals are translated into current download and upload rates.
- [x] The first sample, non-forward timestamps, and reset counters produce zero instead of a false activity spike.
- [x] Every accessible drive reports occupied percentage, total capacity, and free space.
- [x] Drive collection excludes file names, directory contents, and volume contents.
- [x] Older agent payloads remain valid with zero activity and an empty drive list.
- [x] Automated tests verify counter-rate math and per-drive API delivery.

Network and disk activity are calculated by comparing consecutive cumulative Windows counters. They become meaningful after the updated monitor submits at least two samples.

## Sprint 22 opt-in Windows reliability events check

- [x] Windows reliability monitoring is a separate installer choice and is disabled by default.
- [x] The agent reads only recent critical/error metadata from the System and Application channels.
- [x] Stored fields are limited to provider, event ID, record ID, severity, channel, and timestamps.
- [x] Full Event Viewer messages, event data, usernames, paths, command lines, and file contents are excluded.
- [x] Repeated samples deduplicate events using the machine, channel, and Windows record ID.
- [x] Reliability records inherit device ownership, account deletion, and seven-day retention.
- [x] The dashboard explains common unexpected shutdown, application failure, service failure, and storage events.
- [x] Empty enabled monitoring shows a clear state instead of inventing a problem.
- [x] Automated tests cover deduplication, allowed fields, API delivery, and the enabled-state flag.

To enable or disable it without commands, rerun the Windows monitor installer and answer the **Windows reliability monitoring** question. Existing installer registrations are reused.

## Sprint 23 guided troubleshooting check

- [x] Users can choose slow computer, high memory, low storage, slow internet, or crash/restart concerns.
- [x] Guides use the selected device's actual monitor status, CPU, memory, storage, disk/network activity, and available diagnostics.
- [x] Process names appear only when the owner previously opted in to process diagnostics.
- [x] Crash guidance uses only the limited, opted-in Windows reliability metadata.
- [x] Internet guidance distinguishes current transfer activity, browser latency, and a true ISP capacity speed test.
- [x] Offline and missing data are labeled rather than treated as current measurements.
- [x] Steps avoid automatic repairs, process killing, file deletion, service changes, and unsupported root-cause claims.
- [x] The troubleshooting layout adapts from five choices on wide screens to one choice per row on phones.

Sprint 23 changes only the dashboard and server release version. Computers already running the version 0.22.0 monitor do not need to reinstall for guided troubleshooting.

## Sprint 24 personal performance baseline check

- [x] Every selected computer receives separate 24-hour and seven-day baselines.
- [x] Baselines require at least 20 owner-scoped samples before displaying comparisons.
- [x] CPU, memory, combined disk activity, and combined network activity show current, typical, and usual-high values.
- [x] Typical uses the median and usual high uses the 90th percentile, with the sample count displayed.
- [x] Current readings are labeled within usual range, above usual, or unusually high using transparent rules.
- [x] A User cannot include another owner's machine history in a baseline.
- [x] Personal normal behavior is explicitly separated from fixed health and safety thresholds.
- [x] Automated tests verify readiness, statistics, and owner isolation.

Sprint 24 is calculated from existing retained telemetry and does not require a new monitor installation. Keep the monitor running for at least 20 samples; a longer seven-day history provides better context.

## Sprint 25 multi-metric alerts check

- [x] Alert rules cover sustained CPU, memory, and storage conditions plus monitor offline state.
- [x] Optional disk and network activity rules are available but disabled by default to avoid noisy alerts.
- [x] Each metric keeps the existing active, acknowledged, and resolved lifecycle without duplicate unresolved alerts.
- [x] The Platform Administrator can configure thresholds, duration, severity, and enabled state from a responsive rule grid.
- [x] Percentage thresholds cannot exceed 100; offline and activity rules use their own safe limits and units.
- [x] Disabling a rule resolves its currently unresolved alerts.
- [x] Offline alerts recover automatically after the monitor sends a new sample.

Sprint 25 uses telemetry already collected by monitor version 0.22.0, so connected computers do not need to reinstall the Windows monitor.

## Sprint 26 alert explanations and notification preferences check

- [x] Every alert explains what the condition means in plain language.
- [x] Every alert provides one cautious next step and states when SysWatch will not change the computer automatically.
- [x] Each account has private preferences for critical and warning browser notifications.
- [x] Browser notifications are off by default and require explicit browser permission.
- [x] Existing alerts do not create a notification burst when the dashboard first opens.
- [x] New notifications appear only while the dashboard is open; local-first mode does not claim email, SMS, or background push delivery.

Configure this feature under **Account → Alert notifications**. Alert explanations are always visible in the Alerts section even when browser notifications remain disabled. Sprint 26 does not require another Windows monitor installation.

## Sprint 27 alert history and filters check

- [x] Alert history can be filtered by status, severity, and owned computer.
- [x] The API validates filter values, caps request size, and preserves owner isolation.
- [x] The dashboard loads up to 500 recent alert records but initially renders only eight to stay compact.
- [x] **Show 8 more** reveals additional matching records without creating a very long initial page.
- [x] Every record shows its opened, acknowledged, and resolved timeline.
- [x] Empty filter results explain how to return to a broader result set.
- [x] Historical alerts are retained; this sprint does not silently delete incident records.

Use the controls at the top of the **Alerts** panel. The unresolved counter remains a workspace-wide count while the matching-record label describes the current filters. Sprint 27 is a server/dashboard update and does not require reinstalling the Windows monitor.

## Sprint 28 owned-device management check

- [x] A device owner can assign an understandable display name without changing the real Windows hostname.
- [x] Rename, revoke-key, and permanent-remove actions are grouped in the Machines panel.
- [x] Other Users receive HTTP 404 for rename, revoke, and remove attempts against devices they do not own.
- [x] Permanent removal requires a clear browser confirmation describing the telemetry and alert deletion.
- [x] Removing a computer cascades only its telemetry, reliability events, and alerts and invalidates its old agent credentials.
- [x] Rename and removal actions are recorded in the Platform Administrator audit log without storing device secrets.
- [x] Removing the selected computer automatically selects another owned device when available.

Use **Machines → Rename** to change only the dashboard label. Use **Revoke key** when the computer record and history should remain but its current monitor must stop reporting. Use **Remove** only when the owned device and all of its stored monitoring data should be permanently deleted.

## Sprint 29 monitoring coverage and data gaps check

- [x] The history panel shows received samples against the expected 30-second schedule.
- [x] Coverage begins at the first available sample in the selected range so newly connected computers are not penalized for time before setup.
- [x] The largest collection gap includes the time from the latest saved sample to now.
- [x] Complete, partial, sparse, and no-data states use distinct plain-language explanations.
- [x] Missing samples are never described as healthy or idle computer time.
- [x] Coverage is owner-scoped and supports one-hour, 24-hour, and seven-day API ranges.
- [x] Coverage refreshes automatically without requiring another Windows monitor version.

Coverage describes the reliability of the stored history, not the health of the computer. A low result usually means the computer was off, the Windows monitor stopped, or the server could not receive samples during part of the range.

## Sprint 30 agent compatibility and update guidance check

- [x] The API/server release version is clearly separated from the Windows monitor version.
- [x] The server publishes the recommended `0.22.0` and minimum supported `0.4.0` monitor versions to signed-in Users.
- [x] Every reported monitor is classified as current, update available, unsupported, or waiting for a version.
- [x] Version comparison uses semantic numeric parts rather than unsafe text ordering.
- [x] The Host details and Agent setup panels show the installed version and compatibility state.
- [x] Update guidance reuses an existing device registration unless its key was revoked.
- [x] SysWatch never silently replaces or executes a downloaded monitor update.

The web/API and Windows monitor have independent release numbers. Server `0.30.0` with monitor `0.22.0` is expected and current. Download and rerun the installer only when the Agent setup panel explicitly reports an available or required update.

## Sprint 31 telemetry privacy controls check

- [x] A device owner can clear stored metric samples, reliability events, and alerts without removing the computer.
- [x] The destructive action requires typing `CLEAR` exactly in the dashboard and in the validated API body.
- [x] Other Users receive HTTP 404 and cannot infer or clear another owner's device data.
- [x] The agent key and machine registration remain valid after history is cleared.
- [x] The next valid agent report starts a new history automatically.
- [x] The action returns and audits deletion counts without storing telemetry values or secrets.
- [x] Rename, revoke key, clear data, and remove remain visually distinct actions.

Use **Machines → Clear data** when the computer should remain connected but its saved monitoring history should be erased. Use **Remove** only when both the registration and history should be permanently deleted. Clearing data cannot be undone, so create a database backup first if the records may still be needed.

## Sprint 32 plain-language 24-hour recap check

- [x] Every owned computer has a compact 24-hour recap on the dashboard.
- [x] CPU and memory averages are shown separately from their highest saved readings.
- [x] Storage peak, monitoring coverage, active alerts, and limited reliability-event counts are included.
- [x] Active alerts and reliability events take priority over a reassuring resource summary.
- [x] A brief high reading is labeled as context rather than proof of a sustained fault.
- [x] Missing telemetry is not counted or described as healthy or idle time.
- [x] Computers with no recent data receive clear automatic-monitoring guidance.
- [x] Daily recap access is owner-scoped and another User receives HTTP 404.

The recap appears below the latest Windows health card. It uses only the private data SysWatch already retained for that computer; no new agent permission, command, or reinstall is needed. It is an explanation aid, not a hardware diagnosis.

## Sprint 33 incident context timeline check

- [x] Alert openings appear as amber markers on the visible CPU and memory history chart.
- [x] Opted-in Windows reliability events appear as separate purple markers.
- [x] Every alert offers an expandable owner-scoped **View context** action.
- [x] Context covers ten minutes before and after the alert opened and is capped to a bounded sample count.
- [x] Before, near-alert, and after snapshots compare CPU, memory, and storage readings.
- [x] A nearby top CPU or memory process is shown only when process diagnostics were already enabled.
- [x] The dashboard explicitly states that timing and process ranking do not prove causation.
- [x] Missing incident samples have an honest empty state and another User receives HTTP 404.

Use **Alerts → View context** to inspect the evidence around an incident. The feature does not collect any new data and does not diagnose, close applications, or change Windows settings. Sprint 35 later updates the recommended monitor to `0.23.0`.

## Sprint 34 first-run onboarding checklist

- [x] New accounts receive an automatic Getting started checklist in the dashboard.
- [x] Account, Quick Health Check, computer connection, and first telemetry progress comes from real saved state.
- [x] Every incomplete step links directly to the relevant one-page dashboard section.
- [x] The checklist explains that the Windows installer runs once and later reporting is automatic.
- [x] Users can collapse and reopen setup guidance without changing account or monitoring data.
- [x] Collapsed state is stored only in the current browser and is separated by account ID.
- [x] The checklist waits for initial requests before evaluating progress and disappears when all required steps are complete.
- [x] Four columns reduce to two on tablets and one on phones.

No command is required for ordinary use. Run the browser check directly in the dashboard, then use **Agent setup** to install the Windows monitor once. After registration, SysWatch receives new readings automatically while the monitor and local server are running.

## Sprint 35 Windows installer and startup hardening check

- [x] The packaged executable reports monitor version `0.23.0`.
- [x] Install and repair run a staged one-sample check before replacing an existing executable.
- [x] A failed check leaves the currently installed monitor untouched.
- [x] Replacement uses a temporary backup and restores it if the updated monitor does not remain running.
- [x] Existing process-diagnostic and reliability-monitoring choices become the repair defaults.
- [x] The installer verifies the background process and records version, mode, startup, and verification state in its local receipt.
- [x] Uninstall explicitly asks whether credentials and logs should be kept and explains that dashboard removal is separate.
- [x] A device code can migrate the same owned hostname from manual setup to the installer while preserving its machine ID and history and rotating the old key.
- [x] The downloadable ZIP was rebuilt with the current executable and install/uninstall scripts.

Server/web `0.35.0` recommends Windows monitor `0.23.0`. Existing `0.22.0` installations remain supported and continue reporting, but **Agent setup** shows an update is available. Download and rerun the installer to update; an existing valid registration is reused, so no new device code is required unless its key was revoked or the device was removed.

## Windows monitor 0.24.0

Monitor `0.24.0` can reconnect a computer after **Revoke key** or **Remove**: rerun the installer and, when the saved connection is rejected, it asks for a new device code. Agent setup recommends `0.24.0`; `0.23.0` and older supported versions keep reporting and show an update is available. In the cloud, the download comes from `SYSWATCH_AGENT_DOWNLOAD_URL` (see CLOUD_DEPLOYMENT.md).

Monitor `0.24.1` writes each message to `%LOCALAPPDATA%\SysWatch\agent.log` as it happens; `0.24.0` and earlier held their output in memory, so the log stayed empty while the monitor ran. Agent setup now recommends `0.24.1`.

## Sprint 36 retention and backup controls check

- [x] Platform Admin shows the database backend, file size, retained telemetry, policy, cleanup eligibility, and recent backups.
- [x] Local SQLite backups use the online backup API and must pass `PRAGMA integrity_check` before appearing as verified.
- [x] Backup creation and downloads require Platform Admin access.
- [x] Backup downloads are limited to files returned by the safe backup inventory.
- [x] PostgreSQL deployments show provider/`pg_dump` guidance instead of offering a misleading SQLite action.
- [x] Seven-day cleanup requires typing `PRUNE` exactly and returns separate telemetry and reliability-event deletion counts.
- [x] Backup and retention actions are recorded in the audit log without copying telemetry or credentials.
- [x] Automated coverage uses temporary databases and does not clear the active SysWatch data.

Use **Platform Admin → Database maintenance** for routine status, verified backup creation/download, and eligible-record cleanup. Restore is deliberately not available while the web server is live. Stop SysWatch first, then use the documented `restore-syswatch.ps1 -Force` workflow so a pre-restore safety backup can be created.

## Sprint 37 public release readiness and privacy center check

- [x] `/privacy` and `/terms` are readable public pages and work when opened directly.
- [x] The landing page and dashboard link to the legal pages without forcing an existing User through the home page.
- [x] The dashboard explains standard telemetry and the limited optional process/reliability fields for the selected computer.
- [x] Users can reach device-data clearing and account deletion controls from the privacy center.
- [x] Platform Admin sees individual PostgreSQL, HTTPS, secure-cookie, setup-secret, installer, email, and legal-page checks.
- [x] Local-first mode remains available when public requirements are incomplete.
- [x] `SYSWATCH_PUBLIC_DEPLOYMENT=true` refuses startup when any readiness check fails.
- [x] Transactional email is shown as incomplete rather than treating the local outbox as public delivery.

Keep `SYSWATCH_PUBLIC_DEPLOYMENT=false` for the current local/LAN system. The readiness panel is planning evidence, not a claim that the service is already safe for public users. Sprint 37 intentionally blocks public mode until real email verification and password-reset delivery are implemented.

## Sprint 38 transactional email delivery check

- [x] Local-first installations still write verification and reset messages to the ignored JSON-lines outbox.
- [x] Public deployments can select authenticated SMTP without adding a provider-specific package.
- [x] Both STARTTLS and implicit TLS transports use certificate verification and a 15-second connection timeout.
- [x] SMTP host, username, password, and authorized sender stay in environment secrets.
- [x] Existing account links remain random, hashed in storage, expiring, and single-use.
- [x] Forgot-password responses stay identical for unknown accounts and provider failures.
- [x] Explicit resend requests report temporary provider failures without exposing credentials or raw tokens.
- [x] Public readiness passes email only when authenticated SMTP configuration is complete.
- [x] Automated tests mock the SMTP connection and never contact an external provider.

Local development needs no changes: keep `SYSWATCH_EMAIL_DELIVERY=local` and inspect `server/data/email-outbox.log`. For a future public deployment, set `SYSWATCH_EMAIL_DELIVERY=smtp`, add the provider host/port/credentials, authorize `SYSWATCH_SMTP_FROM`, and keep `SYSWATCH_PUBLIC_DEPLOYMENT=false` until the complete Admin readiness checklist passes.

## Sprint 39 dashboard polish, email design, and dark mode check

- [x] Overview shows "Needs your attention" (open alerts, critical first) with a View button that opens the filtered Alerts page.
- [x] Overview health panel shows CPU, memory, and drive meters; only items that need action get full explanation cards.
- [x] Reliability shows a stability verdict, counts by type, and a day-by-day timeline.
- [x] Alerts shows active, acknowledged, resolved this week, and average time to resolve.
- [x] Reports previews what the CSV/PDF will contain for 24 hours or 7 days.
- [x] Baseline cards show a range bar (typical, usual high, now).
- [x] The finished setup checklist stays available with a Hide checklist button.
- [x] Email alerts and the weekly summary are sent automatically; all emails have a designed HTML version.
- [x] Light, dark, and automatic appearance; the smallest text is 11 px.
- [x] `App.tsx` split into one file per page; 13 web app tests run in CI.

