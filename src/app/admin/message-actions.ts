"use server";
import { requireAdmin } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type NewReply = { id: string; employee_id: string; name: string; body: string; created_at: string };

/** Employee replies (hr_replies) that arrived after `since`, oldest first. Admin only. */
export async function checkReplies(since: string): Promise<NewReply[]> {
  if (Number.isNaN(Date.parse(since))) return [];
  await requireAdmin();
  const db = supabaseAdmin();
  const { data } = await db
    .from("hr_replies")
    .select("id, employee_id, body, created_at")
    .gt("created_at", since)
    .order("created_at", { ascending: true })
    .limit(5);
  const rows = data ?? [];
  if (rows.length === 0) return [];
  const ids = [...new Set(rows.map((r) => r.employee_id as string))];
  const { data: people } = await db.from("profiles").select("id, full_name").in("id", ids);
  const nameOf = new Map((people ?? []).map((p) => [p.id as string, p.full_name as string]));
  return rows.map((r) => ({
    id: String(r.id),
    employee_id: r.employee_id as string,
    name: nameOf.get(r.employee_id as string) ?? "Employee",
    body: String(r.body ?? ""),
    created_at: String(r.created_at),
  }));
}
