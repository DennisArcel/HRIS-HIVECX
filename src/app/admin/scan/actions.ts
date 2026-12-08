"use server";
import { supabaseServer } from "@/lib/supabase/server";
import { makeToken } from "@/lib/qr";

/** Test helper for the "Simulate a scan" box: returns a fresh signed code for the chosen employee. Admin-only.
 *  The code carries the employee's CURRENT qr_version, so it stays valid after "Generate new QR". */
export async function simulateToken(
  employeeId: string,
): Promise<{ ok: boolean; text?: string; msg?: string }> {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { ok: false, msg: "Unauthorized" };
  const { data: me } = await sb
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (me?.role !== "admin") return { ok: false, msg: "Forbidden" };
  const { data: emp } = await sb
    .from("profiles")
    .select("id, qr_version")
    .eq("id", employeeId)
    .eq("role", "employee")
    .maybeSingle();
  if (!emp) return { ok: false, msg: "Unknown employee" };
  return { ok: true, text: makeToken(emp.id, Number(emp.qr_version) || 0) };
}

/** Daily quota: 8 hours. A clock-out with fewer worked minutes than this can be marked as an early out. */
const REQUIRED_MIN = 8 * 60;

export type HistoryRow = {
  id: string; // attendance row id (used to save the early-out)
  name: string;
  code: string | null;
  tin: string | null;
  tout: string | null;
  late: boolean;
  worked: string | null;
  short: boolean; // clocked out with less than 8 hours
  earlyOut: boolean;
  reason: string | null;
};
export type HistoryDay = {
  date: string;
  inCount: number;
  outCount: number;
  late: number;
  rows: HistoryRow[];
};

const hm = (t: string | null) => (t ? t.slice(0, 5) : null);
const minsOf = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

/** History button: every day of one month (YYYY-MM) with who clocked in and out. Admin-only. */
export async function getHistory(
  ym: string,
): Promise<{ ok: true; days: HistoryDay[] } | { ok: false; msg: string }> {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { ok: false, msg: "Unauthorized" };
  const { data: me } = await sb
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (me?.role !== "admin") return { ok: false, msg: "Forbidden" };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym))
    return { ok: false, msg: "Bad month" };

  const [y, mo] = ym.split("-").map(Number);
  const last = `${ym}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, "0")}`;
  const [att, shifts] = await Promise.all([
    sb
      .from("attendance")
      .select(
        "id, work_date, time_in, time_out, early_out, early_out_reason, profiles!employee_id(full_name, employee_code, shift_id)",
      )
      .gte("work_date", `${ym}-01`)
      .lte("work_date", last)
      .order("work_date", { ascending: false })
      .limit(5000),
    sb.from("shifts").select("id, start_time"),
  ]);
  if (att.error) return { ok: false, msg: att.error.message };

  const startOf = new Map(
    (shifts.data ?? []).map((s) => [
      s.id as string,
      String(s.start_time).slice(0, 5),
    ]),
  );
  const byDay = new Map<string, HistoryRow[]>();
  for (const r of att.data ?? []) {
    const p = (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as {
      full_name?: string;
      employee_code?: string | null;
      shift_id?: string;
    } | null;
    const tin = hm(r.time_in as string | null);
    const tout = hm(r.time_out as string | null);
    if (!tin && !tout) continue;
    const start = startOf.get(p?.shift_id ?? "") ?? "09:00";
    const w = tin && tout ? minsOf(tout) - minsOf(tin) : null;
    const row: HistoryRow = {
      id: r.id as string,
      name: p?.full_name ?? "Employee",
      code: p?.employee_code ?? null,
      tin,
      tout,
      late: !!tin && minsOf(tin) > minsOf(start),
      worked: w !== null && w >= 0 ? `${Math.floor(w / 60)}h ${w % 60}m` : null,
      short: w !== null && w >= 0 && w < REQUIRED_MIN,
      earlyOut: !!r.early_out,
      reason: (r.early_out_reason as string | null) ?? null,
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

/** Admin only. Marks (or un-marks) a clock-out as an early out, with the reason.
 *  Only allowed when the employee has clocked out with less than the 8-hour quota. */
export async function setEarlyOut(
  attendanceId: string,
  earlyOut: boolean,
  reason: string,
): Promise<
  | { ok: true; earlyOut: boolean; reason: string | null }
  | { ok: false; msg: string }
> {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { ok: false, msg: "Unauthorized" };
  const { data: me } = await sb
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (me?.role !== "admin") return { ok: false, msg: "Forbidden" };
  // attendance ids may be a uuid or a number, so only check that it is a plain, safe value
  attendanceId = String(attendanceId);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(attendanceId))
    return { ok: false, msg: "Bad id" };

  const text = reason.trim().slice(0, 300);
  if (earlyOut && !text)
    return { ok: false, msg: "Please enter the reason for the early out." };

  const { data: row, error } = await sb
    .from("attendance")
    .select("employee_id, work_date, time_in, time_out")
    .eq("id", attendanceId)
    .maybeSingle();
  if (error || !row)
    return { ok: false, msg: error?.message ?? "Attendance record not found" };
  if (!row.time_in || !row.time_out)
    return { ok: false, msg: "The employee hasn't clocked out yet." };
  const w =
    minsOf(String(row.time_out).slice(0, 5)) -
    minsOf(String(row.time_in).slice(0, 5));
  if (earlyOut && w >= REQUIRED_MIN)
    return { ok: false, msg: "This employee already completed 8 hours." };

  const patch = earlyOut
    ? { early_out: true, early_out_reason: text }
    : { early_out: false, early_out_reason: null };
  const { data: changed, error: e2 } = await sb
    .from("attendance")
    .update(patch)
    .eq("id", attendanceId)
    .select("id");
  if (e2) return { ok: false, msg: e2.message };
  // RLS can silently block an update (0 rows, no error): report it instead of pretending it saved
  if (!changed || changed.length === 0)
    return {
      ok: false,
      msg: "Not saved: the database blocked the update (check the attendance table's RLS policy for admins).",
    };
  // Tell the employee (best effort: a failed notification never blocks the save)
  if (earlyOut) {
    try {
      await sb.from("notifications").insert({
        employee_id: row.employee_id,
        kind: "hr",
        title: "Marked as early out",
        body: `${row.work_date}: ${text}`,
        link: "/employee/attendance",
      });
    } catch {}
  }
  return { ok: true, earlyOut, reason: earlyOut ? text : null };
}
