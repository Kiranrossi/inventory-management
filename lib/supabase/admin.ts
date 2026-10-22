import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

/**
 * Full-access Supabase client for background jobs that run without a signed-in
 * person (the daily low-stock email). It bypasses row level security, so it
 * must only be used after the caller has been checked (cron secret or owner).
 *
 * Returns null when SUPABASE_SECRET_KEY isn't configured.
 */
export function createAdminClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) return null;
  return createClient(supabaseEnv().url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
