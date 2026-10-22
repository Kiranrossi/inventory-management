import { describe, expect, it } from "vitest";
import { daysOfStockLeft, parsePeriod, periodBuckets, periodStart } from "./period";

// Thursday 23 Oct 2026, 10:00 in India.
const now = new Date("2026-10-23T04:30:00Z");

describe("periods", () => {
  it("falls back to the last 3 months", () => {
    expect(parsePeriod("12m")).toBe("12m");
    expect(parsePeriod("nonsense")).toBe("90d");
    expect(parsePeriod(undefined)).toBe("90d");
  });

  it("starts on a Monday (weekly) or the 1st (monthly), at midnight India time", () => {
    // This week (Monday 19 Oct) and the 4 before it → Monday 21 Sep.
    expect(periodStart("30d", now).toISOString()).toBe("2026-09-20T18:30:00.000Z");
    expect(periodBuckets("90d", now)).toHaveLength(13);
    expect(periodStart("12m", now).toISOString()).toBe("2025-10-31T18:30:00.000Z");
  });

  it("lists every week up to this one, including empty weeks", () => {
    const weeks = periodBuckets("30d", now);
    expect(weeks.map((w) => w.start)).toEqual(["2026-09-21", "2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19"]);
    expect(weeks[0].label).toBe("21 Sept");
  });

  it("lists twelve months for the year", () => {
    const months = periodBuckets("12m", now);
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ start: "2025-11-01", label: "Nov" });
    expect(months.at(-1)).toEqual({ start: "2026-10-01", label: "Oct" });
  });
});

describe("daysOfStockLeft", () => {
  it("divides stock by the average daily use", () => {
    expect(daysOfStockLeft(75, 25, 30)).toBe(90);
    expect(daysOfStockLeft(5, 30, 30)).toBe(5);
  });

  it("says nothing when nothing was used, and 0 when already out", () => {
    expect(daysOfStockLeft(50, 0, 30)).toBeNull();
    expect(daysOfStockLeft(-6, 10, 30)).toBe(0);
  });
});
