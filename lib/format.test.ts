import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatRelative } from "./format";

describe("dates are always shown in India time", () => {
  it("converts from UTC whatever the server's own time zone", () => {
    // 22 Oct 21:24 UTC is 23 Oct 02:54 in India.
    expect(formatDateTime("2026-10-22T21:24:00Z")).toBe("23 Oct 2026, 2:54 am");
    expect(formatDate("2026-10-22T21:24:00Z")).toBe("23 Oct 2026");
  });

  it("keeps plain dates (e.g. a delivery date) on the same day", () => {
    expect(formatDate("2026-10-23")).toBe("23 Oct 2026");
  });
});

describe("formatRelative", () => {
  const now = new Date("2026-10-23T04:30:00Z");
  it("reads naturally for recent events and falls back to the date", () => {
    expect(formatRelative("2026-10-23T04:29:40Z", now)).toBe("just now");
    expect(formatRelative("2026-10-23T02:30:00Z", now)).toBe("2 hours ago");
    expect(formatRelative("2026-10-22T04:30:00Z", now)).toBe("yesterday");
    expect(formatRelative("2026-10-01T04:30:00Z", now)).toBe("1 Oct 2026");
  });
});
