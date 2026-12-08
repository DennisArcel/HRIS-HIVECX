import { normalizeWorker, requirementsFor } from "@/lib/doc-types";

/**
 * Total number of required documents still missing across all non-admin staff.
 * Use it in the admin layout/nav to show a badge beside the "Documents" link.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function totalMissingDocs(sb: any): Promise<number> {
  const [people, docs] = await Promise.all([
    sb.from("profiles").select("id, role, worker_type"),
    sb.from("employee_documents").select("employee_id, doc_type"),
  ]);

  const have = new Map<string, Set<string>>();
  for (const d of docs.data ?? []) {
    if (!have.has(d.employee_id)) have.set(d.employee_id, new Set());
    have.get(d.employee_id)!.add(d.doc_type);
  }

  let total = 0;
  for (const p of people.data ?? []) {
    if (p.role === "admin") continue;
    const { required } = requirementsFor(normalizeWorker(p.worker_type));
    total += required.filter((k: string) => !have.get(p.id)?.has(k)).length;
  }
  return total;
}