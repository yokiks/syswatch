# SysWatch - System Plan

## 1. Project direction

SysWatch is a centralized system-monitoring and performance-management web application. A small agent runs on each monitored Windows computer, collects metrics, and sends them to one central server. Administrators use a browser dashboard to view current status, history, alerts, and reports.

Recommended first target: a **local/LAN MVP**. It has no monthly hosting cost, works even when the internet is unavailable, and keeps machine telemetry inside the school or office network. The same application can later be deployed to a free cloud host for demonstrations and off-site access.

## 2. Recommended programming languages and stack

### Monitoring agent and backend

- **Python 3.12+**
- **psutil** for CPU, RAM, disk, network, uptime, and process/system data
- **FastAPI** for REST endpoints and WebSocket updates
- **SQLAlchemy + Alembic** for database access and migrations
- **Pydantic** for validation

Python is the best fit because system telemetry is the core of the project. `psutil` supports Windows well, while FastAPI keeps the API relatively simple and typed.

### Frontend

- **TypeScript**
- **React + Vite**
- A chart library such as Recharts
- Plain CSS or Tailwind CSS, depending on the team's familiarity

Use TypeScript rather than plain JavaScript so metric payloads, alert rules, and user roles have clear types.

### Database

- **SQLite** for local/LAN development and the first deployment
- **PostgreSQL** when deployed to the cloud or when many machines/users are expected

Do not store a cloud deployment's data in a local SQLite file on a free web-service container. Free containers commonly use an ephemeral filesystem.

## 3. Architecture

```text
Monitored Windows PC
  Python Agent (psutil, every 30 seconds)
             |
             | HTTPS POST /api/v1/agent/metrics
             v
Central FastAPI Server -----> SQLite (local) / PostgreSQL (cloud)
             |
             | REST for history + WebSocket for latest readings
             v
React Monitoring Dashboard
```

The dashboard must not attempt to read another computer directly. Each agent pushes only the permitted telemetry to the central API.

## 4. MVP scope

### Include

1. Agent authentication using a unique key for every monitored computer.
2. Machine registration, agent key creation, revocation, and last-seen status.
3. CPU utilization.
4. RAM used, available, and utilization.
5. Disk capacity, free space, and utilization per drive.
6. Network bytes sent/received and calculated rate.
7. Machine uptime, operating system, hostname, and agent version.
8. Current dashboard and per-machine detail page.
9. Historical charts for 24 hours and 7 days.
10. Configurable threshold rules with severity and minimum duration.
11. Active, acknowledged, and resolved alert states.
12. CSV performance report/export.
13. Audit log for administrative changes.

### Defer until after the MVP

- Automatic performance tuning.
- Remote commands, process killing, and remote desktop control.
- Machine-learning anomaly detection.
- Email/SMS notification integrations.
- Complex PDF report generation.

Automatic tuning changes another computer. It requires stronger authorization, rollback, audit, and safety controls, so it should not be part of the first version.

## 5. Suggested screens

1. **Overview** - online/offline/critical counts, alert summary, and machine list.
2. **Machine details** - current metrics, charts, drives, uptime, and active alerts.
3. **Alerts** - filters, severity, opened/resolved time, acknowledgement, and notes.
4. **Alert rules** - metric, operator, threshold, minimum duration, severity, and enabled state.
5. **Reports** - machine, date range, summary, and CSV export.
6. **Agents/Machines** - registration, key revocation, last seen, and agent version.

Add **Login**, **Users**, and role-management screens only if the system will have multiple human users or will be accessible outside the trusted LAN.

## 6. Minimum data model

### users (optional; add with login/access-control sprint)

- id
- name
- email
- password_hash
- role (`admin` or `viewer`)
- is_active
- created_at

### machines

- id
- hostname
- display_name
- operating_system
- agent_version
- agent_key_hash
- status
- last_seen_at
- created_at

### metric_samples

- id
- machine_id
- captured_at
- cpu_percent
- ram_used_bytes
- ram_total_bytes
- ram_percent
- network_rx_bytes
- network_tx_bytes
- uptime_seconds

Use a separate `disk_samples` table because one machine can have multiple drives.

### disk_samples

- id
- metric_sample_id
- mount_point
- used_bytes
- total_bytes
- used_percent

### alert_rules

- id
- name
- metric
- comparison_operator
- threshold
- minimum_duration_seconds
- severity
- enabled

### alerts

- id
- machine_id
- alert_rule_id
- opened_at
- acknowledged_at
- acknowledged_by
- resolved_at
- status
- peak_value

### audit_logs

- id
- user_id
- action
- entity_type
- entity_id
- details_json
- created_at

## 7. API outline

### Agent endpoints

- `POST /api/v1/agent/register`
- `POST /api/v1/agent/heartbeat`
- `POST /api/v1/agent/metrics`
- `GET /api/v1/agent/config`

### Dashboard endpoints

- `GET /api/v1/dashboard/summary`
- `GET /api/v1/machines`
- `GET /api/v1/machines/{id}`
- `GET /api/v1/machines/{id}/metrics?from=&to=&interval=`
- `GET /api/v1/alerts`
- `POST /api/v1/alerts/{id}/acknowledge`
- `GET/POST/PATCH /api/v1/alert-rules`
- `GET /api/v1/reports/performance.csv`
- `WS /api/v1/live`

Optional access-control endpoint:

- `POST /api/v1/auth/login`

## 8. Sampling and data-retention policy

- Agent sampling interval: **30 seconds** for the MVP.
- Mark a machine offline after **90 seconds** without a heartbeat.
- Keep raw 30-second samples for **7 days**.
- Aggregate older samples into 5-minute or 1-hour summaries.
- Delete or archive data beyond the selected retention period.

This matters on free databases. At a rough 200 bytes per raw row, one machine sampled every 30 seconds creates about 2,880 rows per day before indexes and disk rows. Uncontrolled per-second collection will exhaust a small free database quickly.

## 9. Alert behavior

Example rule: CPU utilization is greater than 90% for 120 continuous seconds.

1. A single high sample does not immediately open an alert.
2. The server tracks when the threshold first became true.
3. It opens an alert only after the minimum duration is reached.
4. It does not create duplicates while the same alert remains active.
5. It resolves the alert after the metric returns to normal for a recovery period.
6. Every acknowledgement and rule change is audited.

## 10. Security requirements

- Generate a unique random key for every agent; store only its hash on the server.
- Permit agent keys to submit telemetry only, not call administrator endpoints.
- Use HTTPS outside a trusted LAN.
- Validate timestamps and payload ranges.
- Rate-limit registration and telemetry endpoints.
- Never let the agent execute a command received from the server in the MVP.
- Do not expose a local server by directly forwarding a router port. Use a private VPN such as Tailscale for remote private access.

If user login is added later:

- Hash user passwords with Argon2 or bcrypt.
- Use short-lived login tokens or secure server sessions.
- Apply role-based access checks on the backend, not only in the UI.
- Rate-limit login attempts.

## 11. Deployment recommendation

### Option A - Local/LAN (recommended first)

Run the following on one always-on Windows PC:

- FastAPI application
- compiled React frontend served by FastAPI or a local reverse proxy
- SQLite database
- scheduled database backup

Run the Python agent as a Windows service on each monitored computer. LAN users open the dashboard using the server PC's private IP address or local hostname.

Advantages:

- no hosting bill;
- no free-tier quota or sleep behavior;
- telemetry stays private;
- easiest database backup and demonstration.

Limitations:

- the host PC must stay powered on;
- access is limited to the LAN unless a private VPN is used;
- the host PC is a single point of failure.

### Option B - Free cloud demo

- Build the React frontend and serve it from the same FastAPI service.
- Deploy the service to Render Free.
- Use Supabase Free PostgreSQL for persistent data.
- Configure a strict 7-day retention job.

As of 30 October 2026, Render says free web services spin down after 15 minutes without inbound HTTP or WebSocket traffic, have 750 free instance hours per workspace per month, and use an ephemeral local filesystem. Its free Render PostgreSQL database expires after 30 days, so Supabase is a more practical demo database. Supabase Free includes a 500 MB database and pauses after one week of inactivity. These plans are suitable for a school demonstration, not production monitoring.

Official references:

- Render Free: https://render.com/docs/free
- Supabase pricing: https://supabase.com/pricing
- Tailscale pricing: https://tailscale.com/pricing

## 12. Sprint-by-sprint roadmap

Use one week per sprint. If the team is working part-time, make each sprint two weeks without adding more scope. Finish and demonstrate the current sprint before starting the next one.

### Sprint 0 - Agree on the MVP and prepare the project

**Goal:** Everyone can run the empty application on their own computer.

Do only these tasks:

1. Confirm that the first release is local/LAN and Windows-focused.
2. Create the `agent`, `server`, and `web` folders.
3. Set up FastAPI, React/TypeScript, SQLite, `.env.example`, and a short README.

**Demo:** Open the React page, call `GET /health`, and create/open the SQLite database.

**Done when:** Every member can follow the README from a clean checkout without receiving missing-dependency errors.

**Do not add yet:** login, charts, alerts, reports, or cloud hosting.

### Sprint 1 - First end-to-end metric

**Goal:** Display the current CPU and RAM of one computer.

Do only these tasks:

1. Build a Python agent that reads hostname, CPU, and RAM with `psutil` every 30 seconds.
2. Send the reading to one FastAPI endpoint and save it in SQLite.
3. Show the latest CPU and RAM values on one simple React page.

**Demo:** Run the agent, create CPU load, and show the dashboard value changing.

**Done when:** One agent can send at least 20 consecutive valid samples and the latest stored reading appears in the browser.

**Do not add yet:** multiple machines, authentication, polished design, charts, or WebSocket.

### Sprint 2 - Machine list and online/offline status

**Goal:** Monitor more than one computer and know whether each one is reachable.

Do only these tasks:

1. Add the `machines` table and give every agent a machine ID and unique key.
2. Create a machine-list page with hostname, CPU, RAM, last seen, and status.
3. Mark a machine offline after 90 seconds without a heartbeat.

**Demo:** Connect two computers, stop one agent, and show its status changing to offline.

**Done when:** Valid agents can submit data, invalid keys are rejected, and offline detection works consistently.

**Do not add yet:** user accounts, alert rules, reports, or remote commands.

### Sprint 3 - Disk, network, and history

**Goal:** Complete the basic monitoring data and show recent trends.

Do only these tasks:

1. Collect disk usage, bytes sent/received, uptime, OS, and agent version.
2. Add a machine-detail page.
3. Add CPU and RAM charts for the last hour and last 24 hours using REST queries.

**Demo:** Select one machine and explain its current readings and recent trend.

**Done when:** Values closely match Windows Task Manager and history queries return the correct time range.

**Do not add yet:** seven-day reports, alerts, automatic tuning, or cloud deployment.

### Sprint 4 - Alert lifecycle

**Goal:** Detect and manage one reliable performance alert.

Do only these tasks:

1. Support a CPU threshold, minimum duration, and severity.
2. Implement active, acknowledged, and resolved states without duplicate alerts.
3. Build a basic alerts page and audit acknowledgements.

**Demo:** Trigger high CPU, wait for the configured duration, acknowledge the alert, and show it resolving.

**Done when:** The same condition creates only one active alert and every state change has the correct timestamp.

**Do not add yet:** email/SMS, machine learning, many rule types, or automatic remediation.

### Sprint 5 - Reports, retention, and backup

**Goal:** Produce usable historical output without allowing the database to grow forever.

Do only these tasks:

1. Add machine and date-range filters plus CSV export.
2. Keep raw samples for seven days and aggregate or delete older data.
3. Add documented database backup and restore commands.

**Demo:** Export one machine's selected date range, run retention, and restore a backup.

**Done when:** Exported totals match the filtered records and the restored database opens successfully.

**Do not add yet:** complex PDF reports or predictive analytics.

### Sprint 6 - Stabilize and deploy on the LAN

**Goal:** Make the MVP repeatable, testable, and ready for presentation.

Do only these tasks:

1. Add loading/error states and tests for telemetry, offline status, alerts, and reports.
2. Package or document how to run the agent in the background on Windows.
3. Deploy the server on one LAN computer and complete the user and technical documentation.

**Demo:** Install from a clean checkout, connect at least two agents, and run the complete presentation flow.

**Done when:** The acceptance checklist passes and another group member can install the system using only the documentation.

**Do not add yet:** free-cloud hosting unless the LAN version is already stable.

### Optional Sprint 7 - Landing and marketing page

This is not required for the functional monitoring MVP. Add it for the project defense, portfolio presentation, onboarding, or a future public deployment.

**Goal:** Explain SysWatch clearly before the visitor enters the monitoring dashboard.

Do only these tasks:

1. Create a responsive landing page with a concise hero, core features, how the agent/server/dashboard flow works, local-first privacy messaging, and an `Open Dashboard` call to action.
2. Keep the landing page at `/` and move the monitoring interface to `/dashboard` without changing the API endpoints.
3. Add accessible navigation, favicon/title metadata, mobile layout, and honest screenshots or real product visuals.

**Demo:** A first-time visitor can explain what SysWatch does, who it is for, and how to open the dashboard after viewing one page.

**Done when:** The landing page works on desktop and mobile, contains no fake metrics or unsupported claims, and the existing dashboard remains fully functional.

**Do not add yet:** pricing, payment, contact-form backend, blog, analytics tracking, or elaborate animations.

### Optional Sprint 8 - User login and access control

Do this sprint only when the dashboard will have multiple human users or will be accessible outside the trusted LAN.

**Goal:** Protect the dashboard and separate configuration access from view-only access.

Do only these tasks:

1. Add login/logout and securely hashed passwords.
2. Add Admin and Viewer roles.
3. Restrict machine registration, key revocation, alert-rule changes, and user management to Admin.

**Demo:** Show that a Viewer can see metrics but cannot perform an Admin action.

**Done when:** Backend authorization tests prove that protected endpoints reject unauthenticated and unauthorized users.

**Do not add yet:** social login, password-reset email, multi-factor authentication, or additional role types.

### Optional Sprint 9 - Free-cloud demonstration

**Goal:** Make the stable MVP accessible outside the LAN for a temporary demo.

**Prerequisite:** Complete Optional Sprint 8 first. Do not publish an unprotected monitoring dashboard.

Do only these tasks:

1. Change the database configuration from SQLite to PostgreSQL without changing application features.
2. Deploy the FastAPI service and compiled React app to Render.
3. Connect Supabase, configure environment secrets, HTTPS, and retention.

**Demo:** A remote agent submits data and an authorized user opens the dashboard from another network.

**Done when:** No secrets are committed, redeploying does not erase database records, and the team understands the free-tier limitations.

### Optional Sprint 10 - Public-deployment hardening

**Goal:** Reduce brute-force and request-flood risk before exposing the demo URL.

Do only these tasks:

1. Rate-limit login, initial setup, and agent enrollment/registration requests.
2. Rate-limit telemetry per machine without affecting the normal 30-second sample interval.
3. Remove expired sessions and enrollment tokens, and test the `429 Retry-After` behavior.

**Demo:** Send repeated invalid login attempts, show the server returning HTTP 429, then verify normal signed-in and agent traffic still works.

**Done when:** Sensitive endpoints enforce documented limits, expired security records are cleaned, and automated tests cover both behaviors.

**Do not add yet:** Redis, CAPTCHA, third-party identity providers, or a multi-instance deployment.

### Sprint 11 - Self-service accounts and device ownership

**Goal:** Let visitors create a personal account while keeping every User's device telemetry private.

Do only these tasks:

1. Add public registration for the regular User role while retaining the existing Administrator as Platform Admin.
2. Assign every enrolled machine to the User who generated its one-time device code.
3. Enforce ownership across machine lists, history, alerts, reports, latest readings, and agent-key revocation.

**Demo:** Create two User accounts, enroll a machine for the first User, and prove that the second User cannot list, read, export, or revoke that machine.

**Done when:** Public registration cannot create an Administrator, existing data migrates safely, and automated tests prove cross-user isolation.

**Do not add yet:** email verification, browser-only health checks, password-reset email, or the Windows installer.

### Sprint 12 - Public Quick Health Check and landing page

**Goal:** Let any visitor run a useful, honest browser health estimate before creating an account.

Do only these tasks:

1. Replace the local-first landing hero with an interactive Start Health Check experience.
2. Measure API latency, browser responsiveness, and a short browser compute sample, then calculate and explain a temporary score.
3. Explain Quick Check versus Full Monitoring, including privacy and browser limitations.

**Demo:** Open the public homepage in a signed-out browser, run the check without an account, inspect the result breakdown, and run it again.

**Done when:** The check works without registration, anonymous results are not persisted, all claims match what the browser actually measures, and the page remains usable on mobile.

**Do not add yet:** download/upload speed transfer, saved result history, email collection, or the Windows installer.

### Sprint 13 - Saved results and account controls

**Goal:** Give signed-in Users a personal history without changing the anonymous first-run experience.

Do only these tasks:

1. Let a signed-in User explicitly save a completed Quick Health Check and view recent results with a score comparison.
2. Keep every saved result owner-scoped and leave anonymous results temporary.
3. Add display-name editing and secure current-password-confirmed password changes.

**Demo:** Run and save two checks while signed in, compare the scores in the dashboard, update the display name, and change the password before signing in again.

**Done when:** Cross-user history is inaccessible, anonymous checks are not persisted, and a password change invalidates all previous sessions.

**Do not add yet:** email verification, forgot-password email, account deletion, or the Windows installer.

### Sprint 14 - Simplified device linking

**Goal:** Replace long enrollment secrets with a short, owner-scoped linking experience that the future installer can use.

Do only these tasks:

1. Generate a human-readable, single-use, 15-minute device code for any signed-in User.
2. Let the agent register with `--device-code` while preserving compatibility with the previous enrollment option.
3. Show Waiting, Connected, or Expired status in the dashboard without exposing the code in status URLs.

**Demo:** Generate a code as one User, connect an unregistered agent, watch the dashboard change to Connected, and prove a different User cannot query the request.

**Done when:** The linked machine belongs to the code owner, codes are stored only as hashes, and status polling is owner-protected.

**Do not add yet:** executable packaging, background Windows service installation, automatic updates, or email delivery.

### Sprint 15 - Windows monitor installer

**Goal:** Let an ordinary Windows User connect a computer once without installing Python or typing terminal commands.

Do only these tasks:

1. Package the monitoring agent as a self-contained Windows executable and downloadable ZIP.
2. Provide a guided installer that accepts the dashboard's server address and one-time device code.
3. Start the monitor immediately and automatically at Windows sign-in, with a reversible uninstall path.

**Demo:** Download the ZIP while signed in, extract it on a different Windows computer, double-click `Install-SysWatch.cmd`, paste the address and code, and watch the device become Connected.

**Done when:** No Python or Administrator access is required on the monitored computer, startup is automatic, and uninstalling does not silently delete device credentials.

**Do not add yet:** code-signing purchases, silent fleet deployment, auto-update delivery, macOS/Linux installers, or a privileged Windows service.

### Sprint 16 - Platform Admin portal

**Goal:** Give the website operator a safe operational view without allowing public Users to manage the platform.

Do only these tasks:

1. Add platform totals, searchable User management, account suspension/reactivation, and per-User device counts.
2. Protect all Platform Admin endpoints by role and prevent self-suspension or removal of the last active Administrator.
3. Record important account, alert-rule, and agent-key actions in a durable audit trail without recording secrets.

**Demo:** Sign in as Platform Admin, search for a User, suspend the account, confirm its sessions stop working, reactivate it, and inspect both actions in the audit feed.

**Done when:** Regular Users receive HTTP 403 from admin endpoints, platform totals reflect database state, and automated tests cover management and audit behavior.

**Do not add yet:** direct password viewing, private agent-key viewing, unrestricted telemetry impersonation, billing, or production email workflows.

### Sprint 16.1 - Responsive stabilization

**Goal:** Remove layout friction and finish core User journeys before public deployment.

Do only these tasks:

1. Constrain overly wide desktop content and remove artificial card/section white space.
2. Stabilize tablet and phone layouts for dashboards, installer setup, tables, forms, and landing sections.
3. Verify signed-in Quick Health Check auto-save and fresh authentication state.

**Demo:** Use the landing page and every dashboard section at desktop, tablet, and phone widths; run a signed-in health check and confirm it appears in history.

**Done when:** Content stays readable without horizontal page overflow, controls remain usable on phones, and the full verification script passes.

**Do not add yet:** new product features or deployment-provider integrations during stabilization.

### Sprint 17 - Public-release security foundation

**Goal:** Give regular Users control over their stored monitoring data and strengthen the HTTP boundary before live deployment.

Do only these tasks:

1. Add password-confirmed, irreversible self-service account deletion for regular Users and delete all owner-scoped data.
2. Preserve a non-secret operational audit record while preventing Platform Admin self-deletion.
3. Enforce SQLite foreign keys and strengthen public security headers, including conditional HSTS for HTTPS deployments.

**Demo:** Create a User, connect a computer, submit telemetry and a Quick Health Check, delete the account, and prove that the login and all owned records no longer exist while the deletion audit remains.

**Done when:** Automated tests prove full cascade cleanup, wrong-password rejection, Admin protection, audit retention, and the expected security headers.

**Do not add yet:** fake email delivery, unverified production credentials, billing, or provider-specific deployment mutations.

### Sprint 18A - Email identity and recovery foundation

**Goal:** Build the secure backend primitives for email verification and password recovery without disrupting existing local accounts.

Do only these tasks:

1. Add backward-compatible email fields and hashed, expiring, single-use account tokens.
2. Add verification, forgot-password, and reset-password APIs with account-enumeration-safe responses.
3. Deliver development messages to an ignored local outbox and prove migration/token behavior with automated tests.

**Demo:** Add an email to a User, request verification, consume the local link once, request a reset, change the password, and prove the old password and token no longer work.

**Done when:** Existing accounts still work, raw tokens never enter the database or audit log, reset invalidates sessions, and legacy migration tests pass.

**Do not add yet:** production SMTP credentials or user-facing recovery screens; those belong to Sprint 18B.

### Sprint 18B - Email recovery user experience

**Goal:** Expose the Sprint 18A security foundation through a clear public account flow.

Do only these tasks:

1. Add email to registration and account settings with verification status and resend controls.
2. Add verification-link, forgot-password, and reset-password screens.
3. Keep local development delivery in the ignored outbox; production email-provider configuration moves to the deployment sprint so local-first operation stays credential-free.

**Status:** Complete locally. Registration now collects an email, account settings show verification state and resend actions, and verification/reset links open the correct dashboard access flow.

**Production boundary:** Before public hosting, replace the local outbox writer with a transactional email provider configured only through deployment secrets.

### Sprint 19 - Understandable computer health

**Goal:** Translate the latest installed-monitor telemetry into language an ordinary computer User can understand and act on.

Do only these tasks:

1. Calculate a transparent 0-100 device-health score from connectivity, CPU, memory, system-drive capacity, and unresolved alerts.
2. Explain the current state of CPU, memory, and storage in plain language with one practical recommendation for each.
3. Clearly distinguish actual Windows monitor telemetry from the browser-only Quick Health Check.

**Demo:** Raise memory or CPU usage, refresh the installed-monitor reading, and show the score, status, explanation, and recommended action changing without requiring the User to interpret raw counters.

**Done when:** Missing/offline data never appears healthy, warning and critical thresholds affect the score consistently, storage is described as occupied capacity rather than disk activity, and the dashboard remains responsive.

**Status:** Complete. The score is an explainable latest-reading summary, not a medical-style diagnosis, automatic repair, or process-level root-cause analysis.

**Next boundary:** Process-level diagnosis and Windows event correlation belong to later opt-in sprints because they collect more sensitive device information.

### Sprint 20 - Opt-in process cause finder

**Goal:** Help a User understand which applications are contributing to high CPU or memory usage without turning SysWatch into a remote-control or surveillance tool.

Do only these tasks:

1. Add an installer consent choice and collect at most ten top process measurements only when enabled.
2. Store process name, PID, CPU share, and memory usage with the same seven-day owner-scoped telemetry retention.
3. Show separate highest-CPU and highest-memory lists and use the result to improve health recommendations.

**Privacy boundary:** Do not collect command lines, executable paths, usernames, window titles, open files, or file contents. Do not add process termination or remote commands.

**Demo:** Install with process diagnostics enabled, create application load, and show the application appearing in the cause finder and health recommendation. Reinstall with diagnostics disabled and confirm ordinary monitoring continues without process details.

**Done when:** Collection is off by default, old agent configurations remain valid, the API validates and owner-scopes the data, and the dashboard explains safe next steps without telling the User to blindly end a process.

**Status:** Complete locally.

### Sprint 21 - Better Windows performance metrics

**Goal:** Replace ambiguous cumulative counters with understandable current activity and show storage capacity for every accessible drive.

Do only these tasks:

1. Collect cumulative Windows disk I/O counters and calculate safe per-second read/write and network download/upload rates between samples.
2. Show available memory and clearly distinguish current activity rates from storage capacity.
3. Collect and display total, used, free, and occupied percentage for each accessible drive without collecting file names or contents.

**Demo:** Copy a large local file and download data, then show disk and network rates changing. Connect another drive and show its capacity card separately.

**Done when:** First samples and counter resets produce zero rather than false spikes, legacy agents remain accepted, rate calculations have automated coverage, and drive cards remain responsive.

**Status:** Complete locally.

### Sprint 22 - Opt-in Windows reliability events

**Goal:** Explain recent Windows reliability problems without copying full Event Viewer messages or collecting personal event details.

Do only these tasks:

1. Add a separate installer consent choice and collect a limited set of recent critical/error metadata from the Windows System and Application logs.
2. Deduplicate and owner-scope provider, event ID, record ID, severity, channel, and timestamp with the same seven-day retention.
3. Translate common shutdown, application crash, service failure, and storage events into plain-language explanations and cautious recommendations.

**Privacy boundary:** Never collect full event messages, event data fields, usernames, file paths, command lines, or file contents. Do not run repairs or change Windows services.

**Demo:** Enable reliability monitoring, submit a known test event or use a recent Windows error, and show the dashboard explanation. Disable the option through the installer and confirm general performance monitoring continues.

**Done when:** Collection is disabled by default, repeated agent samples do not duplicate the same Windows record, other Users cannot query the events, an empty enabled state does not claim failure, and the dashboard remains usable on mobile.

**Status:** Complete locally.

### Sprint 23 - Guided troubleshooting

**Goal:** Turn collected telemetry into a short, safe investigation flow for the problems ordinary Users actually notice.

Do only these tasks:

1. Let the User choose among slow computer, high memory, low storage, slow internet, and crash/restart concerns.
2. Build ordered evidence and actions from the selected computer's live telemetry, opted-in process/reliability data, and saved browser latency estimate.
3. Clearly state measurement limits and avoid automatic process termination, file deletion, service changes, or unsupported diagnoses.

**Demo:** Select each concern and show the guide changing as CPU, memory, drive capacity, latency, monitor status, or reliability events change.

**Done when:** Missing and offline data are identified, normal measurements do not create false warnings, internet guidance does not pretend current traffic is a full speed test, and every recommended action is reversible or observational.

**Status:** Complete locally. This sprint is a web/server release and does not require another agent update after version 0.22.0.

### Sprint 24 - Personal performance baselines

**Goal:** Compare current readings with the selected computer's own recent behavior instead of treating every device as identical.

Do only these tasks:

1. Build owner-scoped 24-hour and seven-day summaries for CPU, memory, disk activity, and network activity.
2. Show sample count, median (typical), and 90th percentile (usual high), with a minimum of 20 samples before comparison.
3. Label within-usual, above-usual, and unusually-high readings while preserving fixed health and safety thresholds.

**Demo:** Collect at least 20 samples, create a workload above the learned range, and show the current comparison changing without affecting another User's baseline.

**Done when:** Other owners receive no samples, small histories stay in learning mode, statistics have deterministic automated coverage, and the UI explains that usual behavior is not automatically healthy behavior.

**Status:** Complete locally. Baselines are calculated on demand from retained telemetry and do not require an agent update or a new database table.

### Sprint 25 - Multi-metric health alerts

**Goal:** Notify Users about the main health conditions already measured by SysWatch instead of limiting alerting to CPU usage.

Do only these tasks:

1. Add duration-aware rules for memory utilization, storage occupied, and monitor offline state while preserving the CPU rule lifecycle.
2. Add optional disk and network activity rules that are disabled by default to avoid noisy alerts on ordinary workloads.
3. Present every rule with the correct unit, validation limit, severity, enabled state, and responsive Platform Administrator controls.

**Demo:** Sustain high memory usage until an alert opens, acknowledge it, return memory to normal, and show it resolving. Make the monitor stale for more than 90 seconds and show its offline alert recovering after a new sample.

**Done when:** One high sample cannot bypass a configured duration, active alerts are not duplicated, owner isolation still applies, invalid metric thresholds are rejected, disabling a rule resolves its unresolved alerts, and the activity rules remain opt-in.

**Status:** Complete locally. The existing version 0.22.0 monitor already supplies all required telemetry, so this is a server and dashboard release only.

### Sprint 26 - Alert explanations and notification preferences

**Goal:** Make every alert understandable and optionally bring new important conditions to the User's attention without pretending local-first SysWatch has a background messaging service.

Do only these tasks:

1. Add a plain-language reason and one safe, non-destructive next step for every supported alert metric.
2. Store owner-specific browser notification preferences for critical and warning alerts.
3. Notify only for newly observed active alerts while the dashboard is open and browser permission is granted.

**Demo:** Enable critical browser notifications, create a new critical alert, and show one native notification plus the explanation in the dashboard. Sign in as another User and show that notification choices are independent.

**Done when:** Notifications are opt-in, old alerts do not cause a burst on page load, denied browser permission has a clear fallback, account deletion removes preferences through the existing cascade, and no wording claims email, SMS, background push, diagnosis, or automatic repair.

**Status:** Complete locally. This sprint adds a small per-account preferences record and uses the existing alert and telemetry data, so the Windows monitor remains at version 0.22.0.

### Sprint 27 - Alert history and filters

**Goal:** Keep alert history understandable as more computers and resolved incidents accumulate.

Do only these tasks:

1. Add owner-scoped API filters for status, severity, computer, and a bounded result limit.
2. Add compact dashboard controls and incremental display instead of rendering a long alert list at once.
3. Show the opened, acknowledged, and resolved timestamps as an incident timeline while retaining the plain-language explanation.

**Demo:** Create and resolve alerts on more than one computer, filter to one severity and machine, then show more matching records and inspect their timelines.

**Done when:** Invalid filters are rejected, another owner's records remain inaccessible, the mobile filter layout does not overflow, initial rendering stays bounded, and no history is automatically deleted.

**Status:** Complete locally. The dashboard requests at most 500 recent alerts and reveals matching records eight at a time. No agent or database-schema update is required.

### Sprint 28 - Owned-device management

**Goal:** Let each User maintain understandable computer names and safely remove devices they no longer monitor.

Do only these tasks:

1. Add owner-scoped rename support that changes the dashboard display name without changing the reported Windows hostname.
2. Add a permanent remove action with an explicit warning and database cascade for that computer's telemetry, reliability events, and alerts.
3. Keep revoke-key as a separate non-destructive option and audit rename, revocation, and removal without recording secrets.

**Demo:** Rename an owned computer, revoke its current key while retaining history, then remove a test computer and show its telemetry disappearing. Attempt the same operations from another User and receive not-found responses.

**Done when:** Blank or oversized names are rejected, ownership is enforced on every action, old credentials fail after removal, the selected-device state recovers after deletion, and the Machines controls remain usable on a narrow screen.

**Status:** Complete locally. Existing Windows monitors do not need to reinstall unless their key is intentionally revoked or their device record is removed.

### Sprint 29 - Monitoring coverage and data gaps

**Goal:** Show whether a performance chart contains enough continuous data to support a reliable interpretation.

Do only these tasks:

1. Calculate received-versus-expected samples from the first available reading in a one-hour, 24-hour, or seven-day range.
2. Calculate the largest collection gap, including the current gap after the latest saved sample.
3. Show complete, partial, sparse, and no-data states with clear wording that missing telemetry is not evidence of a healthy or idle computer.

**Demo:** Keep the monitor running for several samples, stop it long enough to create a gap, then restart it and show coverage, largest gap, and sample counts updating.

**Done when:** A newly connected computer is not penalized for time before its first sample, duplicate timestamps cannot raise coverage above 100%, future timestamps are ignored, owner isolation remains enforced, and the mobile cards stack without overflow.

**Status:** Complete locally. Coverage is calculated on demand from existing retained timestamps and does not require a database migration or agent update.

### Sprint 30 - Agent compatibility and update guidance

**Goal:** Prevent Users from confusing the web/API release number with the separately packaged Windows monitor version.

Do only these tasks:

1. Publish explicit recommended and minimum-supported monitor versions from an authenticated server endpoint.
2. Classify each reported semantic version as current, update available, unsupported, or unknown.
3. Show compatibility in Host details and Agent setup with a manual reinstall path and no silent executable updates.

**Demo:** Submit samples from a compatible older version, the recommended version, and an invalid version; show the status changing while the server version remains independent.

**Done when:** Numeric version comparison handles prefixes and prerelease suffixes, unauthenticated visitors cannot read release metadata, missing versions do not claim failure, and update guidance never asks an already registered device for a new code unless its key was revoked.

**Status:** Complete locally. Server/web version `0.30.0` recommends the existing Windows monitor `0.22.0`; no reinstall is required for current devices.

### Sprint 31 - Telemetry privacy controls

**Goal:** Let a device owner erase stored monitoring history without disconnecting the computer or exposing another User's data.

Do only these tasks:

1. Add an owner-scoped clear-history operation for metric samples, reliability events, and alerts while retaining the machine and agent key.
2. Require an exact `CLEAR` confirmation and show the number of deleted records after completion.
3. Audit the action without copying telemetry values, credentials, or other device secrets into the audit log.

**Demo:** Submit telemetry and a reliability event, clear the history, show empty charts and counts, then submit again with the same agent credentials and show a new history beginning.

**Done when:** A wrong confirmation is rejected, another owner receives not found, the device stays registered, its old key remains valid, deletion counts are accurate, and the four management actions remain visually distinct and responsive.

**Status:** Complete locally. No existing telemetry was cleared during implementation; deletion occurs only after a User explicitly confirms it in the dashboard.

### Sprint 32 - Plain-language 24-hour system recap

**Goal:** Help a User understand the computer's recent pattern without reading every chart or confusing one current reading with a full-day conclusion.

Do only these tasks:

1. Summarize owner-scoped 24-hour CPU, memory, storage, coverage, alert, and limited reliability-event data.
2. Translate that history into one honest headline, explanation, and safe next step while clearly labeling brief peaks and missing telemetry.
3. Add a compact responsive recap panel and automated coverage for calculations, empty history, and owner isolation.

**Demo:** Submit several normal readings plus one high memory/storage reading, show the recap explaining the peak, then sign in as another User and receive not found for the same computer.

**Done when:** A User sees averages separately from peaks, unresolved alerts take priority, incomplete coverage is not described as healthy time, no-data devices receive onboarding guidance, another owner receives HTTP 404, and the recap never claims diagnosis or automatic repair.

**Status:** Complete locally. The recap uses existing retained telemetry and does not require a Windows monitor update or collect any new fields.

### Sprint 33 - Incident context timeline

**Goal:** Help a User understand what measurements surrounded an alert without mistaking timing or a high process reading for a confirmed root cause.

Do only these tasks:

1. Mark alert openings and opted-in Windows reliability events on the CPU and memory history chart.
2. Add an owner-scoped incident-context endpoint covering the ten minutes before and after an alert opening.
3. Show responsive before, near, and after snapshots with cautious opted-in process evidence and explicit correlation limits.

**Demo:** Trigger and resolve a sustained CPU alert, open its context, compare the surrounding CPU, memory, and storage snapshots, then sign in as another User and receive not found for that incident.

**Done when:** Chart markers stay within the visible time range, context records retain owner isolation, missing samples produce an honest empty state, process names appear only when previously collected with consent, and SysWatch never claims that a nearby process or event caused the alert.

**Status:** Complete locally. It uses existing seven-day retained measurements and optional process/reliability metadata, so no Windows monitor update is required.

### Sprint 34 - First-run onboarding checklist

**Goal:** Guide a new User from account creation to useful automatic Windows monitoring without requiring prior knowledge of agents, commands, or dashboard sections.

Do only these tasks:

1. Derive setup progress from the real account, saved browser check, registered computer, and first Windows telemetry state.
2. Provide direct, responsive links to each relevant dashboard section and explain the one-time installer versus automatic reporting behavior.
3. Allow the User to collapse and reopen an incomplete checklist without changing monitoring data or syncing a cosmetic preference to the server.

**Demo:** Open a new account, run the Quick Health Check, connect a computer, receive its first sample, and show each checklist item completing automatically.

**Done when:** Progress does not rely on manually checked boxes, a loading dashboard does not briefly claim incomplete setup, the checklist disappears after all required steps, collapsed state is browser-local per account, and narrow screens show one readable step per row.

**Status:** Complete locally. This sprint did not require an agent change; Sprint 35 later replaces the downloadable monitor with version `0.23.0`.

### Sprint 35 - Windows installer and startup hardening

**Goal:** Make the one-time Windows monitor installation safe to repeat, easy to verify, and resilient when replacing an already running copy.

Do only these tasks:

1. Stage and test the packaged executable before replacing the installed monitor, with rollback to the previous executable when startup verification fails.
2. Preserve existing process/reliability privacy choices by default during repair and verify both current execution and automatic sign-in startup.
3. Make uninstall explicitly ask whether local credentials and logs should be retained, support device-code migration from a manual agent, and publish a freshly verified installer bundle.

**Demo:** Rerun the installer on a connected computer, keep the existing privacy defaults, confirm version `0.23.0` is running, then uninstall while retaining credentials and reinstall without generating another device code.

**Done when:** A failed staged check cannot replace the working executable, the installer reports the bundled version, repair does not silently disable opt-ins, the receipt records successful runtime/startup verification, uninstall never silently deletes credentials, a same-owner device code preserves machine history while rotating the old key, and the downloadable ZIP contains the current scripts and executable.

**Status:** Complete locally. Server/web `0.35.0` recommends monitor `0.23.0`; monitor `0.22.0` remains supported but is shown as update available.

### Sprint 36 - Retention and backup controls

**Goal:** Let the Platform Administrator understand local data usage, create a verified recoverable copy, and explicitly apply the documented retention policy without routine terminal commands.

Do only these tasks:

1. Show database backend, size, retained record counts, seven-day policy, cleanup eligibility, and recent backups in the Admin portal.
2. Create, integrity-check, audit, list, and securely download local SQLite backups while giving PostgreSQL deployments honest provider guidance.
3. Run retention only after exact `PRUNE` confirmation, return metric/reliability deletion counts, and audit the action.

**Demo:** Insert telemetry older than seven days, create and download a verified backup, run cleanup after typing `PRUNE`, and show the eligible count returning to zero plus both audit entries.

**Done when:** Regular Users receive HTTP 403, backup files cannot be requested outside the allowed list, SQLite integrity check returns `ok`, PostgreSQL does not pretend to support a local-file backup, wrong cleanup confirmation is rejected, and no live restore button is offered.

**Status:** Complete locally. Server/web version `0.36.0`; restoring remains an offline explicit operation that first creates a safety backup.

### Sprint 37 - Public release readiness and privacy center

**Goal:** Keep local-first use unchanged while making public-release blockers, monitoring boundaries, and User data controls explicit.

Do only these tasks:

1. Publish readable Privacy Notice and Terms of Use pages and link them from the landing page and signed-in workspace.
2. Show the selected computer's standard and optional collection state beside direct links to clear device data or delete the account.
3. Give Platform Admin an evidence-based readiness checklist and refuse public mode while any required safeguard is incomplete.

**Demo:** Open `/privacy` and `/terms` directly, inspect a connected computer's privacy center, then show the Admin checklist and verify that requesting public mode fails safely because transactional email delivery is not yet integrated.

**Done when:** Legal routes work after a direct refresh, anonymous results are described accurately, optional collection limits match the agent, owner controls are discoverable, local mode remains unaffected, and `SYSWATCH_PUBLIC_DEPLOYMENT=true` cannot start an incomplete public service.

**Status:** Complete locally. Server/web version `0.37.0`; transactional email remains an honest blocker for public deployment and is planned for a later sprint.

### Sprint 38 - Transactional email delivery

**Goal:** Deliver account verification and password-reset links through a real provider in public deployments without weakening the credential-free local workflow.

Do only these tasks:

1. Add authenticated SMTP with STARTTLS or implicit TLS, bounded connection timeouts, and provider-neutral configuration kept outside source control.
2. Route existing expiring single-use verification/reset links through SMTP while keeping the local JSON-lines outbox as the default development transport.
3. Make email configuration part of the public safety gate and document provider, sender, secret, and fallback behavior accurately.

**Demo:** Run locally and confirm an account link still appears in the outbox, then use a test SMTP configuration to verify TLS, authentication, sender, recipient, and message delivery calls without exposing credentials.

**Done when:** Local setup requires no email account, public readiness rejects local or incomplete SMTP settings, a complete SMTP configuration passes the email check, delivery failures do not reveal whether a forgot-password email exists, and automated tests never contact a real provider.

**Status:** Complete locally. Server/web version `0.38.0`; public mode remains disabled until real deployment values and every other readiness requirement are supplied.

### Simple rule for every sprint

- Keep at most three main tasks in progress.
- Start the sprint with a working version and end with a working version.
- Fix a broken current-sprint feature before adding the next feature.
- Move unfinished nice-to-have work to the backlog; do not silently extend the sprint.
- Record a short demo video or screenshots at the end of each sprint.

## 13. Acceptance checklist

- CPU and RAM values closely match Task Manager.
- A disconnected machine becomes offline within 90 seconds.
- Invalid or revoked agent keys are rejected.
- Retried metric requests do not create harmful duplicates.
- An alert opens only after its configured duration.
- An active alert does not create duplicates.
- Seven-day charts remain responsive.
- CSV export uses the selected machine and date range.
- Backup and restore are demonstrated successfully.
- No agent key or other secret is committed to source control.

If Optional Sprint 8 is completed:

- Viewer accounts cannot edit users, agents, or alert rules.
- No plaintext password is stored or committed to source control.

## 14. Suggested repository structure

```text
syswatch/
  agent/
    syswatch_agent/
    tests/
    pyproject.toml
  server/
    app/
      api/
      models/
      schemas/
      services/
      security/
      main.py
    alembic/
    tests/
    pyproject.toml
  web/
    src/
      api/
      components/
      pages/
      types/
    package.json
  docs/
  .env.example
  README.md
```

## 15. Immediate next milestone

Start only with **Sprint 0**. Do not design the full dashboard yet.

Sprint 0 first-session checklist:

1. Agree on the MVP and assign one temporary owner for `agent`, `server`, and `web`.
2. Install the required Python and Node.js versions.
3. Create the three project folders and dependency files.
4. Make `GET /health` return a successful response.
5. Make React display `SysWatch is running`.
6. Write the exact setup commands in the README and ask another member to test them.

After Sprint 0 passes its demo and definition of done, begin Sprint 1. Do not work ahead on alerts or reports.

