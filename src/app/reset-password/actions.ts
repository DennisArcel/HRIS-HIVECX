"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

const schema = z
  .object({
    password: z
      .string()
      .min(8, "Use at least 8 characters.")
      .regex(/[a-zA-Z]/, "Include at least one letter and one number.")
      .regex(/\d/, "Include at least one letter and one number."),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { message: "The passwords don’t match.", path: ["confirm"] });

export async function updatePassword(_: unknown, fd: FormData): Promise<{ error?: string }> {
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  let target: string;

  try {
    const sb = await supabaseServer();
    const { data: { user } } = await sb.auth.getUser();
    if (!user?.email) return { error: "Your reset link has expired. Request a new one from the sign-in page." };

    // Read the profile first: tells us if HR's temporary password is still in force.
    const admin = supabaseAdmin();
    const { data: before } = await admin
      .from("profiles")
      .select("role, profile_complete, must_change_password")
      .eq("email", user.email)
      .maybeSingle();

    const { error } = await sb.auth.updateUser({ password: parsed.data.password });
    if (error) {
      if (error.code === "same_password") {
        // Still on HR's temporary password: they must pick a different one.
        if (before?.must_change_password) return { error: "Choose a new password, not the temporary one HR gave you." };
        // Otherwise an earlier submit (e.g. a double click while the page was loading) already saved it: carry on.
      } else if (error.code === "weak_password") {
        return { error: "That password is too weak. Try a longer one." };
      } else {
        console.error("[updatePassword] auth error:", error.message);
        return { error: "Couldn’t update your password. Please try again." };
      }
    }

    // Password is now the employee's own, so clear HR's "must change password" flag.
    const { error: flagError } = await admin
      .from("profiles")
      .update({ must_change_password: false })
      .eq("email", user.email);
    if (flagError) console.error("[updatePassword] could not clear must_change_password:", flagError);
    const row = before;

    target =
      row?.role === "admin"
        ? "/admin/dashboard"
        : row?.profile_complete
          ? "/employee/home"
          : "/employee/setup";
  } catch (e) {
    console.error("[updatePassword] unexpected error:", e);
    return { error: "Couldn’t update your password. Please try again." };
  }

  // User is already signed in (by the reset link or by signing in with HR's temporary password).
  redirect(target);
}