"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

const schema = z.object({
  identifier: z.string().trim().min(1, "Enter your email or username."),
  password: z.string().min(1, "Enter your password."),
});

const resetSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Enter your email.").email("Enter a valid email address."),
});

const BAD_LOGIN =
  "Incorrect username or password. If HR created your account, use the temporary password they gave you.";
const UNAVAILABLE = "Sign-in is temporarily unavailable. Please contact HR.";

type ProfileRow = { email: string; role: string; profile_complete: boolean; must_change_password: boolean | null };

/** Resolve a username, email or employee ID (HV-001) to its profile. Throws if the lookup itself fails. */
async function findProfile(identifier: string): Promise<ProfileRow | null> {
  // Strip characters that would break the PostgREST filter string.
  const id = identifier.replace(/[,()]/g, "");
  const { data: rows, error } = await supabaseAdmin()
    .from("profiles")
    .select("email, role, profile_complete, must_change_password")
    .or(
      `username.eq.${id.toLowerCase()},email.eq.${id.toLowerCase()},employee_code.eq.${id.toUpperCase()}`
    )
    .limit(1);
  if (error) throw error;
  return (rows?.[0] as ProfileRow | undefined) ?? null;
}

/** Sign in by username, email or employee ID. Supabase Auth itself only knows emails, so resolve first. */
export async function signIn(_: unknown, fd: FormData): Promise<{ error?: string }> {
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { identifier, password } = parsed.data;

  let target: string;

  try {
    const row = await findProfile(identifier);
    if (!row) return { error: BAD_LOGIN }; // same message as a wrong password so accounts can't be discovered

    const sb = await supabaseServer();
    const { error } = await sb.auth.signInWithPassword({ email: row.email, password });
    if (error) {
      console.error("[signIn] auth error:", error.message);
      return { error: BAD_LOGIN };
    }

    // First login → full setup form (it already includes choosing a password).
    // HR regenerated the password later → only choose a new password, no profile form.
    target =
      row.role !== "admin" && !row.profile_complete
        ? "/employee/setup"
        : row.must_change_password
          ? "/reset-password"
          : row.role === "admin"
            ? "/admin/dashboard"
            : "/employee/home";
  } catch (e) {
    console.error("[signIn] unexpected error:", e);
    return { error: UNAVAILABLE };
  }

  // Outside the try/catch because redirect() works by throwing.
  redirect(target);
}

/**
 * Send a password reset email. Always answers "sent" (unless validation fails) so the
 * form can't be used to check which emails have accounts. Supabase itself sends nothing
 * when the email isn't registered.
 */
export async function requestPasswordReset(
  _: unknown,
  fd: FormData
): Promise<{ error?: string; sent?: boolean }> {
  const parsed = resetSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  try {
    const h = await headers();
    const origin = h.get("origin") ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    const sb = await supabaseServer();
    // Where the email link lands. Must be listed under Supabase → Auth → URL Configuration → Redirect URLs.
    const { error } = await sb.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${origin}/auth/confirm?next=/reset-password`,
    });
    if (error) {
      console.error("[requestPasswordReset] auth error:", error.message);
      // Show the real reason while developing (e.g. rate limits). Production keeps the generic message.
      if (process.env.NODE_ENV === "development") return { error: `[dev] ${error.message}` };
    }
  } catch (e) {
    console.error("[requestPasswordReset] unexpected error:", e);
    return { error: UNAVAILABLE };
  }

  return { sent: true };
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/signin");
}