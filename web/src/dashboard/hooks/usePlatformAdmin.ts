// Platform admin: users, audit log, backups, retention, and release readiness.
import { type FormEvent, useState } from "react";
import { apiBaseUrl, apiErrorMessage, apiFetch } from "../../lib/api";
import { AuditLog, BackupSummary, HumanUser, MaintenanceStatus, PlatformOverview, PublicReadiness } from "../../types";
import { type AlertsState } from "./useAlerts";
import { type CoreDataState } from "./useCoreData";

export function usePlatformAdmin({ checkAlerts, checkMachines, isAdmin }: Pick<CoreDataState, "checkMachines" | "isAdmin"> & Pick<AlertsState, "checkAlerts">) {
  const [users, setUsers] = useState<HumanUser[]>([]);

  const [platformOverview, setPlatformOverview] = useState<PlatformOverview | null>(null);

  const [maintenanceStatus, setMaintenanceStatus] = useState<MaintenanceStatus | null>(null);

  const [publicReadiness, setPublicReadiness] = useState<PublicReadiness | null>(null);

  const [maintenanceBusy, setMaintenanceBusy] = useState<"backup" | "retention" | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [userSearch, setUserSearch] = useState("");

  const [adminNotice, setAdminNotice] = useState("");

  const [newUser, setNewUser] = useState({ username: "", display_name: "", password: "", role: "viewer" as "admin" | "viewer" });

  async function checkAdminPortal() {
    if (!isAdmin) return;
    const [usersResponse, overviewResponse, auditResponse, maintenanceResponse, readinessResponse] = await Promise.all([
      apiFetch(`${apiBaseUrl}/v1/users`),
      apiFetch(`${apiBaseUrl}/v1/admin/overview`),
      apiFetch(`${apiBaseUrl}/v1/admin/audit-logs?limit=30`),
      apiFetch(`${apiBaseUrl}/v1/admin/maintenance`),
      apiFetch(`${apiBaseUrl}/v1/admin/public-readiness`),
    ]);
    if (usersResponse.ok) setUsers((await usersResponse.json()) as HumanUser[]);
    if (overviewResponse.ok) setPlatformOverview((await overviewResponse.json()) as PlatformOverview);
    if (auditResponse.ok) setAuditLogs((await auditResponse.json()) as AuditLog[]);
    if (maintenanceResponse.ok) setMaintenanceStatus((await maintenanceResponse.json()) as MaintenanceStatus);
    if (readinessResponse.ok) setPublicReadiness((await readinessResponse.json()) as PublicReadiness);
  }

  const normalizedUserSearch = userSearch.trim().toLocaleLowerCase();

  const filteredUsers = users.filter((account) =>
    !normalizedUserSearch
    || account.username.toLocaleLowerCase().includes(normalizedUserSearch)
    || account.display_name.toLocaleLowerCase().includes(normalizedUserSearch)
    || account.role.toLocaleLowerCase().includes(normalizedUserSearch),
  );

  async function createHumanUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAdminNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/users`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newUser),
    });
    if (response.ok) {
      setNewUser({ username: "", display_name: "", password: "", role: "viewer" });
      setAdminNotice("User account created.");
      await checkAdminPortal();
    } else {
      const error = await response.json().catch(() => null);
      setAdminNotice(apiErrorMessage(error, "Could not create the user."));
    }
  }

  async function toggleUserActive(account: HumanUser) {
    const response = await apiFetch(`${apiBaseUrl}/v1/users/${account.id}/active`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !account.is_active }),
    });
    if (response.ok) {
      setAdminNotice(`${account.display_name} was ${account.is_active ? "suspended" : "reactivated"}.`);
      await checkAdminPortal();
    } else {
      const error = await response.json().catch(() => null);
      setAdminNotice(apiErrorMessage(error, "Could not update the account."));
    }
  }

  async function createVerifiedBackup() {
    setMaintenanceBusy("backup");
    setAdminNotice("");
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/admin/backups`, { method: "POST" });
      const body = await response.json().catch(() => null) as BackupSummary | { detail?: string } | null;
      if (!response.ok) throw new Error(apiErrorMessage(body, "Verified backup could not be created."));
      const backup = body as BackupSummary;
      setAdminNotice(`Verified backup ${backup.filename} was created successfully.`);
      await checkAdminPortal();
    } catch (error) {
      setAdminNotice(error instanceof Error ? error.message : "Verified backup could not be created.");
    } finally {
      setMaintenanceBusy(null);
    }
  }

  async function runRetentionCleanup() {
    const confirmation = window.prompt("Delete telemetry and limited reliability events older than the seven-day policy? Type PRUNE to continue.");
    if (confirmation !== "PRUNE") {
      if (confirmation !== null) setAdminNotice("Retention cleanup was cancelled. Type PRUNE exactly to confirm.");
      return;
    }
    setMaintenanceBusy("retention");
    setAdminNotice("");
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/admin/retention/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "PRUNE" }),
      });
      const body = await response.json().catch(() => null) as { metric_samples_deleted?: number; reliability_events_deleted?: number; detail?: string } | null;
      if (!response.ok) throw new Error(apiErrorMessage(body, "Retention cleanup could not run."));
      setAdminNotice(`Retention complete: ${body?.metric_samples_deleted ?? 0} telemetry samples and ${body?.reliability_events_deleted ?? 0} reliability events deleted.`);
      await Promise.all([checkAdminPortal(), checkMachines(), checkAlerts()]);
    } catch (error) {
      setAdminNotice(error instanceof Error ? error.message : "Retention cleanup could not run.");
    } finally {
      setMaintenanceBusy(null);
    }
  }

  return {
    users,
    setUsers,
    platformOverview,
    setPlatformOverview,
    maintenanceStatus,
    setMaintenanceStatus,
    publicReadiness,
    setPublicReadiness,
    maintenanceBusy,
    setMaintenanceBusy,
    auditLogs,
    setAuditLogs,
    userSearch,
    setUserSearch,
    adminNotice,
    setAdminNotice,
    newUser,
    setNewUser,
    checkAdminPortal,
    normalizedUserSearch,
    filteredUsers,
    createHumanUser,
    toggleUserActive,
    createVerifiedBackup,
    runRetentionCleanup,
  };
}

export type PlatformAdminState = ReturnType<typeof usePlatformAdmin>;
