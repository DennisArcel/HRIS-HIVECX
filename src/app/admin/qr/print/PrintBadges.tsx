"use client";
import { useRef, useState } from "react";

type Badge = { id: string; name: string; svg: string; address: string; phone: string; ecName: string; ecRel: string; ecPhone: string };

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

// Standard ID card (CR80), portrait: 54mm x 85.6mm. 3 x 3 = 9 per page (fits A4 and Letter).
const CSS = `
@page { margin: 8mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #000; background: #fff; }
.page { width: 162mm; height: 256.8mm; margin: 0 auto; display: grid; grid-template-columns: repeat(3, 54mm); grid-template-rows: repeat(3, 85.6mm); break-after: page; page-break-after: always; }
.page:last-child { break-after: auto; page-break-after: auto; }
.badge { width: 54mm; height: 85.6mm; border: 0.2mm dashed #999; border-radius: 3mm; display: flex; flex-direction: column; align-items: center; padding: 3.5mm 3.5mm 3mm; text-align: center; overflow: hidden; }
.brand { font-size: 6pt; letter-spacing: .2em; font-weight: 700; margin-bottom: 1.5mm; }
.qr { width: 34mm; height: 34mm; background: #fff; flex: none; }
.qr svg { width: 100%; height: 100%; display: block; }
.name { margin-top: 2mm; font-size: 9pt; font-weight: 700; line-height: 1.15; word-break: break-word; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.info { width: 100%; margin-top: 2mm; padding-top: 1.8mm; border-top: 0.2mm solid #bbb; text-align: center; display: grid; gap: 1.2mm; }
.lbl { display: block; font-size: 5.5pt; letter-spacing: .08em; text-transform: uppercase; color: #000; font-weight: 800; margin-bottom: .3mm; }
.val { display: block; font-size: 6.5pt; line-height: 1.2; word-break: break-word; }
.addr { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
@media screen {
  body { background: #d9d9d9; padding: 8px 0; }
  .page { background: #fff; margin: 10px auto; padding: 0; }
}
`;

// plain 11-digit numbers print as 0917 123 4567; anything else (older entries) prints as saved
const fmtPh = (v: string) => (/^\d{11}$/.test(v) ? `${v.slice(0, 4)} ${v.slice(4, 7)} ${v.slice(7)}` : v);

// Emergency contact prints as +63 917-123-4567 (accepts 0917…, 63917… or 917…); anything else prints as saved
const fmtIntl = (v: string) => {
  const m = /^(?:0|63)?(9\d{9})$/.exec(v.replace(/\D/g, ""));
  return m ? `+63 ${m[1].slice(0, 3)}-${m[1].slice(3, 6)}-${m[1].slice(6)}` : v;
};

// Back-of-ID emergency block:  Contact: Name (Relationship)  /  Mobile: +63 9XX-XXX-XXXX
function emergencyHtml(b: Badge) {
  let name = b.ecName, phone = b.ecPhone;
  // older entries were saved as one text "Name · phone": split them so they still print correctly
  if (!phone && name.includes("·")) {
    const [n, ...rest] = name.split("·");
    name = n.trim();
    phone = rest.join("·").trim();
  }
  const contact = name ? name + (b.ecRel ? ` (${b.ecRel})` : "") : "—";
  return (
    `<div><span class="lbl">Contact person<br>in case of emergency / if found</span>` +
    `<span class="val">Contact: ${esc(contact)}</span>` +
    `<span class="val">Mobile: ${esc(fmtIntl(phone) || "—")}</span></div>`
  );
}

// One badge on a page the exact size of the ID (for label/sticker printers and PDF). Otherwise it sits on the normal sheet.
const ID_PAGE_CSS = `@page { size: 54mm 85.6mm; margin: 0; } .page { width: 54mm; height: 85.6mm; display: block; }`;

function buildHtml(badges: Badge[], idPage = false) {
  const pages: Badge[][] = [];
  for (let i = 0; i < badges.length; i += 9) pages.push(badges.slice(i, i + 9));
  const body = pages
    .map(
      (p) =>
        `<div class="page">${p
          .map(
            (b) =>
              `<div class="badge"><div class="brand">HIVE HRIS</div><div class="qr">${b.svg}</div><div class="name">${esc(b.name)}</div>` +
              `<div class="info">` +
              `<div><span class="lbl">Address</span><span class="val addr">${esc(b.address || "—")}</span></div>` +
              `<div><span class="lbl">Contact number</span><span class="val">${esc(fmtPh(b.phone) || "—")}</span></div>` +
              emergencyHtml(b) +
              `</div></div>`,
          )
          .join("")}</div>`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Hive HRIS QR badges</title><style>${CSS}${idPage ? ID_PAGE_CSS : ""}</style></head><body>${body}</body></html>`;
}

export function PrintBadges({ badges, single = false }: { badges: Badge[]; single?: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [idPage, setIdPage] = useState(true);   // only used when printing a single badge

  function print() {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  }

  if (badges.length === 0) return <p className="mut">No employees found.</p>;

  return (
    <>
      <div style={{ display: "flex", gap: 12, alignItems: "center", margin: "0 0 12px" }}>
        <button type="button" className="btn" onClick={print}>Print / Save as PDF</button>
        {single && (
          <select aria-label="Page size" value={idPage ? "id" : "sheet"} onChange={(e) => setIdPage(e.target.value === "id")}>
            <option value="id">Page = ID size (54 × 85.6 mm)</option>
            <option value="sheet">Normal sheet (A4 / Letter)</option>
          </select>
        )}
        <span className="mut">{badges.length} badge{badges.length === 1 ? "" : "s"} · {Math.ceil(badges.length / 9)} page{badges.length <= 9 ? "" : "s"}</span>
      </div>
      <iframe
        ref={frame}
        title="QR badge preview"
        srcDoc={buildHtml(badges, single && idPage)}
        style={{ width: "100%", height: "70vh", border: "1px solid #333", borderRadius: 8, background: "#d9d9d9" }}
      />
    </>
  );
}