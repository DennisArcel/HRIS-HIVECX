"use server";
import { supabaseServer } from "@/lib/supabase/server";
import { makeToken } from "@/lib/qr";

/** Test helper for the "Simulate a scan" box: returns a fresh signed code for the chosen employee. Admin-only.
 *  The code carries the employee's CURRENT qr_version, so it stays valid after "Generate new QR". */
export async function simulateToken(employeeId: string): Promise<{ ok: boolean; text?: string; msg?: string }> {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, msg: "Unauthorized" };
  const { data: me } = await sb.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") return { ok: false, msg: "Forbidden" };
  const { data: emp } = await sb.from("profiles").select("id, qr_version").eq("id", employeeId).eq("role", "employee").maybeSingle();
  if (!emp) return { ok: false, msg: "Unknown employee" };
  return { ok: true, text: makeToken(emp.id, Number(emp.qr_version) || 0) };
}

export type HistoryRow = { name: string; code: string | null; tin: string | null; tout: string | null; late: boolean; worked: string | null };
export type HistoryDay = { date: string; inCount: number; outCount: number; late: number; rows: HistoryRow[] };

const hm = (t: string | null) => (t ? t.slice(0, 5) : null);
const minsOf = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

/** History button: every day of one month (YYYY-MM) with who clocked in and out. Admin-only. */
export async function getHistory(ym: string): Promise<{ ok: true; days: HistoryDay[] } | { ok: false; msg: string }> {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { ok: false, msg: "Unauthorized" };
  const { data: me } = await sb.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "admin") return { ok: false, msg: "Forbidden" };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return { ok: false, msg: "Bad month" };

  const [y, mo] = ym.split("-").map(Number);
  const last = `${ym}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`;
  const [att, shifts] = await Promise.all([
    sb
      .from("attendance")
      .select("work_date, time_in, time_out, profiles!employee_id(full_name, employee_code, shift_id)")
      .gte("work_date", `${ym}-01`)
      .lte("work_date", last)
      .order("work_date", { ascending: false })
      .limit(5000),
    sb.from("shifts").select("id, start_time"),
  ]);
  if (att.error) return { ok: false, msg: att.error.message };

  const startOf = new Map((shifts.data ?? []).map((s) => [s.id as string, String(s.start_time).slice(0, 5)]));
  const byDay = new Map<string, HistoryRow[]>();
  for (const r of att.data ?? []) {
    const p = (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as
      | { full_name?: string; employee_code?: string | null; shift_id?: string }
      | null;
    const tin = hm(r.time_in as string | null);
    const tout = hm(r.time_out as string | null);
    if (!tin && !tout) continue;
    const start = startOf.get(p?.shift_id ?? "") ?? "09:00";
    const w = tin && tout ? minsOf(tout) - minsOf(tin) : null;
    const row: HistoryRow = {
      name: p?.full_name ?? "Employee",
      code: p?.employee_code ?? null,
      tin,
      tout,
      late: !!tin && minsOf(tin) > minsOf(start),
      worked: w !== null && w >= 0 ? `${Math.floor(w / 60)}h ${w % 60}m` : null,
    };
    const key = r.work_date as string;
    byDay.set(key, [...(byDay.get(key) ?? []), row]);
  }

  const days: HistoryDay[] = [...byDay.entries()]
    .map(([date, rows]) => {
      rows.sort((a, b) => ((a.tin ?? "99:99") < (b.tin ?? "99:99") ? -1 : 1));
      return {
        date,
        rows,
        inCount: rows.filter((x) => x.tin).length,
        outCount: rows.filter((x) => x.tout).length,
        late: rows.filter((x) => x.late).length,
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  return { ok: true, days };
}