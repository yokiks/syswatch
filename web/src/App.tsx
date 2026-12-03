import { useEffect } from "react";
import { DashboardAccess } from "./pages/Access";
import { Landing } from "./pages/Landing";
import { LegalPage } from "./pages/LegalPage";

function App() {
  const path = window.location.pathname;
  const isDashboard = path === "/dashboard" || path.startsWith("/dashboard/");
  const legalKind = path === "/privacy" ? "privacy" : path === "/terms" ? "terms" : null;

  useEffect(() => {
    document.title = legalKind === "privacy" ? "Privacy Notice - SysWatch" : legalKind === "terms" ? "Terms of Use - SysWatch" : isDashboard ? "SysWatch - System Monitoring Dashboard" : "SysWatch - Quick Computer Health Check";
    const description = document.querySelector('meta[name="description"]');
    description?.setAttribute(
      "content",
      legalKind === "privacy" ? "Learn what SysWatch measures, retains, and keeps private." : legalKind === "terms" ? "Terms for authorized and responsible use of SysWatch." : isDashboard
        ? "Live SysWatch system monitoring and performance dashboard"
        : "Run a free browser health check, then optionally connect Windows computers for private full monitoring.",
    );
  }, [isDashboard, legalKind]);

  return legalKind ? <LegalPage kind={legalKind} /> : isDashboard ? <DashboardAccess /> : <Landing />;
}

export default App;
