"use client";
// components/PayslipDoc.tsx
// Printable HIVECX payslip (same layout as the template). Independent contractors get a "SETTLEMENT".
import { useEffect } from "react";
import { computePay, isIC } from "@/lib/payroll-calc";

type Calc = ReturnType<typeof computePay>;
type Period = { from: string; to: string; label: string };

export type PayslipDocProps = {
  name: string;
  code: string;
  position: string | null;
  workerType: string;
  period: Period;
  x: Calc; // result of computePay(...)
  department?: string;
  employmentStatus?: string; // e.g. "Regular"
  payDate?: string; // YYYY-MM-DD. Default: 5 days after period end
  employer?: { sss: number; ph: number; pg: number; ec: number }; // optional employer shares
  autoPrint?: boolean;
};

const amt = (n: number) => (Number.isFinite(n) ? n : 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function longDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${String(d).padStart(2, "0")}, ${y}`;
}
function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/** "October 01-15, 2026" */
function periodText(p: Period) {
  const [y, m, d1] = p.from.split("-").map(Number);
  const d2 = Number(p.to.split("-")[2]);
  return `${MONTHS[m - 1]} ${String(d1).padStart(2, "0")}-${String(d2).padStart(2, "0")}, ${y}`;
}
/**
 * Unique per payslip: HCX-<year>-<month><cut-off>-<employee number>
 * e.g. HCX-2026-12A-978 = December 2026, 1st cut-off (A = 1st-15th, B = 16th-end), employee HIVE-978.
 * It is built from the period + Employee ID, so reprinting always gives the same number.
 */
function payrollRef(p: Period, code: string) {
  const [y, m, d] = p.from.split("-");
  const emp = code.replace(/\D/g, "") || code.replace(/[^A-Za-z0-9]/g, "");
  return `HCX-${y}-${m}${Number(d) <= 15 ? "A" : "B"}-${emp}`;
}

/** One agent's payslip / settlement for the selected cut-off. Printed alone: one slip on the left half of a Letter sheet. */
export function PayslipDoc(p: PayslipDocProps) {
  useEffect(() => {
    if (!p.autoPrint) return;
    const t = setTimeout(() => window.print(), 300);
    return () => clearTimeout(t);
  }, [p.autoPrint]);

  return (
    <div className="hx-page">
      <style>{PAYSLIP_CSS}</style>
      <div className="hx-pair">
        <PayslipSheet {...p} />
      </div>
    </div>
  );
}

/** A single payslip / settlement (half a Letter sheet when printed). Text follows the HIVECX PDF templates. */
export function PayslipSheet({ name, code, position, workerType, period, x, department, employmentStatus, payDate, employer, className }: PayslipDocProps & { copy?: string; className?: string }) {
  const ic = isIC({ worker_type: workerType });
  const extrasTotal = (x.extras ?? []).reduce((s: number, z: { amt: number | string }) => s + (+z.amt || 0), 0);

  const earnings: [string, number][] = [
    ["Basic Salary", x.basic],
    ["Overtime Pay", x.ot],
    ["Night Differential", 0],
    ["Allowances / Other Earnings", (x.allow ?? 0) + extrasTotal],
  ];
  const deductions: [string, number][] = [
    ["SSS Contribution", x.sss],
    ["PhilHealth Contribution", x.ph],
    ["Pag-IBIG Contribution", x.pg],
    ["Withholding Tax (BIR)", x.tx],
  ];
  const e = employer;

  return (
    <div className={"hx-slip " + (className ?? "")}>
      <div className="hx-wm" aria-hidden="true">CONFIDENTIAL</div>
      <div className="hx-in">
        <div className="hx-head">
          <div>
            <div className="hx-brand">HIVECX</div>
            <div className="hx-addr">RVBuilding,Sto. Rosario, Capas, Tarlac, Philippines</div>
          </div>
          <div className="hx-right">
            <div className="hx-title">{ic ? "SETTLEMENT" : "PAYSLIP"}</div>
            <div className="hx-sub">{ic ? "SETTLEMENT ADVICE" : "PAY ADVICE"} | CONFIDENTIAL</div>
          </div>
        </div>
        <div className="hx-rule" />

        <table className="hx-box hx-three">
          <tbody>
            <tr>
              <td><b>PAYPERIOD</b><br />{periodText(period)}</td>
              <td><b>PAY DATE</b><br />{longDate(payDate ?? addDays(period.to, 5))}</td>
              <td><b>{ic ? "SETTLEMENT REF." : "PAYROLL REF."}</b><br />{payrollRef(period, code)}</td>
            </tr>
          </tbody>
        </table>

        <table className="hx-box hx-info">
          <tbody>
            <tr><th colSpan={4} className="hx-sec">EMPLOYEE INFORMATION</th></tr>
            <tr>
              <th>Employee Name:</th><td>{name}</td>
              <th>Employment Status:</th><td>{ic ? "Independent Contractor" : employmentStatus ?? ""}</td>
            </tr>
            <tr>
              <th>Employee ID:</th><td>{code}</td>
              <th>Pay Frequency:</th><td>Semi-monthly</td>
            </tr>
            <tr>
              <th>Position:</th><td>{position ?? ""}</td>
              <th>Department:</th><td>{department ?? ""}</td>
            </tr>
          </tbody>
        </table>

        <table className="hx-box hx-amt">
          <tbody>
            <tr><th colSpan={2} className="hx-sec">EARNINGS</th></tr>
            <tr><th>DESCRIPTION</th><th className="hx-num">AMOUNT (PHP)</th></tr>
            {earnings.map(([l, v]) => <tr key={l}><td>{l}</td><td className="hx-num">{amt(v)}</td></tr>)}
            <tr><th>GROSS PAY</th><th className="hx-num">{amt(x.g)}</th></tr>
          </tbody>
        </table>

        <table className="hx-box hx-amt">
          <tbody>
            <tr><th colSpan={2} className="hx-sec">EMPLOYEE DEDUCTIONS</th></tr>
            <tr><th>DESCRIPTION</th><th className="hx-num">AMOUNT (PHP)</th></tr>
            {deductions.map(([l, v]) => <tr key={l}><td>{l}</td><td className="hx-num">{amt(v)}</td></tr>)}
            <tr><th>TOTAL DEDUCTIONS</th><th className="hx-num">{amt(x.ded)}</th></tr>
          </tbody>
        </table>

        <table className="hx-box hx-net">
          <tbody>
            <tr>
              <td>
                <b>{ic ? "NET SETTLEMENT" : "NET PAY"}</b>
                <br />
                Amount payable to employee after deductions
              </td>
              <td className="hx-num hx-netamt">{x.net < 0 ? "-" : ""}₱{amt(Math.abs(x.net))}</td>
            </tr>
          </tbody>
        </table>

        <table className="hx-box hx-amt">
          <tbody>
            <tr><th colSpan={2} className="hx-sec">EMPLOYER CONTRIBUTIONS (FOR INFORMATION ONLY - NOT DEDUCTED FROM EMPLOYEE PAY)</th></tr>
            <tr><th>CONTRIBUTION</th><th className="hx-num">EMPLOYER SHARE (PHP)</th></tr>
            <tr><td>SSS (including applicable MPF share)</td><td className="hx-num">{e ? amt(e.sss) : ""}</td></tr>
            <tr><td>PhilHealth</td><td className="hx-num">{e ? amt(e.ph) : ""}</td></tr>
            <tr><td>Pag-IBIG</td><td className="hx-num">{e ? amt(e.pg) : ""}</td></tr>
            <tr><td>Employees&apos; Compensation (EC)</td><td className="hx-num">{e ? amt(e.ec) : ""}</td></tr>
          </tbody>
        </table>

        <p className="hx-note">
          {ic
            ? "This settlement is a confidential payroll record. Please report any discrepancy to Human Resources."
            : "This payslip is a confidential payroll record. Please report any discrepancy to Human Resources."}
        </p>

        <div className="hx-sign">
          <div className="hx-line" />
          <div>Employee Acknowledgment / Date Received</div>
        </div>
      </div>
    </div>
  );
}

/*
 * Everything is scoped under .hx-slip and starts from "all: revert" so the app's dark theme
 * (table, th, td styles) cannot leak into the printed document.
 */
export const PAYSLIP_CSS = `
.hx-page{display:block;width:100%;max-width:100%;margin:0 auto}
.hx-slip,.hx-slip *{all:revert}
.hx-slip{display:block;position:relative;overflow:hidden;container-type:inline-size;box-sizing:border-box;width:100%;max-width:100%;background:#fff;color:#000;font:12px/1.3 Arial,Helvetica,sans-serif;padding:20px 24px}
.hx-slip .hx-in{display:block;position:relative;z-index:1}
.hx-slip .hx-wm{display:block;position:absolute;left:0;right:0;top:50%;text-align:center;font-family:Calibri,Carlito,"Segoe UI","Arial Narrow",Arial,sans-serif;font-size:19cqw;font-weight:400;letter-spacing:0;line-height:1;color:rgba(0,0,0,.13);transform:translateY(-50%) rotate(-55deg);pointer-events:none;white-space:nowrap;z-index:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.hx-slip .hx-head{display:flex;justify-content:space-between;align-items:flex-end}
.hx-slip .hx-brand,.hx-slip .hx-title{display:block;font-size:20px;font-weight:700}
.hx-slip .hx-addr{display:block;font-size:11px}
.hx-slip .hx-right{display:block;text-align:right}
.hx-slip .hx-sub{display:block;font-size:11px;font-weight:700}
.hx-slip .hx-copy{display:block;font-size:9px;letter-spacing:.06em;color:#555}
.hx-slip .hx-rule{display:block;border-top:1.5px solid #000;margin:4px 0 8px}
.hx-slip table{display:table;width:100%;border-collapse:collapse;margin:0 0 7px;background:transparent}
.hx-slip tbody{display:table-row-group}
.hx-slip tr{display:table-row}
.hx-slip th,.hx-slip td{display:table-cell;padding:3px 6px;text-align:left;vertical-align:middle;font-size:inherit;font-weight:400;letter-spacing:0;text-transform:none;background:transparent;color:#000;border:0}
.hx-slip th{font-weight:700}
.hx-slip table.hx-box{border:1.3px solid #000}
.hx-slip .hx-box td,.hx-slip .hx-box th{border-bottom:1px solid #000}
.hx-slip .hx-box tr:last-child td,.hx-slip .hx-box tr:last-child th{border-bottom:0}
.hx-slip .hx-three td{width:33.3%;padding:4px 6px;border-bottom:0;border-right:1.3px solid #000}
.hx-slip .hx-three td:last-child{border-right:0}
.hx-slip .hx-info td,.hx-slip .hx-info th{border-right:1px solid #000}
.hx-slip .hx-info td:last-child,.hx-slip .hx-info th:last-child,.hx-slip .hx-info th.hx-sec{border-right:0}
.hx-slip .hx-info td,.hx-slip .hx-info th{width:25%}
.hx-slip .hx-info th.hx-sec{width:auto}
.hx-slip .hx-amt tr td:first-child,.hx-slip .hx-amt tr th:first-child{width:50%;border-right:1px solid #000}
.hx-slip .hx-amt th.hx-sec{border-right:0}
.hx-slip .hx-num{text-align:right}
.hx-slip .hx-net td{padding:5px 6px;border:0;vertical-align:middle}
.hx-slip .hx-net td:first-child{width:68%;border-right:1px solid #000}
.hx-slip .hx-netamt{font-size:18px;font-weight:700}
.hx-slip .hx-note{display:block;font-size:11.5px;margin:4px 0 28px}
.hx-slip .hx-sign{display:block;width:55%;font-size:11.5px}
.hx-slip .hx-line{display:block;border-top:1px solid #000;height:26px;margin-bottom:3px}
.hx-cut{display:none}
.hx-portal{display:none}
@page{size:letter;margin:8mm}
@media print{
  body *{visibility:hidden!important}
  .hx-page,.hx-page *{visibility:visible!important}
  .hx-page{position:absolute;left:0;top:0;width:100%;max-width:none}
  body.hx-printing-all > *:not(.hx-portal){display:none!important}
  body.hx-printing-all .hx-portal{display:block!important;position:static!important}

  /* Letter sheet cut in two lengthwise: one slip on each half (left | right) */
  /* the preview dialog must not clip or reposition the printed page */
  .hx-ovl{position:static!important;display:block!important;background:none!important;padding:0!important}
  .hx-dlg{position:static!important;max-width:none!important}
  .hx-scroll{overflow:visible!important;max-height:none!important;border:0!important;padding:0!important;background:none!important;box-shadow:none!important}
  .hx-pair{display:flex;align-items:flex-start;height:248mm;overflow:hidden;break-after:page;page-break-after:always}
  .hx-pair:last-child{break-after:auto;page-break-after:auto}
  .hx-pair .hx-slip{flex:1 1 0;min-width:0}
  .hx-pair .hx-slip:only-child{flex:0 0 calc(50% - 2.5mm)}
  .hx-pair .hx-cut{display:block;align-self:stretch;flex:0 0 0;width:0;overflow:hidden;border-left:1px dashed #888;margin:0 2.5mm}

  .hx-slip{height:auto;overflow:hidden;padding:2mm 1mm}
  .hx-slip .hx-in{font-size:10px}
  .hx-slip .hx-brand,.hx-slip .hx-title{font-size:15px}
  .hx-slip .hx-addr,.hx-slip .hx-sub{font-size:8px}
  .hx-slip .hx-head{gap:6px}
  .hx-slip .hx-netamt{font-size:14px}
  .hx-slip th,.hx-slip td{padding:2px 4px}
  .hx-slip .hx-note{font-size:9px;margin-bottom:22px}
  .hx-slip .hx-sign{font-size:9px;width:75%}
  .hx-slip .hx-line{height:20px}
}
`;