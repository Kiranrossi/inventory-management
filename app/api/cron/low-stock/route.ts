import { NextResponse } from "next/server";
import { runLowStockDigest } from "@/lib/notifications/low-stock";

/**
 * Called once a day by Vercel Cron (see vercel.json). Vercel sends
 * "Authorization: Bearer <CRON_SECRET>"; anything else is refused.
 * Running daily also keeps the free Supabase project from pausing.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const result = await runLowStockDigest();
  return NextResponse.json(result, { status: result.status === "failed" ? 500 : 200 });
}
