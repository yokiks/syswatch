// The "reports" dashboard page.
import { formatCapturedAt } from "../../lib/format";
import { type DashboardState } from "../useDashboard";

export function ReportsPage({ d }: { d: DashboardState }) {
  const { machines, selectedMachineId, setSelectedMachineId, reportHours, setReportHours, reportDownload, reportNotice, reportPreview, reportPreviewLoading, downloadPerformanceReport, showPage } = d;
  return (
    <>
    {showPage("reports") && <>
          <section className="panel reports-panel" id="reports">
            <div className="panel-heading">
              <div><span className="panel-kicker">Data export and maintenance</span><h2>Performance report</h2></div>
              <span className="panel-meta">Raw samples are retained for seven days</span>
            </div>
            <div className="report-controls">
              <label>Machine<select value={selectedMachineId ?? ""} onChange={(event) => setSelectedMachineId(event.target.value)}>{machines.map((machine) => <option value={machine.machine_id} key={machine.machine_id}>{machine.display_name ?? machine.hostname}</option>)}</select></label>
              <label>Date range<select value={reportHours} onChange={(event) => setReportHours(Number(event.target.value) as 24 | 168)}><option value={24}>Last 24 hours</option><option value={168}>Last 7 days</option></select></label>
              <div className="report-download-actions">
                <button className="download-report-button" type="button" disabled={!selectedMachineId || reportDownload !== null} onClick={() => void downloadPerformanceReport("csv")}>{reportDownload === "csv" ? "Preparing CSV..." : "Download CSV"}</button>
                <button className="download-report-button pdf" type="button" disabled={!selectedMachineId || reportDownload !== null} onClick={() => void downloadPerformanceReport("pdf")}>{reportDownload === "pdf" ? "Preparing PDF..." : "Download PDF"}</button>
              </div>
            </div>
            {reportNotice && <p className="report-download-notice" role="status">{reportNotice}</p>}
            <div className="report-preview" aria-live="polite">
              <div className="report-preview-heading"><h3>What this report will contain</h3>{reportPreview && <span>{reportPreview.first_sample_at && reportPreview.latest_sample_at ? `${formatCapturedAt(reportPreview.first_sample_at)} – ${formatCapturedAt(reportPreview.latest_sample_at)}` : "No readings in this range"}</span>}</div>
              {reportPreviewLoading && !reportPreview ? <div className="empty-panel"><strong>Reading this computer's saved data</strong><span>The preview appears in a moment.</span></div> : reportPreview ? <>
                <div className="report-preview-grid">
                  <article><span>Readings</span><strong>{reportPreview.sample_count.toLocaleString()}</strong><small>{reportPreview.coverage_percent.toFixed(0)}% of the expected readings</small><i className="report-meter"><b style={{ width: `${Math.min(100, reportPreview.coverage_percent)}%` }} /></i></article>
                  <article><span>CPU average / peak</span><strong>{reportPreview.average_cpu_percent === null ? "--" : `${reportPreview.average_cpu_percent.toFixed(0)}%`} <small>/ {reportPreview.peak_cpu_percent === null ? "--" : `${reportPreview.peak_cpu_percent.toFixed(0)}%`}</small></strong></article>
                  <article><span>Memory average / peak</span><strong>{reportPreview.average_ram_percent === null ? "--" : `${reportPreview.average_ram_percent.toFixed(0)}%`} <small>/ {reportPreview.peak_ram_percent === null ? "--" : `${reportPreview.peak_ram_percent.toFixed(0)}%`}</small></strong></article>
                  <article><span>System drive peak</span><strong>{reportPreview.peak_disk_percent === null ? "--" : `${reportPreview.peak_disk_percent.toFixed(0)}%`}</strong></article>
                  <article><span>Alerts opened / resolved</span><strong>{reportPreview.alerts_opened} <small>/ {reportPreview.alerts_resolved}</small></strong></article>
                  <article><span>Reliability events</span><strong>{reportPreview.reliability_events}</strong></article>
                </div>
                <p className={`report-preview-verdict ${reportPreview.status}`}><strong>{reportPreview.headline}</strong> {reportPreview.summary}</p>
              </> : <div className="empty-panel"><strong>No preview available</strong><span>Choose a computer that has sent readings.</span></div>}
              <div className="report-formats">
                <div><strong>CSV</strong><span>Every saved reading, one row each. Open it in Excel or Google Sheets to sort, filter, or make your own charts.</span></div>
                <div><strong>PDF</strong><span>A short printable summary with charts, ready to hand in or attach to an email.</span></div>
              </div>
            </div>
            <p className="report-note">Backups preserve the complete SQLite database. Run <code>.\scripts\backup-syswatch.ps1</code> from the project root.</p>
          </section>
          </>}
    </>
  );
}
