// lib/employee-code.ts
import { randomInt } from "crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const CODE_PREFIX = "HIVE-";

/** A random, unused Employee ID: HIVE- followed by 3 digits (100-999), e.g. HIVE-482. */
export async function nextEmployeeCode(): Promise<string> {
  const { data } = await supabaseAdmin().from("profiles").select("employee_code").like("employee_code", `${CODE_PREFIX}%`);
  const used = new Set((data ?? []).map((r) => r.employee_code as string));
  const free: string[] = [];
  for (let n = 100; n <= 999; n++) {
    const c = CODE_PREFIX + n;
    if (!used.has(c)) free.push(c);
  }
  if (!free.length) throw new Error("No free Employee IDs left (HIVE-100 to HIVE-999).");
  return free[randomInt(free.length)];
}