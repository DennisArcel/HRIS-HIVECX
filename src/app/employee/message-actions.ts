"use server";
import { supabaseServer } from "@/lib/supabase/server";

export type NewMessage = { id: string; title: string; body: string; created_at: string };

/**
 * Direct messages from HR (notifications of kind "hr" without a link, as created by the admin Messages page)
 * that arrived after `since`. Always scoped to the signed-in employee: the browser cannot pick whose messages it gets.
 */
export async function checkMessages(since: string): Promise<NewMessage[]> {
  if (Number.isNaN(Date.parse(since))) return [];
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return [];
  const { data } = await sb
    .from("notifications")
    .select("id, title, body, created_at")
    .eq("employee_id", user.id)
    .eq("kind", "hr")
    .is("link", null)
    .gt("created_at", since)
    .order("created_at", { ascending: true })
    .limit(5);
  return (data ?? []).map((r) => ({
    id: String(r.id),
    title: String(r.title ?? ""),
    body: String(r.body ?? ""),
    created_at: String(r.created_at),
  }));
}