// The "baseline" dashboard page.
import { type CSSProperties } from "react";
import { BaselineRangeBar } from "../../components/charts";
import { type DashboardState } from "../useDashboard";

export function BaselinePage({ d }: { d: DashboardState }) {
  const { baseline, baselineRange, setBaselineRange, baselineLoading, baselineComparisons, showPage } = d;
  return (
    <>
    {showPage("baseline") && <>
          <section className="panel baseline-panel" id="baseline" aria-labelledby="baseline-title">
            <div className="panel-heading history-heading">
              <div><span className="panel-kicker">Personal performance baseline</span><h2 id="baseline-title">Current vs. usual for this computer</h2></div>
              <div className="range-switch" aria-label="Baseline learning range">
                <button type="button" className={baselineRange === 24 ? "active" : ""} onClick={() => setBaselineRange(24)}>24 hours</button>
                <button type="button" className={baselineRange === 168 ? "active" : ""} onClick={() => setBaselineRange(168)}>7 days</button>
              </div>
            </div>
            {baselineLoading ? <div className="empty-panel"><strong>Building the comparison</strong><span>Reading this computer's owner-scoped metric history.</span></div> : baselineComparisons.length ? <>
              <div className="baseline-summary"><div><strong>{baseline?.sample_count.toLocaleString()}</strong><span>samples learned</span></div><p>“Typical” is the middle historical reading. “Usual high” is the 90th-percentile reading—not a safety limit.</p></div>
              <div className="baseline-grid">
                {baselineComparisons.map((comparison) => <article className={comparison.tone} key={comparison.name}>
                  <div><span>{comparison.name}</span><i>{comparison.label}</i></div>
                  <strong>{comparison.current}</strong>
                  <p>{comparison.detail}</p>
                  <BaselineRangeBar {...comparison.values} />
                  <dl><div><dt>Typical</dt><dd>{comparison.typical}</dd></div><div><dt>Usual high</dt><dd>{comparison.high}</dd></div></dl>
                </article>)}
              </div>
            </> : <div className="baseline-learning">
              <div className="baseline-progress" style={{ "--baseline-progress": `${Math.min(100, ((baseline?.sample_count ?? 0) / 20) * 100)}%` } as CSSProperties}><span /></div>
              <div><strong>Learning this computer's normal behavior</strong><p>{baseline?.sample_count ?? 0} of 20 minimum samples collected for this range. Keep the Windows monitor running; no extra command is needed.</p></div>
            </div>}
            <p className="health-score-note">A personal baseline adds context but does not replace fixed safety thresholds. A value can be usual for this computer and still deserve attention if it is consistently too high.</p>
          </section>
          </>}
    </>
  );
}
