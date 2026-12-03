// Profile, password, recovery email, notification choices, and account deletion.
import { type FormEvent, useState } from "react";
import { apiBaseUrl, apiErrorMessage, apiFetch } from "../../lib/api";
import { HumanUser, NotificationPreferences } from "../../types";
import { type DashboardProps } from "../useDashboard";

export function useAccountSettings({ onLogout, onUserUpdated, user }: Pick<DashboardProps, "onLogout" | "onUserUpdated" | "user">) {
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreferences>({
    browser_notifications_enabled: false,
    notify_critical: true,
    notify_warning: false,
    email_alerts_enabled: false,
    weekly_summary_enabled: false,
  });

  const [notificationSaving, setNotificationSaving] = useState(false);

  const [profileName, setProfileName] = useState(user.display_name);

  const [recoveryEmail, setRecoveryEmail] = useState(user.email ?? "");

  const [emailSubmitting, setEmailSubmitting] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");

  const [newPassword, setNewPassword] = useState("");

  const [deletePassword, setDeletePassword] = useState("");

  const [deleteConfirmation, setDeleteConfirmation] = useState("");

  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  const [accountNotice, setAccountNotice] = useState("");

  async function checkNotificationPreferences() {
    const response = await apiFetch(`${apiBaseUrl}/v1/me/notification-preferences`);
    if (response.ok) setNotificationPreferences((await response.json()) as NotificationPreferences);
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/me`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ display_name: profileName }),
    });
    if (response.ok) {
      const updated = (await response.json()) as HumanUser;
      onUserUpdated(updated);
      setAccountNotice("Profile updated.");
    } else {
      const body = await response.json().catch(() => null);
      setAccountNotice(apiErrorMessage(body, "Could not update the profile."));
    }
  }

  async function submitPasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/auth/change-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
    if (response.ok) {
      setCurrentPassword("");
      setNewPassword("");
      await onLogout();
      return;
    }
    const body = await response.json().catch(() => null);
    setAccountNotice(apiErrorMessage(body, "Could not change the password."));
  }

  async function saveRecoveryEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailSubmitting(true);
    setAccountNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/me/email`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: recoveryEmail }),
    });
    if (response.ok) {
      const updated = await response.json() as HumanUser;
      onUserUpdated(updated);
      setRecoveryEmail(updated.email ?? "");
      setAccountNotice("Recovery email saved. Check your inbox for verification instructions; local mode writes them to the development outbox instead.");
    } else {
      const body = await response.json().catch(() => null) as { detail?: string } | null;
      setAccountNotice(apiErrorMessage(body, "Could not save the recovery email."));
    }
    setEmailSubmitting(false);
  }

  async function resendEmailVerification() {
    setEmailSubmitting(true);
    setAccountNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/auth/request-email-verification`, { method: "POST" });
    const body = await response.json().catch(() => null) as { detail?: string; message?: string } | null;
    setAccountNotice(response.ok ? body?.message ?? "Verification instructions created." : apiErrorMessage(body, "Could not create verification instructions."));
    setEmailSubmitting(false);
  }

  async function sendWeeklySummaryNow() {
    setNotificationSaving(true);
    setAccountNotice("");
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/me/weekly-summary/send`, { method: "POST" });
      const body = await response.json().catch(() => null) as { message?: string } | null;
      setAccountNotice(response.ok ? body?.message ?? "Weekly summary sent." : apiErrorMessage(body, "Could not send the weekly summary."));
    } catch {
      setAccountNotice("Could not reach SysWatch. Try again in a moment.");
    } finally {
      setNotificationSaving(false);
    }
  }

  async function saveNotificationPreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotificationSaving(true);
    setAccountNotice("");
    if (notificationPreferences.browser_notifications_enabled) {
      if (!("Notification" in window)) {
        setAccountNotice("This browser does not support desktop notifications. Alerts remain visible in the dashboard.");
        setNotificationSaving(false);
        return;
      }
      const permission = Notification.permission === "default"
        ? await Notification.requestPermission()
        : Notification.permission;
      if (permission !== "granted") {
        setAccountNotice("Browser notification permission was not granted. Alerts remain visible in the dashboard.");
        setNotificationSaving(false);
        return;
      }
    }
    const response = await apiFetch(`${apiBaseUrl}/v1/me/notification-preferences`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        browser_notifications_enabled: notificationPreferences.browser_notifications_enabled,
        notify_critical: notificationPreferences.notify_critical,
        notify_warning: notificationPreferences.notify_warning,
        email_alerts_enabled: notificationPreferences.email_alerts_enabled,
        weekly_summary_enabled: notificationPreferences.weekly_summary_enabled,
      }),
    });
    if (response.ok) {
      setNotificationPreferences((await response.json()) as NotificationPreferences);
      setAccountNotice((notificationPreferences.email_alerts_enabled || notificationPreferences.weekly_summary_enabled) && !user.email_verified
        ? "Saved. Verify your email address above to start receiving alert emails."
        : notificationPreferences.email_alerts_enabled
          ? `Saved. New alerts will be emailed to ${user.email}.`
          : notificationPreferences.weekly_summary_enabled
            ? `Saved. The weekly summary will be emailed to ${user.email}.`
          : notificationPreferences.browser_notifications_enabled
            ? "Browser alert preferences saved. Keep SysWatch open to receive notifications."
            : "Notification preferences saved. Alerts remain available in the dashboard.");
    } else {
      setAccountNotice("Could not save notification preferences.");
    }
    setNotificationSaving(false);
  }

  async function submitAccountDeletion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deleteConfirmation !== "DELETE") {
      setAccountNotice("Type DELETE exactly to confirm permanent account deletion.");
      return;
    }
    if (!window.confirm("Permanently delete your SysWatch account, devices, telemetry, alerts, and saved checks? This cannot be undone.")) return;
    setDeleteSubmitting(true);
    setAccountNotice("");
    const response = await apiFetch(`${apiBaseUrl}/v1/me`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ current_password: deletePassword, confirmation: deleteConfirmation }),
    });
    if (response.ok) {
      await onLogout();
      return;
    }
    const body = await response.json().catch(() => null) as { detail?: string } | null;
    setAccountNotice(apiErrorMessage(body, "Could not delete the account."));
    setDeleteSubmitting(false);
  }

  return {
    notificationPreferences,
    setNotificationPreferences,
    notificationSaving,
    setNotificationSaving,
    profileName,
    setProfileName,
    recoveryEmail,
    setRecoveryEmail,
    emailSubmitting,
    setEmailSubmitting,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    deletePassword,
    setDeletePassword,
    deleteConfirmation,
    setDeleteConfirmation,
    deleteSubmitting,
    setDeleteSubmitting,
    accountNotice,
    setAccountNotice,
    checkNotificationPreferences,
    saveProfile,
    submitPasswordChange,
    saveRecoveryEmail,
    resendEmailVerification,
    sendWeeklySummaryNow,
    saveNotificationPreferences,
    submitAccountDeletion,
  };
}

export type AccountSettingsState = ReturnType<typeof useAccountSettings>;
