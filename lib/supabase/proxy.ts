import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "./env";

/** Pages a signed-out visitor may open. Everything else needs a login.
 * (/api/cron checks its own secret.) */
const PUBLIC_PATHS = ["/login", "/signup", "/api/cron"];
/** Pages a signed-in user has no reason to see. */
const SIGNED_OUT_ONLY = ["/login", "/signup"];

const matches = (path: string, list: string[]) => list.some((p) => path === p || path.startsWith(`${p}/`));

/**
 * Refreshes the Supabase session cookie and keeps signed-out visitors on the
 * login page. This is only a fast first check: every page and action checks
 * again on the server, and the database enforces access on every query.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const { url, publishableKey } = supabaseEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });

  // Do not run code between creating the client and this call: it refreshes
  // an expired session and must happen before anything reads the user.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const path = request.nextUrl.pathname;

  if (!signedIn && !matches(path, PUBLIC_PATHS)) {
    const loginUrl = new URL("/login", request.url);
    if (path !== "/") loginUrl.searchParams.set("next", path + request.nextUrl.search);
    return redirectKeepingCookies(loginUrl, response);
  }

  if (signedIn && matches(path, SIGNED_OUT_ONLY)) {
    return redirectKeepingCookies(new URL("/", request.url), response);
  }

  return response;
}

function redirectKeepingCookies(to: URL, from: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(to);
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}
