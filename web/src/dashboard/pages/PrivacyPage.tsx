// The "privacy-center" dashboard page.
import { type DashboardState } from "../useDashboard";

export function PrivacyPage({ d }: { d: DashboardState }) {
  const { selectedMachine, sample, showPage } = d;
  return (
    <>
    {showPage("privacy-center") && <>
          <section className="panel privacy-center-panel" id="privacy-center" aria-labelledby="privacy-center-title">
            <div className="panel-heading"><div><span className="panel-kicker">Transparent by design</span><h2 id="privacy-center-title">Privacy & data controls</h2></div><span className="retention-badge">7-day telemetry retention</span></div>
            <p className="privacy-center-intro">SysWatch collects only the monitoring fields needed to explain computer health. It does not collect passwords, file contents, command lines, window titles, or browsing history.</p>
            <div className="privacy-data-grid">
              <article><span className="privacy-data-state active">Standard</span><h3>Performance telemetry</h3><p>{sample ? `The latest reading from ${selectedMachine?.display_name ?? selectedMachine?.hostname ?? "your computer"} includes CPU, memory, storage, network totals, uptime, operating system, monitor version, and timestamps.` : "No Windows performance reading has been received for the selected computer."}</p></article>
              <article><span className={`privacy-data-state ${sample?.top_processes.length ? "optional" : "off"}`}>Optional</span><h3>Process diagnostics</h3><p>{sample?.top_processes.length ? "The latest reading includes process name, PID, CPU, and memory only. Rerun the installer to change this opt-in setting." : "No process details are present in the latest reading. General performance monitoring works without them."}</p></article>
              <article><span className={`privacy-data-state ${selectedMachine?.reliability_monitoring_enabled ? "optional" : "off"}`}>{selectedMachine?.reliability_monitoring_enabled ? "Optional · on" : "Optional · off"}</span><h3>Windows reliability</h3><p>{selectedMachine?.reliability_monitoring_enabled ? "Limited provider, event ID, severity, channel, record ID, and time are enabled. Full event messages remain on the computer." : "Windows reliability summaries are not enabled for the selected computer."}</p></article>
            </div>
            <div className="privacy-control-links">
              <a href="#machines">Clear or remove device data <span aria-hidden="true">→</span></a>
              <a href="#account">Manage or delete account <span aria-hidden="true">→</span></a>
              <a href="/privacy">Read Privacy Notice <span aria-hidden="true">→</span></a>
              <a href="/terms">Read Terms of Use <span aria-hidden="true">→</span></a>
            </div>
          </section>
          </>}
    </>
  );
}
