"use server";
import { requireAdmin } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { totalMissingDocs } from "@/lib/missing-docs";

export type NavCounts = { docs: number; attendance: number };

/**
 * Numbers for the red counters in the admin sidebar.
 *  docs       = required documents still missing across all employees
 *  attendance = pending attendance corrections + pending overtime/document requests
 */
export async function getNavCounts(): Promise<NavCounts> {
  await requireAdmin();
  const sb = await supabaseServer();
  const [docs, fixes, reqs] = await Promise.all([
    totalMissingDocs(sb),
    sb.from("attendance_corrections").select("id", { count: "exact", head: true }).eq("status", "Pending"),
    sb.from("hr_requests").select("id", { count: "exact", head: true }).eq("status", "Pending"),
  ]);
  return { docs, attendance: (fixes.count ?? 0) + (reqs.count ?? 0) };
}
