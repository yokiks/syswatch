# SysWatch temporary cloud demo

This deployment is for demonstrations, not production. Local/LAN installation remains the recommended first deployment.

## Architecture

- **Render Free Web Service:** runs one Docker image containing FastAPI and the compiled React application.
- **Supabase Free Postgres:** persists users, sessions, machines, metrics, alerts, and rules across Render restarts.
- **HTTPS:** Render terminates public TLS. `SYSWATCH_SECURE_COOKIES=true` ensures browser sessions are sent only over HTTPS.

Do not use SQLite on Render. Its free web-service filesystem is ephemeral and is erased on restarts, redeploys, and idle spin-downs.

## 1. Create the Supabase database

1. Create a Free Supabase project in a region close to the Render service.
2. Open **Connect** in the Supabase dashboard.
3. Choose the **Session pooler** connection. It is suitable for a persistent IPv4 backend such as Render.
4. Copy the complete connection string and replace the password placeholder.
5. Append `?sslmode=require` if the copied URL does not already contain an SSL mode.

Keep this URL secret. Never place it in `.env.example`, source code, screenshots, chat, or Git history.

## 2. Deploy the Render Blueprint

> **Current Sprint 38 safety boundary:** keep `SYSWATCH_PUBLIC_DEPLOYMENT=false` while preparing the service. Authenticated SMTP is supported, but real provider credentials, an authorized sender, and every other Platform Admin readiness item must be completed before account registration is exposed publicly.

1. Push this repository to a private GitHub, GitLab, or Bitbucket repository.
2. In Render, create a new **Blueprint** from that repository.
3. Render reads `render.yaml` and builds the root `Dockerfile`.
4. When prompted for `DATABASE_URL`, paste the Supabase Session pooler URL.
5. Keep the generated `SYSWATCH_SETUP_TOKEN` secret and copy its value from the Render environment settings.
6. Wait until `/api/health` is healthy at the assigned `onrender.com` URL.

The application creates its PostgreSQL tables on first startup. No SQL editor steps are required.

## 3. Claim the first Administrator

1. Open `https://YOUR-SERVICE.onrender.com/dashboard` immediately after deployment.
2. Enter a display name, username, a password of at least 10 characters, and the secret `SYSWATCH_SETUP_TOKEN`.
3. After the Administrator is created, the setup endpoint closes permanently for that database.
4. Remove `SYSWATCH_SETUP_TOKEN` from Render after setup if you want to minimize retained secrets. It is no longer used once a user exists.

## 4. Connect a remote agent

In the device owner's dashboard, select **Download Windows monitor**, then generate a one-time device code. On the Windows computer to monitor:

1. Extract `SysWatch-Agent-Windows.zip`.
2. Double-click `Install-SysWatch.cmd`.
3. Paste the dashboard's server address and device code.

The monitor starts immediately and automatically on later Windows sign-ins. The current development executable is not code-signed; production distribution needs a trusted signing certificate and a stable installer-download location.

## 5. Demo acceptance check

- Sign in from a different network and verify the dashboard loads over HTTPS.
- Confirm `/api/v1/machines` returns HTTP 401 in a private browser with no session.
- Submit a real remote-agent sample and confirm it appears in the dashboard.
- Trigger a Render redeploy and confirm the same users and metrics remain in Supabase.
- Keep raw telemetry retention at seven days.

## Free-tier limitations verified 30 October 2026

- Render Free web services spin down after 15 minutes without inbound traffic. The first request after sleep can take about one minute.
- A Render workspace receives 750 free instance hours per month. Bandwidth and build-minute limits also apply.
- Render's local filesystem is ephemeral; only PostgreSQL data persists.
- Supabase Free includes a 500 MB database and two free projects.
- Supabase Free projects pause after one week of inactivity.
- Supabase Free does not include automatic database backups or point-in-time recovery.
- Free services are for demos and hobby projects, with no production uptime guarantee.

Before a defense or demo, wake both services and submit one agent sample several minutes in advance.

## Local versus cloud configuration

| Setting | Local/LAN | Cloud demo |
| --- | --- | --- |
| Database | `SYSWATCH_DATABASE_PATH=./data/syswatch.db` | secret `DATABASE_URL=postgresql://...?...sslmode=require` |
| Cookies | `SYSWATCH_SECURE_COOKIES=false` | `SYSWATCH_SECURE_COOKIES=true` |
| Public safety gate | `SYSWATCH_PUBLIC_DEPLOYMENT=false` | set `true` only after every Admin readiness check passes |
| Email transport | `SYSWATCH_EMAIL_DELIVERY=local` | `SYSWATCH_EMAIL_DELIVERY=smtp` |
| Email credentials | none; links use the ignored outbox | provider host, port, username, password, and authorized sender stored as secrets |
| Initial setup | no token required | secret `SYSWATCH_SETUP_TOKEN` required |
| Browser URL | `http://SERVER_IP:8000` | Render HTTPS URL |
| Backup scripts | SQLite scripts supported | use PostgreSQL export/provider tooling |

Do not run the SQLite backup/restore PowerShell scripts against PostgreSQL.

## Official references

- Render free-service limits: https://render.com/docs/free
- Render Docker deployment: https://render.com/docs/docker
- Render Blueprint specification: https://render.com/docs/blueprint-spec
- Render port binding: https://render.com/docs/web-services#port-binding
- Supabase database connections: https://supabase.com/docs/guides/database/connecting-to-postgres
- Supabase Free pricing and limits: https://supabase.com/pricing
- Supabase SSL enforcement: https://supabase.com/docs/guides/platform/ssl-enforcement
