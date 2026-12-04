import Link from "next/link";
import QRCode from "qrcode";
import { requireAdmin } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { makeBadgeToken } from "@/lib/qr";
import { PrintBadges } from "./PrintBadges";

export const dynamic = "force-dynamic";

// The first value found among these column names is used, so it still works if your profiles columns are named a bit differently.
// If something prints as "—" even though the employee filled it in, add your real column name to the matching list.
const COLS = {
  address: ["address", "home_address", "full_address"],
  phone: ["phone", "contact_number", "contact_no", "mobile", "mobile_number", "phone_number"],
  ecName: ["emergency_contact_name", "emergency_name", "emergency_contact_person", "emergency_contact", "contact_person"],
  ecRel: ["emergency_contact_relationship", "emergency_relationship", "emergency_contact_relation", "emergency_relation", "contact_person_relationship", "relationship"],
  ecPhone: ["emergency_contact_phone", "emergency_contact_number", "emergency_phone", "emergency_number", "emergency_contact_no", "contact_person_number"],
};
const pick = (row: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
};

export default async function PrintQrPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  await requireAdmin();
  // /admin/qr/print?id=<employee id> prints just that one badge
  const { id: wanted } = await searchParams;
  const only = typeof wanted === "string" && /^[0-9a-f-]{36}$/i.test(wanted) ? wanted : null;
  const sb = await supabaseServer();
  let q = sb.from("profiles").select("*").order("full_name");
  if (only) q = q.eq("id", only);
  const { data, error } = await q;

  // Admin accounts don't clock in with a badge, so they're left out.
  const people = (data ?? []).filter((e) => e.role !== "admin");
  const badges = await Promise.all(
    people.map(async (e) => ({
      id: e.id as string,
      name: ((e.full_name as string) ?? "").trim(),
      address: pick(e, COLS.address),
      phone: pick(e, COLS.phone),
      ecName: pick(e, COLS.ecName),
      ecRel: pick(e, COLS.ecRel),
      ecPhone: pick(e, COLS.ecPhone),
      svg: await QRCode.toString(makeBadgeToken(e.id, e.qr_version ?? 0), { type: "svg", margin: 1 }),
    })),
  );

  return (
    <div>
      <p style={{ margin: "0 0 14px" }}>
        <Link
          href="/admin/qr"
          style={{
            display: "inline-block",
            border: "1px solid var(--bd, #333)",
            color: "var(--tx)",
            padding: "8px 16px",
            borderRadius: 999,
            textDecoration: "none",
            fontSize: 14,
          }}
        >
          ← Back
        </Link>
      </p>
      <div className="fig">HR ADMIN / QR BADGES</div>
      <h1 style={{ margin: "8px 0 8px" }}>{only ? "Print QR badge" : "Print all QR badges"}</h1>
      <p className="mut" style={{ marginBottom: 16 }}>
        Sticker for the back of the ID: ID size (54 × 85.6 mm), 9 per page. Shows the QR, full name, address, contact number and emergency contact. In the print window choose <b>Save as PDF</b>, scale <b>100%</b>, and turn off <b>Headers and footers</b>.
      </p>
      {only && (
        <p style={{ margin: "0 0 14px" }}>
          <Link href="/admin/qr/print" style={{ color: "var(--tx)" }}>Print all badges instead</Link>
        </p>
      )}
      {error && <p style={{ color: "var(--bad)" }}>Couldn&apos;t load employees: {error.message}</p>}
      <PrintBadges badges={badges} single={!!only} />
    </div>
  );
}