import { describe, expect, it } from "vitest";
import { orderMessage, suggestedOrderQty } from "@/lib/reorder/order-list";
import { type LowItem, renderDigest, shouldSendDigest } from "./digest";

const day = (n: number) => new Date(Date.UTC(2026, 9, n, 4));

describe("shouldSendDigest", () => {
  it("never emails an empty list", () => {
    expect(shouldSendDigest([], null, day(23))).toBe(false);
  });

  it("emails when something newly ran low", () => {
    expect(shouldSendDigest([{ id: 1 }], null, day(23))).toBe(true);
    expect(shouldSendDigest([{ id: 1 }, { id: 2 }], { sentAt: day(22), productIds: [1] }, day(23))).toBe(true);
  });

  it("stays quiet for the same list until a weekly reminder is due", () => {
    expect(shouldSendDigest([{ id: 1 }], { sentAt: day(20), productIds: [1, 2] }, day(23))).toBe(false);
    expect(shouldSendDigest([{ id: 1 }], { sentAt: day(16), productIds: [1] }, day(23))).toBe(true);
  });
});

describe("order quantities and messages", () => {
  it("refills to the alert level plus the usual order", () => {
    expect(suggestedOrderQty(5, 10, 20)).toBe(25);
    expect(suggestedOrderQty(-6, 10, null)).toBe(26);
    expect(suggestedOrderQty(12, 10, 20)).toBe(20);
  });

  it("writes a WhatsApp-ready list, with edge bands in metres", () => {
    const message = orderMessage(
      [
        { id: 1, name: "16mm CCP BWP Ply - Century Club Prime", categoryName: "Core materials", unit: "sheet", onHand: 5, minLevel: 10, status: "low", orderQty: 25 },
        { id: 2, name: "2 x 22 mm 6953 Harbor Grey Edgeband", categoryName: "Edge bands", unit: "mm", onHand: 0, minLevel: 50000, status: "out", orderQty: 100000 },
      ],
      { business: "Modulr Homes", date: day(23) },
    );
    expect(message).toBe(
      [
        "*Order list – Modulr Homes*",
        "23 Oct 2026",
        "",
        "*Core materials*",
        "• 16mm CCP BWP Ply - Century Club Prime: 25 sheets",
        "",
        "*Edge bands*",
        "• 2 x 22 mm 6953 Harbor Grey Edgeband: 100 m",
      ].join("\n"),
    );
  });
});

describe("renderDigest", () => {
  const items: LowItem[] = [
    { id: 1, name: "Knob <brass>", categoryName: "Hardware", unit: "piece", onHand: 3, minLevel: 10, status: "low", suggestedQty: 17 },
  ];

  it("summarises the list and links to the order page", () => {
    const { subject, text, html } = renderDigest(items, "https://stock.example.com/");
    expect(subject).toBe("1 item needs reordering – Modulr Stock");
    expect(text).toContain("• Knob <brass> (Hardware): 3 pcs left, alert at 10 pcs. Suggested order: 17 pcs.");
    expect(text).toContain("https://stock.example.com/to-order");
    expect(html).toContain("Knob &lt;brass&gt;");
  });
});
