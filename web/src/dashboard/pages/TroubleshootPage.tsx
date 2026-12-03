// The "troubleshoot" dashboard page.
import { TroubleshootingIssue } from "../../lib/insights";
import { type DashboardState } from "../useDashboard";

export function TroubleshootPage({ d }: { d: DashboardState }) {
  const { troubleshootingIssue, setTroubleshootingIssue, troubleshootingGuide, showPage } = d;
  return (
    <>
    {showPage("troubleshoot") && <>
          <section className="panel troubleshooting-panel" id="troubleshoot" aria-labelledby="troubleshooting-title">
            <div className="panel-heading">
              <div><span className="panel-kicker">Guided troubleshooting</span><h2 id="troubleshooting-title">What problem are you noticing?</h2></div>
              {troubleshootingIssue && <button className="table-action-button" type="button" onClick={() => setTroubleshootingIssue(null)}>Clear guide</button>}
            </div>
            <p className="troubleshooting-intro">Choose the closest concern. SysWatch will explain the latest measurements and suggest safe checks in order—it will not close apps, delete files, or change Windows automatically.</p>
            <div className="troubleshooting-choices" role="group" aria-label="Choose a troubleshooting concern">
              {([
                ["slow", "Computer feels slow", "CPU, memory, and storage pressure"],
                ["memory", "Memory usage is high", "Available RAM and top applications"],
                ["storage", "Storage is getting full", "Drive capacity and safe cleanup"],
                ["internet", "Internet feels slow", "Latency and current network activity"],
                ["crashes", "Crashes or restarts", "Recent Windows reliability events"],
              ] as [TroubleshootingIssue, string, string][]).map(([value, label, description]) => <button className={troubleshootingIssue === value ? "selected" : ""} type="button" aria-pressed={troubleshootingIssue === value} onClick={() => setTroubleshootingIssue(value)} key={value}><span>{label}</span><small>{description}</small></button>)}
            </div>
            {troubleshootingGuide ? <div className="troubleshooting-result" aria-live="polite">
              <div className="troubleshooting-result-heading"><div><span>Based on the latest available data</span><h3>{troubleshootingGuide.title}</h3><p>{troubleshootingGuide.summary}</p></div><b>{troubleshootingGuide.steps.filter((step) => step.state === "review").length} item{troubleshootingGuide.steps.filter((step) => step.state === "review").length === 1 ? "" : "s"} to review</b></div>
              <div className="troubleshooting-steps">
                {troubleshootingGuide.steps.map((step, index) => <article className={step.state} key={`${step.title}-${index}`}>
                  <span>{index + 1}</span>
                  <div><div><h4>{step.title}</h4><i>{step.state === "normal" ? "Looks normal" : step.state === "review" ? "Review this" : "Next step"}</i></div><p>{step.evidence}</p><small><strong>Action:</strong> {step.action}</small></div>
                </article>)}
              </div>
              <p className="troubleshooting-safety">Use these steps as guidance, not a diagnosis. If crashes repeat, data is at risk, or you are unsure about a Windows process or service, stop and ask a qualified technician.</p>
            </div> : <div className="troubleshooting-empty"><span>1</span><strong>Choose one concern above</strong><small>Your guide will use the selected computer's current telemetry, saved browser estimate, and opted-in diagnostics.</small></div>}
          </section>
          </>}
    </>
  );
}
