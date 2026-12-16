import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

/**
 * Landing route for links in Supabase emails (password reset, etc.).
 * Handles both link styles:
 *  - ?code=...                       (default Supabase template, PKCE)
 *  - ?token_hash=...&type=recovery   (custom template, works on any device/browser)
 * Either one signs the user in, then sends them on to `next`.
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const next = url.searchParams.get("next") ?? "/reset-password";
  // Only allow same-site paths so the link can't be turned into an open redirect.
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/reset-password";

  const sb = await supabaseServer();

  if (tokenHash && type) {
    const { error } = await sb.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(safeNext, url.origin));
    console.error("[auth/confirm] verifyOtp failed:", error.message);
  } else if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(safeNext, url.origin));
    console.error("[auth/confirm] exchangeCodeForSession failed:", error.message);
  }

  // Expired, already used, or opened in a different browser: the reset page shows "link expired".
  return NextResponse.redirect(new URL("/reset-password", url.origin));
}