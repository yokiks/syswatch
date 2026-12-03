// Sign in, create account, and password recovery screens.
import { type FormEvent, useEffect, useRef, useState } from "react";
import { BrandLogo, PasswordInput } from "../components/ui";
import { Dashboard } from "../dashboard/Dashboard";
import { apiBaseUrl, apiErrorMessage, apiFetch } from "../lib/api";
import { AuthStatus, HumanUser } from "../types";

export function LegacyAccessScreen({ setupRequired, setupTokenRequired, onAuthenticated }: { setupRequired: boolean; setupTokenRequired: boolean; onAuthenticated: (user: HumanUser) => void }) {
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [registering, setRegistering] = useState(false);
  const creatingAccount = setupRequired || registering;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    const endpoint = setupRequired ? "setup" : registering ? "register" : "login";
    const payload = setupRequired
      ? { username, display_name: displayName, password, role: "admin", setup_token: setupTokenRequired ? setupToken : null }
      : registering ? { username, display_name: displayName, password } : { username, password };
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(apiErrorMessage(body, "Access request failed."));
      }
      onAuthenticated((await response.json()) as HumanUser);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not connect to SysWatch.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="access-page">
      <a className="access-home-link" href="/" aria-label="Return to the SysWatch landing page"><BrandLogo /></a>
      <div className="access-layout">
        <section className="access-message">
          <p className="landing-eyebrow"><span /> Protected monitoring workspace</p>
          <h1>{setupRequired ? "Create the first administrator." : registering ? "Create your SysWatch account." : "Welcome back to SysWatch."}</h1>
          <p>{setupRequired
            ? "This one-time setup creates the Platform Administrator that manages the service."
            : registering
              ? "Create a personal workspace for your health checks and owned Windows computers."
              : "Sign in to view live machine health, history, alerts, and reports from your monitored environment."}</p>
          <div className="access-security-list">
            <span><i>✓</i>Passwords stored as salted hashes</span>
            <span><i>✓</i>HttpOnly 12-hour sessions</span>
            <span><i>✓</i>Private, owner-scoped device data</span>
          </div>
        </section>
        <section className="access-card" aria-labelledby="access-title">
          <div className="access-card-heading">
            <span className="access-lock" aria-hidden="true">⌁</span>
            <div><small>{setupRequired ? "First-time setup" : registering ? "Self-service registration" : "Secure access"}</small><h2 id="access-title">{setupRequired ? "Platform Administrator" : registering ? "Create account" : "Sign in"}</h2></div>
          </div>
          <form onSubmit={(event) => void submit(event)}>
            {creatingAccount && <label>Display name<input required minLength={2} autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder={setupRequired ? "System Administrator" : "Your name"} /></label>}
            {setupRequired && setupTokenRequired && <label>Deployment setup token<input required type="password" autoComplete="off" value={setupToken} onChange={(event) => setSetupToken(event.target.value)} placeholder="From the Render environment settings" /></label>}
            <label>Username<input required minLength={3} pattern={creatingAccount ? "[A-Za-z0-9._\\-]+" : undefined} title={creatingAccount ? "Letters, numbers, periods, underscores, and hyphens" : undefined} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Enter your username" /></label>
            <PasswordInput label="Password" minLength={creatingAccount ? 10 : undefined} autoComplete={creatingAccount ? "new-password" : "current-password"} value={password} onChange={setPassword} placeholder={creatingAccount ? "At least 10 characters" : "Enter your password"} />
            {error && <p className="access-error" role="alert">{error}</p>}
            <button type="submit" disabled={submitting}>{submitting ? "Please wait…" : setupRequired ? "Create Platform Administrator" : registering ? "Create my account" : "Sign in to dashboard"}<span aria-hidden="true">→</span></button>
          </form>
          {setupRequired ? <p className="access-help">Setup closes permanently after this account is created.</p> : <div className="access-mode-switch"><span>{registering ? "Already have an account?" : "New to SysWatch?"}</span><button type="button" onClick={() => { setRegistering((current) => !current); setError(""); setPassword(""); }}>{registering ? "Sign in" : "Create account"}</button></div>}
        </section>
      </div>
    </div>
  );
}

export type AccessMode = "login" | "register" | "forgot" | "reset";

export function AccessScreen({
  setupRequired,
  setupTokenRequired,
  resetToken,
  initialNotice,
  onAuthenticated,
  onResetComplete,
}: {
  setupRequired: boolean;
  setupTokenRequired: boolean;
  resetToken?: string | null;
  initialNotice?: string;
  onAuthenticated: (user: HumanUser) => void;
  onResetComplete?: () => void;
}) {
  const [mode, setMode] = useState<AccessMode>(resetToken ? "reset" : "login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice ?? "");
  const [submitting, setSubmitting] = useState(false);
  const creatingAccount = setupRequired || mode === "register";

  function changeMode(nextMode: AccessMode) {
    setMode(nextMode);
    setError("");
    setNotice("");
    setPassword("");
    setConfirmPassword("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    if (mode === "reset" && password !== confirmPassword) {
      setError("Passwords do not match.");
      setSubmitting(false);
      return;
    }
    const endpoint = setupRequired ? "setup" : mode === "register" ? "register" : mode === "forgot" ? "forgot-password" : mode === "reset" ? "reset-password" : "login";
    const payload = setupRequired
      ? { username, display_name: displayName, password, role: "admin", setup_token: setupTokenRequired ? setupToken : null }
      : mode === "register" ? { username, display_name: displayName, email, password }
        : mode === "forgot" ? { email }
          : mode === "reset" ? { token: resetToken, new_password: password }
            : { username, password };
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(apiErrorMessage(body, "Access request failed."));
      }
      if (mode === "forgot") {
        const body = (await response.json()) as { message: string };
        setNotice(`${body.message}. For local development, open server/data/email-outbox.log.`);
      } else if (mode === "reset") {
        await response.json();
        onResetComplete?.();
        setMode("login");
        setNotice("Password changed. Sign in with your new password.");
        setPassword("");
        setConfirmPassword("");
      } else {
        onAuthenticated((await response.json()) as HumanUser);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not connect to SysWatch.");
    } finally {
      setSubmitting(false);
    }
  }

  const title = setupRequired ? "Create the first administrator." : mode === "register" ? "Create your SysWatch account." : mode === "forgot" ? "Recover your account." : mode === "reset" ? "Choose a new password." : "Welcome back to SysWatch.";
  const cardTitle = setupRequired ? "Platform Administrator" : mode === "register" ? "Create account" : mode === "forgot" ? "Forgot password" : mode === "reset" ? "Reset password" : "Sign in";
  const description = setupRequired
    ? "This one-time setup creates the Platform Administrator that manages the service."
    : mode === "register" ? "Create a personal workspace for your health checks and owned Windows computers."
      : mode === "forgot" ? "Enter your recovery email and SysWatch will create a secure, time-limited reset link."
        : mode === "reset" ? "Your reset link is ready. Use a strong password that you do not reuse elsewhere."
          : "Sign in to view live machine health, history, alerts, and reports from your monitored environment.";

  return (
    <div className="access-page">
      <a className="access-home-link" href="/" aria-label="Return to the SysWatch landing page"><BrandLogo /></a>
      <div className="access-layout">
        <section className="access-message">
          <p className="landing-eyebrow"><span /> Protected monitoring workspace</p>
          <h1>{title}</h1>
          <p>{description}</p>
          <div className="access-security-list">
            <span><i>✓</i>Passwords stored as salted hashes</span>
            <span><i>✓</i>Time-limited recovery links</span>
            <span><i>✓</i>Private, owner-scoped device data</span>
          </div>
        </section>
        <section className="access-card" aria-labelledby="access-title">
          <div className="access-card-heading">
            <span className="access-lock" aria-hidden="true">⌁</span>
            <div><small>{setupRequired ? "First-time setup" : mode === "register" ? "Self-service registration" : mode === "forgot" ? "Account recovery" : mode === "reset" ? "Secure reset" : "Secure access"}</small><h2 id="access-title">{cardTitle}</h2></div>
          </div>
          <form onSubmit={(event) => void submit(event)}>
            {creatingAccount && <label>Display name<input required minLength={2} autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder={setupRequired ? "System Administrator" : "Your name"} /></label>}
            {setupRequired && setupTokenRequired && <label>Deployment setup token<input required type="password" autoComplete="off" value={setupToken} onChange={(event) => setSetupToken(event.target.value)} placeholder="From the environment settings" /></label>}
            {mode === "register" && <label>Email address<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>}
            {mode === "forgot" && <label>Recovery email<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>}
            {mode !== "forgot" && mode !== "reset" && <label>Username<input required minLength={3} pattern={creatingAccount ? "[A-Za-z0-9._\\-]+" : undefined} title={creatingAccount ? "Letters, numbers, periods, underscores, and hyphens" : undefined} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Enter your username" /></label>}
            {mode !== "forgot" && <PasswordInput label={mode === "reset" ? "New password" : "Password"} minLength={creatingAccount || mode === "reset" ? 10 : undefined} autoComplete={creatingAccount || mode === "reset" ? "new-password" : "current-password"} value={password} onChange={setPassword} placeholder={creatingAccount || mode === "reset" ? "At least 10 characters" : "Enter your password"} />}
            {mode === "reset" && <PasswordInput label="Confirm new password" minLength={10} autoComplete="new-password" value={confirmPassword} onChange={setConfirmPassword} placeholder="Enter the new password again" />}
            {error && <p className="access-error" role="alert">{error}</p>}
            {notice && <p className="access-success" role="status">{notice}</p>}
            <button type="submit" disabled={submitting}>{submitting ? "Please wait…" : setupRequired ? "Create Platform Administrator" : mode === "register" ? "Create my account" : mode === "forgot" ? "Send reset link" : mode === "reset" ? "Save new password" : "Sign in to dashboard"}<span aria-hidden="true">→</span></button>
          </form>
          {setupRequired ? <p className="access-help">Setup closes permanently after this account is created.</p> : mode === "reset" ? null : <div className="access-mode-switch"><span>{mode === "register" ? "Already have an account?" : mode === "forgot" ? "Remembered your password?" : "New to SysWatch?"}</span><button type="button" onClick={() => changeMode(mode === "login" ? "register" : "login")}>{mode === "login" ? "Create account" : "Sign in"}</button>{mode === "login" && <button className="forgot-link" type="button" onClick={() => changeMode("forgot")}>Forgot password?</button>}</div>}
        </section>
      </div>
    </div>
  );
}

export function DashboardAccess() {
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [loadError, setLoadError] = useState("");
  const [accessNotice, setAccessNotice] = useState("");
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.search).get("reset_token"));
  const verificationStarted = useRef(false);

  async function loadAuth() {
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/auth/status`, { cache: "no-store" });
      if (!response.ok) throw new Error("Authentication service is unavailable.");
      setAuth((await response.json()) as AuthStatus);
      setLoadError("");
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : "Could not connect to SysWatch.");
    }
  }

  useEffect(() => {
    if (verificationStarted.current) return;
    verificationStarted.current = true;
    const verifyToken = new URLSearchParams(window.location.search).get("verify_token");
    const start = async () => {
      if (verifyToken) {
        const url = new URL(window.location.href);
        url.searchParams.delete("verify_token");
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
        try {
          const response = await apiFetch(`${apiBaseUrl}/v1/auth/verify-email`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: verifyToken }),
          });
          if (!response.ok) {
            const body = await response.json().catch(() => null);
            throw new Error(apiErrorMessage(body, "Verification failed."));
          }
          setAccessNotice("Email address verified. You can now sign in.");
        } catch (reason) {
          setAccessNotice(reason instanceof Error ? reason.message : "Verification failed.");
        }
      }
      await loadAuth();
    };
    void start();
  }, []);

  if (loadError) return <div className="access-loading"><BrandLogo /><strong>SysWatch could not start</strong><span>{loadError}</span><button type="button" onClick={() => void loadAuth()}>Try again</button></div>;
  if (auth === null) return <div className="access-loading"><BrandLogo /><span className="access-spinner" /><strong>Checking secure access</strong></div>;
  if (resetToken || !auth.authenticated || !auth.user) return <AccessScreen setupRequired={auth.setup_required} setupTokenRequired={auth.setup_token_required} resetToken={resetToken} initialNotice={accessNotice} onResetComplete={() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("reset_token");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    setResetToken(null);
    setAuth({ setup_required: false, setup_token_required: false, authenticated: false, user: null });
  }} onAuthenticated={(user) => setAuth({ setup_required: false, setup_token_required: false, authenticated: true, user })} />;

  async function logoutUser() {
    await apiFetch(`${apiBaseUrl}/v1/auth/logout`, { method: "POST" });
    setAuth({ setup_required: false, setup_token_required: false, authenticated: false, user: null });
  }

  return <Dashboard user={auth.user} onLogout={logoutUser} onUserUpdated={(user) => setAuth({ ...auth, user })} />;
}
