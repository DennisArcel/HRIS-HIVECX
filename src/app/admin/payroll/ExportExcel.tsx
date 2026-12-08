"use client";
import { useState } from "react";
import { computePay, docName, isIC } from "@/lib/payroll-calc";
import type { PRow } from "./PayrollTable";

type Period = { from: string; to: string; label: string };
type Kind = "text" | "money" | "hrs" | "int";
type Col = { h: string; kind: Kind; sum?: boolean };
type V = string | number | null;

const COLS: Col[] = [
  { h: "Employee ID", kind: "text" }, { h: "Name", kind: "text" }, { h: "Position", kind: "text" },
  { h: "Worker type", kind: "text" }, { h: "Document", kind: "text" },
  { h: "Pay period", kind: "text" }, { h: "Period from", kind: "text" }, { h: "Period to", kind: "text" }, { h: "Payroll status", kind: "text" },
  { h: "Monthly salary", kind: "money" }, { h: "Hourly rate", kind: "money" },
  { h: "Hours worked", kind: "hrs", sum: true }, { h: "Days worked", kind: "int", sum: true },
  { h: "Approved leave days", kind: "int", sum: true }, { h: "Absent days", kind: "int", sum: true },
  { h: "Clock-ins without clock-out", kind: "int", sum: true }, { h: "Paid hours", kind: "hrs", sum: true },
  { h: "Basic pay", kind: "money", sum: true }, { h: "Allowances", kind: "money", sum: true },
  { h: "Overtime hours", kind: "hrs", sum: true }, { h: "Overtime pay", kind: "money", sum: true },
  { h: "Additional pay", kind: "money", sum: true }, { h: "Additional pay details", kind: "text" },
  { h: "Gross pay", kind: "money", sum: true },
  { h: "SSS", kind: "money", sum: true }, { h: "PhilHealth", kind: "money", sum: true }, { h: "Pag-IBIG", kind: "money", sum: true },
  { h: "Monthly taxable income", kind: "money" }, { h: "Monthly withholding tax", kind: "money" },
  { h: "Withholding tax (this cutoff)", kind: "money", sum: true },
  { h: "Total deductions", kind: "money", sum: true }, { h: "Net pay", kind: "money", sum: true },
];

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const r2 = (n: number) => Math.round(n * 100) / 100;
/** Text as it shows in the sheet (used to size the columns). */
const show = (v: V, kind: Kind) =>
  v == null || v === "" ? "" : typeof v === "string" ? v
    : kind === "money" ? v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : kind === "hrs" ? v.toFixed(2) : String(Math.round(v));

export function ExportExcel({ rows, period, processed }: { rows: PRow[]; period: Period; processed: boolean }) {
  const [busy, setBusy] = useState(false);

  /** One array per employee, numbers kept as numbers so Excel can sum them. */
  function build(): { body: V[][]; total: V[] } {
    const body: V[][] = rows.map((r) => {
      const w = { salary_monthly: r.monthly, worker_type: r.workerType };
      const x = computePay(w, r.adj, r.otHours, r.hours);
      const extras = (x.extras ?? []).filter((z: { amt: number | string }) => +z.amt > 0);
      const extrasTotal = extras.reduce((s: number, z: { amt: number | string }) => s + (+z.amt || 0), 0);
      return [
        r.code, r.name, r.position ?? "", isIC(w) ? "Independent contractor" : "Employee", docName(r.workerType),
        period.label, period.from, period.to, processed ? "Processed" : "Draft",
        r2(num(x.monthly ?? r.monthly)), r2(num(x.rate)),
        r2(num(r.hours.hours)), r.hours.days, r.hours.leaveDays, r.hours.absent, r.hours.missingOut, x.hoursPaid != null ? r2(num(x.hoursPaid)) : null,
        r2(num(x.basic)), r2(num(x.allow)), r2(num(x.otHrs)), r2(num(x.ot)), r2(extrasTotal),
        extras.map((z: { label: string; amt: number | string }) => `${z.label || "Additional pay"}: ${r2(+z.amt).toFixed(2)}`).join("; "),
        r2(num(x.g)),
        r2(num(x.sss)), r2(num(x.ph)), r2(num(x.pg)), r2(num(x.taxableMonthly)), r2(num(x.txMonthly)), r2(num(x.tx)),
        r2(num(x.ded)), r2(num(x.net)),
      ];
    });
    const total: V[] = COLS.map((c, i) => {
      if (i === 0) return "TOTAL";
      if (i === 1) return `${rows.length} employee${rows.length === 1 ? "" : "s"}`;
      return c.sum ? r2(body.reduce((s, r) => s + num(r[i]), 0)) : null;
    });
    return { body, total };
  }

  function save(blob: Blob, ext: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `payroll_${period.from}_to_${period.to}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Excel file: auto-fitted columns, number formats, frozen header, and a protected (read-only) sheet. */
  async function downloadXlsx() {
    setBusy(true);
    try {
      const mod = await import("exceljs");
      // exceljs is CommonJS: depending on the bundler the classes sit on the module or on its default export
      const ExcelJS = ((mod as unknown as { default?: typeof mod }).default ?? mod) as typeof mod;
      const { body, total } = build();
      const wb = new ExcelJS.Workbook();
      wb.creator = "Hive HRIS";
      const ws = wb.addWorksheet("Payroll", { views: [{ state: "frozen", xSplit: 2, ySplit: 1 }] });

      ws.addRow(COLS.map((c) => c.h));
      body.forEach((r) => ws.addRow(r));
      ws.addRow(total);

      const thin = { style: "thin" as const, color: { argb: "FFBFBFBF" } };
      const border = { top: thin, left: thin, bottom: thin, right: thin };
      const lastRow = ws.rowCount;

      ws.eachRow((row, rn) => {
        row.eachCell({ includeEmpty: true }, (cell, cn) => {
          if (cn > COLS.length) return;
          const col = COLS[cn - 1];
          cell.border = border;
          cell.alignment = { vertical: "middle", horizontal: col.kind === "text" ? "left" : "right", wrapText: rn === 1 };
          if (rn === 1) {
            cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F2937" } };
            cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
          } else {
            if (col.kind === "money") cell.numFmt = "#,##0.00";
            else if (col.kind === "hrs") cell.numFmt = "0.00";
            else if (col.kind === "int") cell.numFmt = "0";
            if (rn === lastRow) {
              cell.font = { bold: true };
              cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
              cell.border = { ...border, top: { style: "medium", color: { argb: "FF000000" } } };
            } else if (col.h === "Net pay" || col.h === "Gross pay") {
              cell.font = { bold: true };
            }
          }
        });
      });
      ws.getRow(1).height = 34;

      // Auto-fit: widest text in each column (header wraps, so it counts at about half its length)
      COLS.forEach((c, i) => {
        let w = Math.ceil(c.h.length * 0.6);
        for (const r of [...body, total]) w = Math.max(w, show(r[i], c.kind).length);
        ws.getColumn(i + 1).width = Math.min(48, Math.max(9, w + 3));
      });

      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLS.length } };

      // Read-only: every cell (including the blank ones) is locked, so nothing can be typed.
      // No password: HR can still unlock it from Review > Unprotect Sheet if they ever need to.
      await ws.protect("", {
        selectLockedCells: true, selectUnlockedCells: true,
        formatColumns: true,            // allow widening a column
        autoFilter: true,               // allow the filter drop-downs
        formatCells: false, formatRows: false, insertRows: false, insertColumns: false,
        deleteRows: false, deleteColumns: false, sort: false, insertHyperlinks: false,
      });

      const buf = await wb.xlsx.writeBuffer();
      save(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "xlsx");
    } catch (e) {
      console.error(e);
      alert("Couldn't build the Excel file. Make sure exceljs is installed (npm install exceljs).");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className="sm"
      disabled={rows.length === 0 || busy}
      onClick={() => void downloadXlsx()}
      title="Download this pay period as an Excel file (auto-fitted columns, read-only)"
    >
      {busy ? "Preparing…" : "Export Excel"}
    </button>
  );
}