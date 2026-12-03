// The "reliability" dashboard page.
import { formatCapturedAt } from "../../lib/format";
import { explainReliabilityEvent } from "../../lib/insights";
import { type DashboardState } from "../useDashboard";

export function ReliabilityPage({ d }: { d: DashboardState }) {
  const { reliabilityEvents, reliabilityRange, setReliabilityRange, reliabilityLoading, selectedMachine, reliabilityCounts, reliabilityOther, reliabilityVerdict, reliabilityTimeline, reliabilityTimelineMax, showPage } = d;
  return (
    <>
    {showPage("reliability") && <>
          <section className="panel reliability-panel" id="reliability" aria-labelledby="reliability-title">
            <div className="panel-heading history-heading">
              <div><span className="panel-kicker">Opt-in Windows event summary</span><h2 id="reliability-title">Reliability events</h2></div>
              <div className="range-switch" aria-label="Reliability time range">
                <button type="button" className={reliabilityRange === 24 ? "active" : ""} onClick={() => setReliabilityRange(24)}>24 hours</button>
                <button type="button" className={reliabilityRange === 168 ? "active" : ""} onClick={() => setReliabilityRange(168)}>7 days</button>
              </div>
            </div>
            {!reliabilityLoading && (reliabilityEvents.length > 0 || selectedMachine?.reliability_monitoring_enabled) && <div className="reliability-overview">
              <div className={`reliability-verdict ${reliabilityVerdict.tone}`}>
                <span>{reliabilityRange === 168 ? "Last 7 days" : "Last 24 hours"}</span>
                <strong>{reliabilityVerdict.title}</strong>
                <p>{reliabilityVerdict.detail}</p>
              </div>
              <div className="reliability-counts">
                {reliabilityCounts.map((item) => <div className={item.count ? "has-events" : ""} key={item.category}><strong>{item.count}</strong><span>{item.category === "Shutdown" ? "Unexpected shutdowns" : item.category === "Application" ? "App crashes" : item.category === "Service" ? "Service failures" : "Storage warnings"}</span></div>)}
                {reliabilityOther > 0 && <div className="has-events"><strong>{reliabilityOther}</strong><span>Other errors</span></div>}
              </div>
              <div className="reliability-timeline" role="img" aria-label={`Events per ${reliabilityRange === 168 ? "day" : "3 hours"}: ${reliabilityTimeline.map((bucket) => `${bucket.label} ${bucket.count}`).join(", ")}`}>
                {reliabilityTimeline.map((bucket) => <div key={bucket.start} title={`${bucket.count} event${bucket.count === 1 ? "" : "s"}`}>
                  <span className="reliability-bar-track"><i className={bucket.critical ? "critical" : ""} style={{ height: bucket.count ? `${Math.max(12, (bucket.count / reliabilityTimelineMax) * 100)}%` : 0 }} /></span>
                  <b>{bucket.count || ""}</b>
                  <small>{bucket.label}</small>
                </div>)}
              </div>
            </div>}
            {reliabilityLoading ? <div className="empty-panel"><strong>Checking Windows reliability</strong><span>Reading recent owner-scoped event metadata.</span></div> : reliabilityEvents.length ? <div className="reliability-list">
              {reliabilityEvents.slice(0, 12).map((event) => {
                const explanation = explainReliabilityEvent(event);
                return <article className={event.level === 1 ? "critical" : "error"} key={event.id}>
                  <span className="reliability-icon" aria-hidden="true">{event.level === 1 ? "!" : "×"}</span>
                  <div className="reliability-copy">
                    <div><span>{explanation.category}</span><small>{formatCapturedAt(event.occurred_at)}</small></div>
                    <h3>{explanation.title}</h3>
                    <p>{explanation.explanation}</p>
                    <strong>Recommended: <b>{explanation.recommendation}</b></strong>
                  </div>
                  <div className="event-reference"><span>{event.provider}</span><small>Event {event.event_id} · {event.channel}</small></div>
                </article>;
              })}
            </div> : selectedMachine?.reliability_monitoring_enabled ? <div className="reliability-clear-state"><span>✓</span><div><strong>No critical Windows reliability events found</strong><small>Nothing matching the limited System and Application error filter was received in this time range.</small></div></div> : <div className="process-disabled-state"><div><strong>Reliability monitoring is off</strong><span>General performance monitoring still works. Rerun the Windows monitor installer and answer Yes to Windows reliability monitoring to see crash, shutdown, service, and storage event summaries.</span></div><a className="table-action-button" href="#setup">Go to Agent setup</a></div>}
            <p className="process-privacy-note">SysWatch stores only provider, event ID, record ID, severity, channel, and time for seven days. Full event messages and personal details remain on the Windows computer.</p>
          </section>
          </>}
    </>
  );
}
