import { cache } from "react";
import { supabaseServer } from "@/lib/supabase/server";

/**
 * Use at the top of every admin server action and admin page. Throws unless the caller is a signed-in admin.
 * Wrapped in cache(): the layout and the page both call it, but within one request it only asks Supabase once.
 */
export const requireAdmin = cache(async () => {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) throw new Error("Not signed in");
  const { data: me } = await sb.from("profiles").select("full_name, role").eq("id", user.id).single();
  if (!me || me.role !== "admin") throw new Error("Admins only");
  return { id: user.id, name: me.full_name as string };
});