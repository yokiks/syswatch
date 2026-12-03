import { describe, expect, it } from "vitest";
import { pageFromHash } from "../navigation";
import type { MetricSample } from "../types";
import { formatBytes, formatDuration } from "./format";
import { assessDeviceHealth, explainReliabilityEvent } from "./insights";

const sample = (overrides: Partial<MetricSample> = {}) => ({
  cpu_percent: 20, ram_percent: 50, ram_used_bytes: 8 * 1024 ** 3, ram_total_bytes: 16 * 1024 ** 3,
  disk_percent: 40, disk_used_bytes: 200 * 1024 ** 3, disk_total_bytes: 500 * 1024 ** 3,
  top_processes: [], drives: [], ...overrides,
}) as unknown as MetricSample;

describe("computer health score", () => {
  it("calls a normal computer healthy", () => {
    const result = assessDeviceHealth(sample(), "online", true, 0);
    expect(result.score).toBe(100);
    expect(result.label).toBe("Healthy");
  });

  it("flags a nearly full drive and memory as needing action", () => {
    const result = assessDeviceHealth(sample({ ram_percent: 95, disk_percent: 97 }), "online", true, 0);
    expect(result.level).toBe("critical");
    expect(result.insights.filter((insight) => insight.level === "critical").map((insight) => insight.metric)).toEqual(["Memory", "Storage"]);
  });

  it("says when the monitor is offline", () => {
    expect(assessDeviceHealth(sample(), "offline", true, 0).label).toBe("Monitor offline");
  });
});

describe("plain-language explanations", () => {
  it("recognises an unexpected shutdown", () => {
    const event = { event_id: 41, provider: "Microsoft-Windows-Kernel-Power", channel: "System" } as Parameters<typeof explainReliabilityEvent>[0];
    expect(explainReliabilityEvent(event).category).toBe("Shutdown");
  });

  it("formats sizes and durations", () => {
    expect(formatBytes(16 * 1024 ** 3)).toBe("16.0 GiB");
    expect(formatDuration(3725)).toBe("1h 2m");
  });
});

describe("page links", () => {
  it("sends old links to the page that now holds them", () => {
    expect(pageFromHash("#alerts")).toBe("alerts");
    expect(pageFromHash("#machines")).toBe("setup");
    expect(pageFromHash("#nonsense")).toBe("overview");
  });
});
