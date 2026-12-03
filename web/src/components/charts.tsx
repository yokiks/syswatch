// Charts and visual summaries used on several pages.
import { useState } from "react";
import { formatCapturedAt } from "../lib/format";
import { connectionRating, healthCheckAdvice, healthRating } from "../lib/insights";
import { AlertItem, MetricSample, ReliabilityEvent, SavedHealthCheck } from "../types";

/** Track from 0 to a little past the highest value, with ticks for typical and usual high and a dot for now. */
export function BaselineRangeBar({ current, typical, high, percent }: { current: number; typical: number; high: number; percent: boolean }) {
  const top = percent ? 100 : Math.max(current, high, 1) * 1.2;
  const position = (value: number) => `${Math.min(100, Math.max(0, (value / top) * 100))}%`;
  const tone = current > high ? "above" : current > typical ? "middle" : "below";
  return <div className="baseline-range" aria-hidden="true">
    <span className="baseline-range-usual" style={{ left: 0, width: position(high) }} />
    <span className="baseline-range-tick typical" style={{ left: position(typical) }} />
    <span className="baseline-range-tick high" style={{ left: position(high) }} />
    <span className={`baseline-range-now ${tone}`} style={{ left: position(current) }} />
  </div>;
}

export function HistoryChart({ samples, alerts = [], reliabilityEvents = [] }: { samples: MetricSample[]; alerts?: AlertItem[]; reliabilityEvents?: ReliabilityEvent[] }) {
  const width = 1250;
  const height = 210;
  const left = 50;
  const right = 18;
  const top = 16;
  const bottom = 30;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const firstTime = new Date(samples[0].captured_at).getTime();
  const lastTime = new Date(samples[samples.length - 1].captured_at).getTime();
  const chartMarkers = [
    ...alerts.map((alert) => ({ id: `alert-${alert.id}`, time: new Date(alert.opened_at).getTime(), kind: "alert", label: `${alert.rule_name} opened` })),
    ...reliabilityEvents.map((event) => ({ id: `event-${event.id}`, time: new Date(event.occurred_at).getTime(), kind: "event", label: `${event.provider} event ${event.event_id}` })),
  ].filter((marker) => marker.time >= firstTime && marker.time <= lastTime).slice(-30);
  const markerX = (time: number) => left + ((time - firstTime) / Math.max(1, lastTime - firstTime)) * plotWidth;
  const points = (key: "cpu_percent" | "ram_percent") => samples
    .map((sample, index) => {
      const x = left + (index / Math.max(1, samples.length - 1)) * plotWidth;
      const y = top + (1 - sample[key] / 100) * plotHeight;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="history-chart-wrap">
      <svg className="history-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="CPU and memory utilization history from zero to one hundred percent">
        {[0, 25, 50, 75, 100].map((value) => {
          const y = top + (1 - value / 100) * plotHeight;
          return (
            <g key={value}>
              <line x1={left} x2={width - right} y1={y} y2={y} className="chart-grid-line" />
              <text x={left - 8} y={y + 4} textAnchor="end" className="chart-axis-label">{value}%</text>
            </g>
          );
        })}
        <polyline points={points("cpu_percent")} className="chart-line chart-line-cpu" />
        <polyline points={points("ram_percent")} className="chart-line chart-line-ram" />
        {chartMarkers.map((marker) => <g className={`chart-marker ${marker.kind}`} key={marker.id}>
          <line x1={markerX(marker.time)} x2={markerX(marker.time)} y1={top} y2={height - bottom} />
          <circle cx={markerX(marker.time)} cy={top + 5} r="4"><title>{marker.label}</title></circle>
        </g>)}
        <text x={left} y={height - 7} className="chart-axis-label">{formatCapturedAt(samples[0].captured_at)}</text>
        <text x={width - right} y={height - 7} textAnchor="end" className="chart-axis-label">{formatCapturedAt(samples[samples.length - 1].captured_at)}</text>
      </svg>
    </div>
  );
}

export function HealthTrendChart({ checks }: { checks: SavedHealthCheck[] }) {
  const ordered = [...checks].reverse(); // oldest first
  const width = 520;
  const height = 180;
  const left = 40;
  const right = 16;
  const top = 14;
  const bottom = 30;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const x = (index: number) => left + (ordered.length === 1 ? plotWidth / 2 : (index / (ordered.length - 1)) * plotWidth);
  const y = (score: number) => top + (1 - score / 100) * plotHeight;
  const points = ordered.map((check, index) => `${x(index).toFixed(1)},${y(check.score).toFixed(1)}`).join(" ");
  const shortDate = (value: string) => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <svg className="health-trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Health check scores over time, from ${ordered[0].score} to ${ordered[ordered.length - 1].score}`}>
      <rect x={left} y={y(100)} width={plotWidth} height={y(70) - y(100)} className="trend-band good" />
      <rect x={left} y={y(70)} width={plotWidth} height={y(50) - y(70)} className="trend-band fair" />
      <rect x={left} y={y(50)} width={plotWidth} height={y(0) - y(50)} className="trend-band poor" />
      {[0, 50, 70, 100].map((value) => <g key={value}>
        <line x1={left} x2={width - right} y1={y(value)} y2={y(value)} className="chart-grid-line" />
        <text x={left - 8} y={y(value) + 4} textAnchor="end" className="chart-axis-label">{value}</text>
      </g>)}
      <polyline points={points} className="trend-line" />
      {ordered.map((check, index) => <circle key={check.id} cx={x(index)} cy={y(check.score)} r={index === ordered.length - 1 ? 6 : 4} className={`trend-dot ${healthRating(check.score).tone}${index === ordered.length - 1 ? " latest" : ""}`}>
        <title>{`${check.score}/100 · ${new Date(check.created_at).toLocaleString()}`}</title>
      </circle>)}
      <text x={left} y={height - 8} className="chart-axis-label">{shortDate(ordered[0].created_at)}</text>
      {ordered.length > 1 && <text x={width - right} y={height - 8} textAnchor="end" className="chart-axis-label">{shortDate(ordered[ordered.length - 1].created_at)}</text>}
    </svg>
  );
}

export function HealthCheckHistory({ checks, hideLatest }: { checks: SavedHealthCheck[]; hideLatest: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const latest = checks[0];
  const previous = checks[1];
  const change = previous ? latest.score - previous.score : null;
  const rating = healthRating(latest.score);
  const scores = checks.map((check) => check.score);
  const average = Math.round(scores.reduce((total, score) => total + score, 0) / scores.length);
  const best = checks.reduce((top, check) => (check.score > top.score ? check : top), latest);
  // Trend: the last 3 checks compared with the 3 before them.
  const recent = scores.slice(0, 3);
  const earlier = scores.slice(3, 6);
  const trendDelta = earlier.length
    ? Math.round(recent.reduce((a, b) => a + b, 0) / recent.length - earlier.reduce((a, b) => a + b, 0) / earlier.length)
    : null;
  const trendLabel = trendDelta === null ? "Not enough checks yet" : trendDelta >= 3 ? `Improving (+${trendDelta})` : trendDelta <= -3 ? `Declining (${trendDelta})` : "Steady";
  const parts = [
    { name: "Connection", value: `${latest.latency_ms.toFixed(0)} ms`, meter: Math.max(0, Math.min(100, 105 - latest.latency_ms * 0.7)), rating: connectionRating(latest.latency_ms), help: "How quickly this SysWatch server answered. Counts for 40% of the score." },
    { name: "Responsiveness", value: `${latest.responsiveness_score}/100`, meter: latest.responsiveness_score, rating: healthRating(latest.responsiveness_score), help: "How smoothly the page kept drawing while busy. Counts for 30%." },
    { name: "Compute", value: `${latest.compute_score}/100`, meter: latest.compute_score, rating: healthRating(latest.compute_score), help: "How fast a short calculation ran in this browser. Counts for 30%." },
  ];
  const rows = showAll ? checks : checks.slice(0, 8);

  return (
    <div className="health-history-v2">
      {!hideLatest && <div className="health-latest">
        <div className={`health-score-card ${rating.tone}`}>
          <span>Latest score</span>
          <strong>{latest.score}<small>/100</small></strong>
          <b>{rating.label}</b>
          <p>{change === null ? "First saved check" : change === 0 ? "Same as the previous check" : `${change > 0 ? "+" : ""}${change} points since the previous check`}</p>
          <small>{new Date(latest.created_at).toLocaleString()} · {latest.browser}</small>
        </div>
        <div className="health-breakdown">
          <h3>What made up this score</h3>
          {parts.map((part) => <div className="health-part" key={part.name}>
            <div className="health-part-top"><strong>{part.name}</strong><span className={`health-tag ${part.rating.tone}`}>{part.rating.label}</span><b>{part.value}</b></div>
            <span className="health-part-meter"><i className={part.rating.tone} style={{ width: `${part.meter}%` }} /></span>
            <small>{part.help}</small>
          </div>)}
          <p className="health-advice"><strong>What to do:</strong> {healthCheckAdvice(latest)}</p>
        </div>
      </div>}

      <div className="health-stats">
        <div><span>Average</span><strong>{average}</strong><small>across {checks.length} check{checks.length === 1 ? "" : "s"}</small></div>
        <div><span>Best</span><strong>{best.score}</strong><small>{new Date(best.created_at).toLocaleDateString()}</small></div>
        <div><span>Trend</span><strong className={`trend-text ${trendDelta === null ? "" : trendDelta >= 3 ? "good" : trendDelta <= -3 ? "poor" : ""}`}>{trendLabel}</strong><small>last 3 checks vs the 3 before</small></div>
      </div>

      {checks.length >= 2 && <div className="health-trend">
        <h3>Score over time</h3>
        <HealthTrendChart checks={checks} />
        <p className="health-trend-legend"><span className="good" />70+ good or excellent <span className="fair" />50–69 fair <span className="poor" />below 50 needs attention</p>
      </div>}

      <div className="health-table-wrap">
        <table className="health-table">
          <thead><tr><th>Date</th><th>Score</th><th>Connection</th><th>Responsiveness</th><th>Compute</th><th>Browser</th></tr></thead>
          <tbody>
            {rows.map((check) => {
              const rowRating = healthRating(check.score);
              return <tr key={check.id}>
                <td>{new Date(check.created_at).toLocaleString()}</td>
                <td><span className={`health-tag ${rowRating.tone}`}>{check.score} · {rowRating.label}</span></td>
                <td>{check.latency_ms.toFixed(0)} ms</td>
                <td>{check.responsiveness_score}/100</td>
                <td>{check.compute_score}/100</td>
                <td>{check.browser}</td>
              </tr>;
            })}
          </tbody>
        </table>
        {checks.length > 8 && <button className="table-action-button" type="button" onClick={() => setShowAll((value) => !value)}>{showAll ? "Show fewer" : `Show all ${checks.length} checks`}</button>}
      </div>
      <p className="health-note">These are browser estimates, not Windows readings. SysWatch keeps your latest 30 checks.</p>
    </div>
  );
}
