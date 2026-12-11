import { dow, eachDay } from "./dates";

/**
 * Leave types and allowances (the HR policy list).
 *  - allowance null  = unlimited.
 *  - calendar true   = every calendar day counts (statutory leaves such as maternity); otherwise only working days
 *                      count (rest days and holidays are never deducted).
 *  - sil true        = can be PAID out of the shared Service Incentive Leave pool (5 paid days a year).
 * Stored in leave_requests.type as the `key`.
 */
export type Gender = "Female" | "Male";
export const GENDERS: Gender[] = ["Female", "Male"];

export type LeaveTypeDef = {
  key: string; label: string; allowance: number | null; calendar: boolean; sil: boolean; law?: string; note: string;
  /** Who it applies to. Omitted = everyone. */
  genders?: Gender[];
};

export const SIL_POOL = 5;

export const LEAVE_TYPES: LeaveTypeDef[] = [
  { key: "Service Incentive", label: "Service Incentive Leave", allowance: 5, calendar: false, sil: true, note: "5 paid days a year" },
  { key: "Sick", label: "Sick Leave", allowance: null, calendar: false, sil: true, note: "Unlimited · 5 days paid if Service Incentive Leave is unused" },
  { key: "Vacation", label: "Vacation Leave", allowance: 15, calendar: false, sil: true, note: "Up to the yearly allowance · 5 days paid if Service Incentive Leave is unused" },
  { key: "Emergency", label: "Emergency Leave", allowance: null, calendar: false, sil: true, note: "5 days paid if Service Incentive Leave is unused" },
  { key: "Maternity", label: "Maternity Leave", allowance: 105, calendar: true, sil: false, law: "RA 11210", genders: ["Female"], note: "105 days, +15 days if solo parent" },
  { key: "Paternity", label: "Paternity Leave", allowance: 7, calendar: false, sil: false, law: "RA 8187", genders: ["Male"], note: "7 days" },
  { key: "Solo Parent", label: "Solo Parent Leave", allowance: 7, calendar: false, sil: false, law: "RA 11861", note: "7 days" },
  { key: "VAWC", label: "VAWC Leave", allowance: 10, calendar: false, sil: false, law: "RA 9262", genders: ["Female"], note: "10 days" },
  { key: "Special Leave for Women", label: "Special Leave for Women", allowance: 60, calendar: true, sil: false, law: "RA 9710", genders: ["Female"], note: "Up to 2 months" },
];

export const LEAVE_KEYS = LEAVE_TYPES.map((t) => t.key);
export const typeDef = (k: string) => LEAVE_TYPES.find((t) => t.key === k);
export const typeLabel = (k: string) => typeDef(k)?.label ?? k;

/**
 * Leave types that apply to an employee of this gender.
 * Gender not set: employees only see the leaves for everyone; HR (opts.hr) sees every type so it can still file leave.
 */
export function leavesFor(gender: string | null | undefined, opts?: { hr?: boolean }): LeaveTypeDef[] {
  if (!gender) return opts?.hr ? LEAVE_TYPES : LEAVE_TYPES.filter((t) => !t.genders);
  return LEAVE_TYPES.filter((t) => !t.genders || t.genders.includes(gender as Gender));
}

/** Days a leave uses: working days for most types, calendar days for statutory ones. */
export function daysFor(type: string, from: string, to: string, rest: number[], hols: Set<string>) {
  if (!from || !to || to < from) return 0;
  const cal = !!typeDef(type)?.calendar;
  let n = 0;
  for (const k of eachDay(from, to)) if (cal || (!rest.includes(dow(k)) && !hols.has(k))) n++;
  return n;
}

export type LeaveRow = {
  type: string; from_date: string; to_date: string; status: string; paid: boolean | null; solo_parent: boolean | null;
};
export type BalanceRow = {
  key: string; label: string; allowed: number | null; used: number; pending: number; remaining: number | null; note: string;
};

/** One employee's leave days for a year. `vacationAllowance` comes from the policy table (annual allowance). */
export function computeBalances(leaves: LeaveRow[], year: string, rest: number[], hols: Set<string>, vacationAllowance: number) {
  const mine = leaves.filter((l) => l.from_date.startsWith(year) && (l.status === "Approved" || l.status === "Pending"));
  let silUsed = 0;
  const rows: BalanceRow[] = LEAVE_TYPES.map((def) => {
    let used = 0, pending = 0, solo = false;
    for (const l of mine) {
      if (l.type !== def.key) continue;
      const n = daysFor(l.type, l.from_date, l.to_date, rest, hols);
      if (l.status === "Approved") {
        used += n;
        if (def.sil && l.paid !== false) silUsed += n; // paid days are taken out of the shared 5-day pool
      } else pending += n;
      if (def.key === "Maternity" && l.solo_parent) solo = true;
    }
    const base = def.key === "Vacation" ? vacationAllowance : def.allowance;
    const allowed = base == null ? null : base + (solo ? 15 : 0);
    return { key: def.key, label: def.label, allowed, used, pending, remaining: allowed == null ? null : allowed - used - pending, note: def.note };
  });
  return { rows, sil: { pool: SIL_POOL, used: silUsed, remaining: Math.max(0, SIL_POOL - silUsed) } };
}