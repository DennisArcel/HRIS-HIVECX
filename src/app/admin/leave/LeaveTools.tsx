"use client";
import { FormEvent, useState, useTransition } from "react";
import { fileLeave, setLeavePaid, toggleBonusRule } from "./actions";
import { LEAVE_TYPES, leavesFor, type BalanceRow } from "@/lib/leave-types";

export function PolicyToggle() {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  return (
    <>
      <button className="sm" disabled={pending} onClick={() => start(async () => setErr((await toggleBonusRule()).error ?? ""))}>
        {pending ? "Switching…" : "Switch bonus rule"}
      </button>
      {err && <p className="err-box"><span>{err}</span></p>}
    </>
  );
}

/** Paid / Unpaid switch on a leave row. Contractors are never paid, so they just show a label. */
export function PaidSelect({ id, paid, contractor }: { id: number; paid: boolean; contractor: boolean }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  if (contractor) return <span className="mut">Unpaid · contractor</span>;
  return (
    <>
      <select
        value={paid ? "yes" : "no"}
        disabled={pending}
        aria-label="Paid or unpaid leave"
        style={{ width: "auto", padding: "6px 10px", fontSize: 13 }}
        onChange={(e) => start(async () => setErr((await setLeavePaid(id, e.target.value === "yes")).error ?? ""))}
      >
        <option value="yes">Paid</option>
        <option value="no">Unpaid</option>
      </select>
      {err && <div className="mut" style={{ color: "var(--bad)", fontSize: 12 }}>{err}</div>}
    </>
  );
}

type Emp = { id: string; full_name: string; worker_type: string; gender: string | null };

export function FileLeaveForm({ emps }: { emps: Emp[] }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const [ok, setOk] = useState(false);
  const [empId, setEmpId] = useState(emps[0]?.id ?? "");
  const [typeSel, setType] = useState(LEAVE_TYPES[0].key);
  const today = new Date().toLocaleDateString("en-CA");
  const emp = emps.find((x) => x.id === empId);
  const contractor = emp?.worker_type === "Independent contractor";
  const types = leavesFor(emp?.gender, { hr: true }); // only the leaves that apply to this employee
  const type = types.some((t) => t.key === typeSel) ? typeSel : types[0].key;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    setErr("");
    setOk(false);
    start(async () => {
      const r = await fileLeave(fd);
      if (r.error) return setErr(r.error);
      form.reset();
      setType(LEAVE_TYPES[0].key);
      setOk(true);
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      {err && <p className="err-box"><span>{err}</span></p>}
      <div>
        <label htmlFor="lfE">Employee</label>
        <select id="lfE" name="e" value={empId} onChange={(e) => setEmpId(e.target.value)}>
          {emps.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="lfT">Leave type</label>
        <select id="lfT" name="t" value={type} onChange={(e) => setType(e.target.value)}>
          {types.map((t) => <option key={t.key} value={t.key}>{t.label}{t.law ? ` (${t.law})` : ""}</option>)}
        </select>
        {!emp?.gender && <div className="mut" style={{ fontSize: 12, marginTop: 4 }}>Gender not set: showing every leave type.</div>}
      </div>
      <div>
        <label htmlFor="lfP">Paid?</label>
        {contractor ? (
          <>
            <input id="lfP" value="Unpaid (contractor)" readOnly aria-readonly="true" />
          </>
        ) : (
          <select id="lfP" name="paid" defaultValue="yes">
            <option value="yes">Paid</option>
            <option value="no">Unpaid</option>
          </select>
        )}
      </div>
      <div>
        <label htmlFor="lfF">Start date <span className="req">*</span></label>
        <input id="lfF" type="date" name="f" min={today} required />
      </div>
      <div>
        <label htmlFor="lfTo">End date <span className="req">*</span></label>
        <input id="lfTo" type="date" name="to" min={today} required />
      </div>
      {type === "Maternity" && (
        <div style={{ alignSelf: "end" }}>
          <label htmlFor="lfS" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input id="lfS" type="checkbox" name="sp" style={{ width: "auto" }} /> Solo parent (+15 days)
          </label>
        </div>
      )}
      <div className="full">
        <label htmlFor="lfR">Reason</label>
        <textarea id="lfR" name="why" rows={2} placeholder="Optional context" />
      </div>
      <div style={{ alignSelf: "end" }}>
        <button className="pri wide" type="submit" disabled={pending}>{pending ? "Adding…" : "Add leave"}</button>
        {ok && <span className="mut" style={{ marginLeft: 12 }}>Leave added and the employee was notified.</span>}
      </div>
    </form>
  );
}

export type EmpBalance = {
  id: string; name: string; contractor: boolean;
  rows: BalanceRow[]; sil: { pool: number; used: number; remaining: number };
};

/** Pick an employee and see their leave days for the year. */
export function LeaveBalances({ emps, year }: { emps: EmpBalance[]; year: string }) {
  const [sel, setSel] = useState(emps[0]?.id ?? "");
  const e = emps.find((x) => x.id === sel);
  if (!emps.length) return <p className="mut">No employees yet.</p>;
  return (
    <div>
      <div style={{ maxWidth: 360 }}>
        <label htmlFor="lbE">Employee</label>
        <select id="lbE" value={sel} onChange={(ev) => setSel(ev.target.value)}>
          {emps.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </div>
      {e && (
        <>
          <p className="mut" style={{ fontSize: 13, margin: "12px 0" }}>
            {e.contractor ? (
              <>Independent contractor: leave is tracked here but is never paid.</>
            ) : (
              <>Paid days from the Service Incentive pool in {year}: <b style={{ color: "var(--tx)" }}>{e.sil.used} of {e.sil.pool} used · {e.sil.remaining} left</b></>
            )}
          </p>
          <div className="wrap">
            <table>
              <thead>
                <tr>{["Leave type", "Allowed", "Used", "Pending", "Remaining", "Rule"].map((h) => <th key={h}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {e.rows.map((r) => (
                  <tr key={r.key}>
                    <td>{r.label}</td>
                    <td>{r.allowed == null ? "Unlimited" : `${r.allowed} days`}</td>
                    <td>{r.used}</td>
                    <td>{r.pending || "—"}</td>
                    <td style={r.remaining != null && r.remaining < 0 ? { color: "var(--bad)" } : undefined}>
                      {r.remaining == null ? "—" : `${r.remaining} days`}
                    </td>
                    <td className="mut" style={{ fontSize: 12.5 }}>{r.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}