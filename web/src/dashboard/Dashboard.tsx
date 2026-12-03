// The signed-in dashboard: sidebar, top bar, and whichever page the URL hash selects.
import { Icon, ThemeSwitch } from "../components/ui";
import { dashboardPages } from "../navigation";
import { AccountPage } from "./pages/AccountPage";
import { AgentSetupPage } from "./pages/AgentSetupPage";
import { AlertsPage } from "./pages/AlertsPage";
import { BaselinePage } from "./pages/BaselinePage";
import { HealthChecksPage } from "./pages/HealthChecksPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PerformancePage } from "./pages/PerformancePage";
import { PlatformAdminPage } from "./pages/PlatformAdminPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { ReliabilityPage } from "./pages/ReliabilityPage";
import { ReportsPage } from "./pages/ReportsPage";
import { TroubleshootPage } from "./pages/TroubleshootPage";
import { type DashboardProps, useDashboard } from "./useDashboard";

export function Dashboard(props: DashboardProps) {
  const d = useDashboard(props);
  const { user, onLogout, serviceState, machines, canInstallApp, installApp, serverUnreachable, selectedMachineId, setSelectedMachineId, initialDataLoaded, isAdmin, refreshAll, activePage, servicesConnected, onboardingSteps, onboardingCompletedCount, onboardingComplete, showOnboarding, showPage, navLink } = d;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview" aria-label="SysWatch overview">
          <span className="brand-mark">
            <svg aria-hidden="true" viewBox="0 0 32 32">
              <path d="M4 17h5l3-8 5 15 4-11 3 4h4" />
            </svg>
          </span>
          <span>SysWatch</span>
        </a>

        <nav className="side-nav" aria-label="Dashboard sections">
          {navLink("overview", "overview", "Overview")}
          {initialDataLoaded && <button type="button" onClick={showOnboarding}><Icon name="start" /><span>Getting started</span><small>{onboardingComplete ? "✓" : `${onboardingCompletedCount}/${onboardingSteps.length}`}</small></button>}
          <p className="side-nav-group">Monitor</p>
          {navLink("performance", "performance", "Performance")}
          {navLink("alerts", "alerts", "Alerts")}
          {navLink("reliability", "reliability", "Reliability")}
          {navLink("baseline", "baseline", "Baseline")}
          <p className="side-nav-group">Diagnose</p>
          {navLink("troubleshoot", "troubleshoot", "Troubleshoot")}
          {navLink("health-history", "health", "Health checks")}
          {navLink("reports", "reports", "Reports")}
          <p className="side-nav-group">Manage</p>
          {navLink("setup", "device", "Agent setup")}
          {navLink("privacy-center", "privacy", "Privacy & data")}
          {navLink("account", "account", "Account")}
          {isAdmin && navLink("platform-admin", "admin", "Platform admin")}
        </nav>

        {canInstallApp && <button className="install-app-button" type="button" onClick={() => void installApp()}>
          <Icon name="install" />
          <span><strong>Install SysWatch app</strong><small>Open it from the Start menu or taskbar</small></span>
        </button>}

        <div className="sidebar-status">
          <span className={`live-dot ${servicesConnected ? "online" : ""}`} />
          <div>
            <strong>{user.display_name}</strong>
            <span>{user.role === "admin" ? "Platform Administrator" : "Device owner"}</span>
          </div>
        </div>
      </aside>

      <main className="dashboard">
        <header className="topbar">
          <div className="topbar-inner">
            {machines.length > 0 ? <label className="computer-switcher">
              <span className="topbar-label">Computer</span>
              <select value={selectedMachineId ?? ""} onChange={(event) => setSelectedMachineId(event.target.value)} aria-label="Selected computer">
                {machines.map((machine) => <option key={machine.machine_id} value={machine.machine_id}>
                  {machine.display_name ?? machine.hostname}{machine.status === "offline" ? " (offline)" : ""}
                </option>)}
              </select>
            </label> : <div>
              <span className="topbar-label">Monitoring workspace</span>
              <strong>Local environment</strong>
            </div>}
            <div className="topbar-actions">
              <ThemeSwitch />
              <span className={`role-badge ${user.role}`}>{user.role === "admin" ? "Platform admin" : "User"}</span>
              <button className="refresh-button" type="button" onClick={() => void refreshAll()} disabled={serviceState.kind === "loading"}>
                <Icon name="refresh" />
                <span>{serviceState.kind === "loading" ? "Refreshing" : "Refresh data"}</span>
              </button>
              <button className="logout-button" type="button" onClick={() => void onLogout()}>Sign out</button>
            </div>
          </div>
        </header>

        <div className="dashboard-content">
          {serverUnreachable && <p className="connection-notice" role="status">
            Can't reach the SysWatch server. Showing the last data received; retrying automatically.
          </p>}
          {activePage !== "overview" && <section className="dashboard-heading page-heading">
            <div>
              <h1>{dashboardPages[activePage].title}</h1>
              <p>{dashboardPages[activePage].description}</p>
            </div>
          </section>}

          {showPage("overview") && <OverviewPage d={d} />}

          {showPage("baseline") && <BaselinePage d={d} />}

          {showPage("troubleshoot") && <TroubleshootPage d={d} />}

          {showPage("health-history") && <HealthChecksPage d={d} />}

          {showPage("performance") && <PerformancePage d={d} />}

          {showPage("reliability") && <ReliabilityPage d={d} />}

          {showPage("alerts") && <AlertsPage d={d} />}

          {showPage("reports") && <ReportsPage d={d} />}

          {showPage("setup") && <AgentSetupPage d={d} />}

          {showPage("platform-admin") && <PlatformAdminPage d={d} />}

          {showPage("privacy-center") && <PrivacyPage d={d} />}

          {showPage("account") && <AccountPage d={d} />}
        </div>
      </main>
    </div>
  );
}
