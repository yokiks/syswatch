// Public home page with the Quick Health Check.
import { type CSSProperties, useEffect, useState } from "react";
import { BrandLogo, ThemeSwitch } from "../components/ui";
import { apiBaseUrl, apiErrorMessage, apiFetch } from "../lib/api";
import { browserLabel, clampScore, nextFrame } from "../lib/quickCheck";
import { AuthStatus, HumanUser, QuickCheckResult } from "../types";

export function Landing() {
  const [checkState, setCheckState] = useState<"idle" | "running" | "complete" | "error">("idle");
  const [checkProgress, setCheckProgress] = useState(0);
  const [checkPhase, setCheckPhase] = useState("Ready when you are");
  const [checkResult, setCheckResult] = useState<QuickCheckResult | null>(null);
  const [landingUser, setLandingUser] = useState<HumanUser | null>(null);
  const [landingAuthChecked, setLandingAuthChecked] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState("");

  async function refreshLandingAuth(): Promise<HumanUser | null> {
    try {
      const response = await apiFetch(`${apiBaseUrl}/v1/auth/status`, { cache: "no-store" });
      const auth = response.ok ? await response.json() as AuthStatus : null;
      const authenticatedUser = auth?.authenticated ? auth.user : null;
      setLandingUser(authenticatedUser);
      return authenticatedUser;
    } catch {
      setLandingUser(null);
      return null;
    } finally {
      setLandingAuthChecked(true);
    }
  }

  useEffect(() => {
    void refreshLandingAuth();
    const checkOnFocus = () => void refreshLandingAuth();
    window.addEventListener("focus", checkOnFocus);
    return () => window.removeEventListener("focus", checkOnFocus);
  }, []);

  async function saveQuickCheck(
    resultToSave: QuickCheckResult | null = checkResult,
    knownUser: HumanUser | null = landingUser,
  ) {
    if (!resultToSave) return;
    setSaveStatus("saving");
    setSaveError("");
    const currentUser = knownUser ?? await refreshLandingAuth();
    if (!currentUser) {
      setSaveStatus("error");
      setSaveError("Your session is no longer active. Sign in again to save this result.");
      return;
    }
    const response = await apiFetch(`${apiBaseUrl}/v1/health-checks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        score: resultToSave.score,
        latency_ms: resultToSave.latencyMs,
        responsiveness_score: resultToSave.responsivenessScore,
        compute_score: resultToSave.computeScore,
        browser: resultToSave.browser,
        logical_processors: resultToSave.logicalProcessors,
        device_memory_gb: resultToSave.deviceMemoryGb,
      }),
    });
    if (response.ok) {
      setSaveStatus("saved");
      return;
    }
    const error = await response.json().catch(() => null) as { detail?: string } | null;
    if (response.status === 401) await refreshLandingAuth();
    setSaveError(apiErrorMessage(error, "The result could not be saved. Please try again."));
    setSaveStatus("error");
  }

  async function runQuickCheck() {
    setCheckState("running");
    setCheckResult(null);
    setSaveStatus("idle");
    setSaveError("");
    setCheckProgress(8);
    setCheckPhase("Checking connection latency");

    try {
      const latencyReadings: number[] = [];
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const started = performance.now();
        const response = await fetch(`${apiBaseUrl}/health?quick=${Date.now()}-${attempt}`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Health endpoint unavailable");
        latencyReadings.push(performance.now() - started);
        setCheckProgress(18 + attempt * 9);
      }

      setCheckPhase("Measuring browser responsiveness");
      const frameGaps: number[] = [];
      let previousFrame = performance.now();
      for (let frame = 0; frame < 8; frame += 1) {
        await nextFrame();
        const now = performance.now();
        frameGaps.push(now - previousFrame);
        previousFrame = now;
        setCheckProgress(48 + frame * 3);
      }

      setCheckPhase("Running a short browser compute test");
      await nextFrame();
      const computeStarted = performance.now();
      let checksum = 0;
      for (let index = 1; index <= 350_000; index += 1) {
        checksum += Math.sqrt(index) * Math.sin(index % 360);
      }
      const computeMs = performance.now() - computeStarted + Math.abs(checksum) * 0;
      setCheckProgress(86);
      await nextFrame();

      const latencyMs = latencyReadings.reduce((total, value) => total + value, 0) / latencyReadings.length;
      const averageFrameGap = frameGaps.reduce((total, value) => total + value, 0) / frameGaps.length;
      const latencyScore = clampScore(105 - latencyMs * 0.7);
      const responsivenessScore = clampScore(112 - Math.max(0, averageFrameGap - 16.7) * 2.2);
      const computeScore = clampScore(112 - Math.max(0, computeMs - 12) * 1.6);
      const score = clampScore(latencyScore * 0.4 + responsivenessScore * 0.3 + computeScore * 0.3);
      const memoryNavigator = navigator as Navigator & { deviceMemory?: number };
      const recommendation = latencyMs > 120
        ? "The connection to SysWatch responded slowly. Close heavy downloads or check the network, then test again."
        : computeScore < 65
          ? "Browser compute was slower than expected. Close heavy tabs and background apps, then compare another run."
          : "This browser session responded well. Install SysWatch Monitor later for real CPU, RAM, disk, and uptime data.";

      setCheckPhase("Health check complete");
      setCheckProgress(100);
      const completedResult: QuickCheckResult = {
        score,
        latencyMs,
        responsivenessScore,
        computeScore,
        browser: browserLabel(),
        logicalProcessors: navigator.hardwareConcurrency || 0,
        deviceMemoryGb: memoryNavigator.deviceMemory ?? null,
        recommendation,
      };
      setCheckResult(completedResult);
      setCheckState("complete");
      const authenticatedUser = landingUser ?? await refreshLandingAuth();
      if (authenticatedUser) {
        void saveQuickCheck(completedResult, authenticatedUser);
      }
    } catch {
      setCheckPhase("The quick check could not reach the SysWatch service.");
      setCheckState("error");
    }
  }

  const scoreLabel = checkResult
    ? checkResult.score >= 85 ? "Excellent" : checkResult.score >= 70 ? "Good" : checkResult.score >= 50 ? "Fair" : "Needs attention"
    : "";

  return (
    <div className="landing-page">
      <header className="landing-header">
        <a href="#top" className="landing-logo-link" aria-label="SysWatch home"><BrandLogo /></a>
        <nav className="landing-nav" aria-label="Landing page navigation">
          <a href="#health-check">Health check</a>
          <a href="#full-monitoring">Full monitoring</a>
          <a href="/privacy">Privacy</a>
        </nav>
        <div className="landing-header-actions">
          <ThemeSwitch />
          {landingAuthChecked
            ? <a className="landing-header-cta" href="/dashboard">{landingUser ? "Back to dashboard" : "Sign in"} <span aria-hidden="true">→</span></a>
            : <span className="landing-header-cta landing-auth-loading" aria-label="Checking account">Checking account…</span>}
        </div>
      </header>

      <main id="top">
        <section className="quick-hero" id="health-check">
          <div className="quick-hero-copy">
            <p className="landing-eyebrow"><span /> Instant browser health check</p>
            <h1>How healthy is<br /><em>your computer?</em></h1>
            <p className="hero-lead">Run a quick performance and connection check in your browser. No account, installation, or terminal command required.</p>
            <div className="hero-trust" aria-label="Quick check qualities">
              <span><i>✓</i>No account required</span>
              <span><i>✓</i>Finishes in seconds</span>
              <span><i>✓</i>No files are scanned</span>
            </div>
          </div>

          <div className={`health-check-card ${checkState}`} aria-live="polite">
            <div className="health-check-topline"><span>Quick Health Check</span><small>Browser estimate</small></div>
            {checkState === "complete" && checkResult ? (
              <div className="health-result">
                <div className="health-score-ring" style={{ "--health-score": `${checkResult.score * 3.6}deg` } as CSSProperties}>
                  <div><strong>{checkResult.score}</strong><span>/ 100</span></div>
                </div>
                <div className="health-result-heading"><span>{scoreLabel}</span><h2>Your browser session looks {scoreLabel.toLowerCase()}.</h2></div>
                <div className="health-result-grid">
                  <article><span>API latency</span><strong>{checkResult.latencyMs.toFixed(0)} ms</strong><small>Connection to this SysWatch server</small></article>
                  <article><span>Responsiveness</span><strong>{checkResult.responsivenessScore}/100</strong><small>Browser frame timing estimate</small></article>
                  <article><span>Compute</span><strong>{checkResult.computeScore}/100</strong><small>Short JavaScript benchmark</small></article>
                </div>
                <div className="health-device-line"><span>{checkResult.browser}</span><span>{checkResult.logicalProcessors || "Unknown"} logical processors</span><span>{checkResult.deviceMemoryGb ? `~${checkResult.deviceMemoryGb} GB reported memory` : "Memory estimate unavailable"}</span></div>
                <p className="health-recommendation">{checkResult.recommendation}</p>
                <div className="health-result-actions">
                  <button type="button" onClick={() => void runQuickCheck()}>Test again</button>
                  {landingUser
                    ? saveStatus === "saved"
                      ? <a href="/dashboard">View saved result <span aria-hidden="true">→</span></a>
                      : <button className="save-health-result" type="button" disabled={saveStatus === "saving"} onClick={() => void saveQuickCheck()}>{saveStatus === "saving" ? "Saving…" : saveStatus === "error" ? "Try saving again" : "Save this result"}</button>
                    : landingAuthChecked
                      ? <a href="/dashboard">Sign in to save <span aria-hidden="true">→</span></a>
                      : <span className="result-auth-loading">Checking your account…</span>}
                </div>
                {saveError && <p className="health-save-error" role="alert">{saveError}</p>}
              </div>
            ) : (
              <div className="health-check-launcher">
                <button className="health-start-button" type="button" onClick={() => void runQuickCheck()} disabled={checkState === "running"} aria-label={checkState === "running" ? checkPhase : "Start quick health check"}>
                  <span className="health-start-ring" style={{ "--check-progress": `${checkProgress * 3.6}deg` } as CSSProperties}>
                    <span>{checkState === "running" ? `${checkProgress}%` : "START"}</span>
                  </span>
                </button>
                <strong>{checkPhase}</strong>
                <p>{checkState === "error" ? "Confirm the SysWatch server is running, then try again." : "Measures connection latency, browser responsiveness, and a short compute sample."}</p>
                {checkState === "error" && <button className="health-retry" type="button" onClick={() => void runQuickCheck()}>Try again</button>}
              </div>
            )}
            <p className="health-disclaimer">This is a browser estimate—not actual Windows CPU, RAM, disk, temperature, or process usage.</p>
          </div>
        </section>

        <section className="landing-section check-details-section" id="full-monitoring">
          <div className="section-heading">
            <p className="landing-eyebrow"><span /> Choose your level of insight</p>
            <h2>Start instantly. Go deeper only when you need to.</h2>
            <p>The public check gives a quick browser snapshot. Full Monitoring adds real Windows telemetry through a one-time agent installation.</p>
          </div>
          <div className="monitoring-choice-grid">
            <article className="choice-card quick"><span className="choice-tag">No installation</span><h3>Quick Health Check</h3><p>Useful for an immediate connection and browser-performance estimate.</p><ul><li>API latency</li><li>Browser responsiveness</li><li>Short compute benchmark</li><li>Basic browser/device information</li></ul><button type="button" onClick={() => { document.querySelector("#health-check")?.scrollIntoView({ behavior: "smooth" }); }}>Run free check</button></article>
            <article className="choice-card full"><span className="choice-tag">Full monitoring</span><h3>SysWatch Monitor</h3><p>Connect an owned Windows computer for actual, continuous system health data.</p><ul><li>Real CPU, RAM, and disk usage</li><li>Network totals and uptime</li><li>Alerts and seven-day history</li><li>Private owner-scoped dashboard</li></ul><a href="/dashboard">{landingUser ? "Back to dashboard" : "Create account or sign in"} <span aria-hidden="true">→</span></a></article>
          </div>
        </section>

        <section className="landing-section workflow-section" id="workflow">
          <div className="section-heading workflow-heading"><p className="landing-eyebrow"><span /> Simple by design</p><h2>One click now. Continuous insight when you are ready.</h2></div>
          <div className="workflow-track">
            <article><span className="step-number">1</span><div><small>Check</small><h3>Run without an account</h3><p>Start the public browser check and review a temporary score in seconds.</p></div></article>
            <span className="workflow-arrow" aria-hidden="true">→</span>
            <article><span className="step-number">2</span><div><small>Save</small><h3>Create your workspace</h3><p>Register only when you want saved results or an owned-device dashboard.</p></div></article>
            <span className="workflow-arrow" aria-hidden="true">→</span>
            <article><span className="step-number">3</span><div><small>Monitor</small><h3>Add a Windows computer</h3><p>Full Monitoring reports real system telemetry automatically after setup.</p></div></article>
          </div>
        </section>

        <section className="landing-section privacy-section" id="privacy">
          <div><p className="landing-eyebrow light"><span /> Honest and privacy-aware</p><h2>We tell you exactly what the browser can see.</h2><p>The quick check sends three small health requests to this SysWatch server and runs short calculations inside your current browser tab. It does not inspect files, running applications, passwords, or actual Windows resource usage.</p></div>
          <div className="privacy-points"><article><strong>Temporary by default</strong><span>Anonymous quick-check results are not saved.</span></article><article><strong>No hidden scanning</strong><span>Full device metrics require a separately installed monitor and user consent.</span></article><article><strong>Your devices stay private</strong><span>Signed-in dashboards are restricted to machines owned by that User.</span></article><div className="privacy-legal-links"><a href="/privacy">Privacy Notice</a><a href="/terms">Terms of Use</a></div></div>
        </section>
      </main>

      <footer className="landing-footer"><BrandLogo /><p>Quick browser checks and optional full Windows monitoring.</p><nav aria-label="Legal links"><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav><a href="/dashboard">{landingUser ? "Back to dashboard" : "Create account or sign in"} <span aria-hidden="true">→</span></a></footer>
    </div>
  );
}
