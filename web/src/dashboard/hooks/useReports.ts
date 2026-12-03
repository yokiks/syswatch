// Report preview and CSV/PDF downloads.
import { useEffect, useState } from "react";
import { apiBaseUrl, apiErrorMessage, apiFetch } from "../../lib/api";
import { DailySummary } from "../../types";
import { type CoreDataState } from "./useCoreData";
import { type PageNavigationState } from "./usePageNavigation";

export function useReports({ activePage, selectedMachineId }: Pick<PageNavigationState, "activePage"> & Pick<CoreDataState, "selectedMachineId">) {
  const [reportHours, setReportHours] = useState<24 | 168>(24);

  const [reportDownload, setReportDownload] = useState<"csv" | "pdf" | null>(null);

  const [reportNotice, setReportNotice] = useState("");

  const [reportPreview, setReportPreview] = useState<DailySummary | null>(null);

  const [reportPreviewLoading, setReportPreviewLoading] = useState(false);

  // Reports page: preview what the CSV/PDF will contain for the chosen computer and range.
  useEffect(() => {
    if (activePage !== "reports" || !selectedMachineId) return;
    let cancelled = false;
    setReportPreviewLoading(true);
    void (async () => {
      try {
        const response = await apiFetch(`${apiBaseUrl}/v1/machines/${selectedMachineId}/daily-summary?hours=${reportHours}`);
        if (!response.ok) throw new Error(`Report preview request failed with HTTP ${response.status}.`);
        if (!cancelled) setReportPreview((await response.json()) as DailySummary);
      } catch {
        if (!cancelled) setReportPreview(null);
      } finally {
        if (!cancelled) setReportPreviewLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activePage, selectedMachineId, reportHours]);

  async function downloadPerformanceReport(format: "csv" | "pdf") {
    if (!selectedMachineId || reportDownload) return;
    setReportDownload(format);
    setReportNotice("");
    try {
      const query = new URLSearchParams({ machine_id: selectedMachineId, hours: String(reportHours) });
      const response = await apiFetch(`${apiBaseUrl}/v1/reports/performance.${format}?${query.toString()}`, { cache: "no-store" });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { detail?: string } | null;
        throw new Error(apiErrorMessage(body, `Report download failed with HTTP ${response.status}.`));
      }
      const blob = await response.blob();
      if (!blob.size) throw new Error("The server returned an empty report file.");
      if (format === "pdf" && !blob.type.toLowerCase().includes("pdf")) throw new Error("The server did not return a valid PDF response.");

      const disposition = response.headers.get("Content-Disposition") ?? "";
      const serverFilename = disposition.match(/filename="?([^";]+)"?/i)?.[1];
      const filename = serverFilename ?? `syswatch-performance-${reportHours}h.${format}`;
      const objectUrl = URL.createObjectURL(blob);
      const downloadLink = document.createElement("a");
      downloadLink.href = objectUrl;
      downloadLink.download = filename;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
      setReportNotice(`${format.toUpperCase()} report downloaded successfully.`);
    } catch (error) {
      setReportNotice(error instanceof Error ? error.message : "The report could not be downloaded.");
    } finally {
      setReportDownload(null);
    }
  }

  return {
    reportHours,
    setReportHours,
    reportDownload,
    setReportDownload,
    reportNotice,
    setReportNotice,
    reportPreview,
    setReportPreview,
    reportPreviewLoading,
    setReportPreviewLoading,
    downloadPerformanceReport,
  };
}

export type ReportsState = ReturnType<typeof useReports>;
