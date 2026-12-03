// The browser-only Quick Health Check measurement.
import { QuickCheckResult } from "../types";
import { apiBaseUrl } from "./api";

export function clampScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function browserLabel() {
  const agent = navigator.userAgent;
  if (agent.includes("Edg/")) return "Microsoft Edge";
  if (agent.includes("Chrome/")) return "Google Chrome";
  if (agent.includes("Firefox/")) return "Mozilla Firefox";
  if (agent.includes("Safari/") && !agent.includes("Chrome/")) return "Safari";
  return "Web browser";
}

export async function nextFrame() {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

export async function performQuickCheck(onProgress: (progress: number, phase: string) => void): Promise<QuickCheckResult> {
  onProgress(8, "Checking connection latency");
  const latencyReadings: number[] = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const started = performance.now();
    const response = await fetch(`${apiBaseUrl}/health?quick=${Date.now()}-${attempt}`, { cache: "no-store" });
    if (!response.ok) throw new Error("The SysWatch service is unavailable.");
    latencyReadings.push(performance.now() - started);
    onProgress(18 + attempt * 9, "Checking connection latency");
  }

  onProgress(48, "Measuring browser responsiveness");
  const frameGaps: number[] = [];
  let previousFrame = performance.now();
  for (let frame = 0; frame < 8; frame += 1) {
    await nextFrame();
    const now = performance.now();
    frameGaps.push(now - previousFrame);
    previousFrame = now;
    onProgress(48 + frame * 3, "Measuring browser responsiveness");
  }

  onProgress(78, "Running a short browser compute test");
  await nextFrame();
  const computeStarted = performance.now();
  let checksum = 0;
  for (let index = 1; index <= 350_000; index += 1) checksum += Math.sqrt(index) * Math.sin(index % 360);
  const computeMs = performance.now() - computeStarted + Math.abs(checksum) * 0;
  onProgress(86, "Calculating your score");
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

  onProgress(100, "Health check complete");
  return { score, latencyMs, responsivenessScore, computeScore, browser: browserLabel(), logicalProcessors: navigator.hardwareConcurrency || 0, deviceMemoryGb: memoryNavigator.deviceMemory ?? null, recommendation };
}
