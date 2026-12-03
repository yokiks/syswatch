// Dashboard pages and how the URL hash (#alerts, #reports, ...) picks one.

export const dashboardPages = {
  overview: { title: "Overview", description: "" },
  performance: { title: "Performance", description: "Live readings, drives, active programs, and recent history for the selected computer." },
  alerts: { title: "Alerts", description: "Problems SysWatch detected, what they mean, and the rules that trigger them." },
  reliability: { title: "Reliability", description: "Crashes, unexpected shutdowns, and failed services reported by Windows." },
  baseline: { title: "Baseline", description: "How today's readings compare with what is normal for this computer." },
  troubleshoot: { title: "Troubleshoot", description: "Pick a symptom and get steps based on this computer's real readings." },
  "health-history": { title: "Health checks", description: "Your saved browser and connection checks." },
  reports: { title: "Reports", description: "Download performance reports as CSV or PDF." },
  setup: { title: "Agent setup", description: "Connect a Windows computer so it reports automatically." },
  "privacy-center": { title: "Privacy & data", description: "What SysWatch collects from each computer and how to remove it." },
  account: { title: "Account", description: "Your profile, password, email, and notifications." },
  "platform-admin": { title: "Platform admin", description: "Users, audit log, backups, retention, release readiness, and server status." },
} as const;

export type DashboardPage = keyof typeof dashboardPages;

// Hashes that point inside a page rather than naming one.
export const hashAliases: Record<string, DashboardPage> = {
  "getting-started": "overview",
  machines: "setup",
  services: "platform-admin",
};

export function pageFromHash(hash: string): DashboardPage {
  const id = hash.replace(/^#/, "");
  if (id in dashboardPages) return id as DashboardPage;
  return hashAliases[id] ?? "overview";
}
