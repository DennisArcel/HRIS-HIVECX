import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { WORKER_LABEL, normalizeWorker, requirementsFor, labelFor } from "@/lib/doc-types";
import { signPaths } from "@/lib/documents";
import { DocStyles } from "@/components/DocStyles";

export const dynamic = "force-dynamic";

export default async function AdminDocumentsPage() {
  await requireAdmin();
  const sb = await supabaseServer();
  const [people, docs] = await Promise.all([
    sb.from("profiles").select("id, full_name, role, worker_type, avatar_path").order("full_name"),
    sb.from("employee_documents").select("employee_id, doc_type"),
  ]);

  // employee_id -> set of uploaded doc types
  const have = new Map<string, Set<string>>();
  for (const d of docs.data ?? []) {
    if (!have.has(d.employee_id)) have.set(d.employee_id, new Set());
    have.get(d.employee_id)!.add(d.doc_type);
  }

  const staff = (people.data ?? []).filter((e) => e.role !== "admin");
  const err = people.error?.message ?? docs.error?.message;

  const rows = staff.map((e) => {
    const { required } = requirementsFor(normalizeWorker(e.worker_type));
    const mine = have.get(e.id) ?? new Set<string>();
    const missing = required.filter((k) => !mine.has(k));
    return { e, uploaded: mine.size, missing };
  });

  // Most missing first
  rows.sort((a, b) => b.missing.length - a.missing.length);

  const totalMissing = rows.reduce((s, r) => s + r.missing.length, 0);
  const incompleteAgents = rows.filter((r) => r.missing.length > 0).length;

  const urls = await signPaths(sb, staff.map((e) => e.avatar_path as string).filter(Boolean));

  return (
    <div style={{ maxWidth: 1100 }}>
      <DocStyles />
      <div className="fig">HR ADMIN / DOCUMENTS</div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "8px 0" }}>
        <h1 style={{ margin: 0 }}>Employee documents</h1>
        {totalMissing > 0 && (
          <span
            title={`${totalMissing} missing documents across ${incompleteAgents} agents`}
            style={{ background: "#ef4444", color: "#fff", borderRadius: 999, padding: "3px 12px", fontSize: 13, fontWeight: 600 }}
          >
            {totalMissing} missing
          </span>
        )}
      </div>
      <p className="mut" style={{ marginBottom: 20 }}>
        {totalMissing > 0
          ? `${incompleteAgents} agent${incompleteAgents === 1 ? "" : "s"} still need to submit documents.`
          : "Everyone has submitted their required documents."}
      </p>
      {err && <p style={{ color: "var(--bad)" }}>Couldn&apos;t load documents: {err}</p>}

      <div className="dc-grid">
        {rows.map(({ e, uploaded, missing }, i) => {
          const url = e.avatar_path ? urls[e.avatar_path] : undefined;
          return (
            <div key={e.id} className="dc-card" style={{ animationDelay: `${i * 70}ms`, position: "relative" }}>
              {missing.length > 0 && (
                <span
                  title={missing.map(labelFor).join(", ")}
                  style={{
                    position: "absolute", top: 10, right: 10, zIndex: 5,
                    minWidth: 26, height: 26, padding: "0 8px", borderRadius: 999,
                    background: "#ef4444", color: "#fff", fontSize: 13, fontWeight: 700,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}
                >
                  {missing.length}
                </span>
              )}
              <div className="dc-prev sq dc-photo">
                {url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt={e.full_name} />}
                {!url && (
                  <div className="dc-empty">
                    <div className="dc-avatar">{(e.full_name ?? "?").trim().charAt(0).toUpperCase()}</div>
                    <span>No profile picture yet</span>
                  </div>
                )}
              </div>
              <div className="dc-body">
                <div className="dc-title">
                  <b style={{ fontSize: 16 }}>{e.full_name}</b>
                  <span className="tag">{WORKER_LABEL[normalizeWorker(e.worker_type)]}</span>
                </div>
                <span className="mut" style={{ fontSize: 13 }}>
                  {uploaded} file{uploaded === 1 ? "" : "s"} uploaded
                </span>
                {missing.length > 0 ? (
                  <span style={{ fontSize: 12.5, color: "var(--bad)" }}>
                    missing: {missing.map(labelFor).join(", ")}
                  </span>
                ) : (
                  <span className="tag ok" style={{ width: "fit-content" }}>Complete</span>
                )}
                <Link href={`/admin/documents/${e.id}`} className="dc-btn">Manage documents</Link>
              </div>
            </div>
          );
        })}
      </div>
      {!err && staff.length === 0 && <p className="mut">No employees found.</p>}
    </div>
  );
}