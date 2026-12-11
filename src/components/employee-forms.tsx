"use client";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";
import { Modal } from "./ui";
import type { Shift } from "@/lib/employee-calc";
import { daysFor, leavesFor, typeDef } from "@/lib/leave-types";
import {
  changePassword, completeSetup, signOutOthers, submitFix, submitLeave, updateContact, type Result,
} from "@/app/employee/actions";

/** <form> that runs a server action, shows its message, and optionally resets / refreshes on success. */
function ActionForm({
  action, children, submit, reset = true, onOk, className, validate, popup,
}: {
  action: (f: FormData) => Promise<Result | void>; children: ReactNode; submit: string;
  reset?: boolean; onOk?: () => void; className?: string;
  validate?: (f: FormData) => string | null;   // return a message to stop the submit and show it
  popup?: { title: string; body: string };     // success popup (replaces the small inline success message)
}) {
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [res, setRes] = useState<Result | null>(null);
  const [pop, setPop] = useState(false);
  return (
    <>
    <form ref={ref} className={className} noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const bad = validate?.(fd);
        if (bad) { setRes({ ok: false, msg: bad } as Result); return; }
        setRes(null);
        start(async () => {
          const r = await action(fd);       // setup redirects on success, so r may never arrive
          if (!r) return;
          setRes(r);
          if (r.ok) { if (reset) ref.current?.reset(); router.refresh(); onOk?.(); if (popup) setPop(true); }
        });
      }}>
      {children}
      {res && !(res.ok && popup) && (
        <div className={"full " + (res.ok ? "hintbox" : "err-box")} role={res.ok ? "status" : "alert"}
          style={res.ok ? { color: "var(--ok)" } : { color: "var(--bad)" }}>{res.msg}</div>
      )}
      <div className="full"><button suppressHydrationWarning className="pri wide" type="submit" disabled={pending}>{pending ? "Working…" : submit}</button></div>
    </form>
    {pop && popup && (
      <Modal>
        <div className="fig">SUCCESS</div>
        <h3 style={{ marginTop: 10 }}>{popup.title}</h3>
        <p className="mut" style={{ margin: "8px 0 0" }}>{popup.body}</p>
        <div className="mact">
          <button type="button" className="pri" autoFocus onClick={() => setPop(false)}>OK</button>
        </div>
      </Modal>
    )}
    </>
  );
}

/* ---------------- phone numbers: digits only, exactly 11, shown as 0917 123 4567 ---------------- */
const PH_RE = /^09\d{9}$/;
const digitsOf = (v: string) => {
  let d = v.replace(/\D/g, "");
  if (d.startsWith("63") && d.length === 12) d = "0" + d.slice(2);   // +63 917 … → 0917 …
  return d.slice(0, 11);
};
const fmtPh = (d: string) => [d.slice(0, 4), d.slice(4, 7), d.slice(7, 11)].filter(Boolean).join(" ");
const phoneCheck = (...fields: [name: string, label: string][]) => (fd: FormData) => {
  for (const [n, label] of fields) {
    if (!PH_RE.test(String(fd.get(n) ?? ""))) return `${label} must be 11 digits and start with 09 (e.g. 0917 123 4567).`;
  }
  return null;
};

const need = (...fields: [name: string, label: string][]) => (fd: FormData) => {
  for (const [n, label] of fields) if (!String(fd.get(n) ?? "").trim()) return `${label} is required.`;
  return null;
};
const both = (...v: ((fd: FormData) => string | null)[]) => (fd: FormData) => {
  for (const f of v) { const m = f(fd); if (m) return m; }
  return null;
};
// older profiles stored the emergency contact as one text "Name · phone": split it to prefill the new fields
const splitLegacy = (s: string) => {
  const [n, ...r] = s.split("·");
  return { name: n.trim(), phone: r.join("·").trim() };
};

const REL_OPTIONS = ["Mother", "Father", "Spouse", "Partner", "Sibling", "Child", "Relative", "Friend"];

/** Dropdown of common relationships (always shows the full list) + "Other…" for anything else. The form receives the final text as "ecr". */
function RelationshipField({ id, defaultValue = "" }: { id: string; defaultValue?: string }) {
  const preset = REL_OPTIONS.includes(defaultValue);
  const [sel, setSel] = useState(defaultValue ? (preset ? defaultValue : "Other") : "");
  const [other, setOther] = useState(preset ? "" : defaultValue);
  const value = sel === "Other" ? other.trim() : sel;
  return (
    <div>
      <label htmlFor={id}>Relationship <span className="req">*</span></label>
      <select id={id} value={sel} onChange={(e) => setSel(e.target.value)}>
        <option value="" disabled>Select…</option>
        {REL_OPTIONS.map((x) => <option key={x} value={x}>{x}</option>)}
        <option value="Other">Other…</option>
      </select>
      {sel === "Other" && (
        <input aria-label="Specify relationship" style={{ marginTop: 8 }} value={other} maxLength={40}
          placeholder="Specify relationship" onChange={(e) => setOther(e.target.value)} />
      )}
      <input type="hidden" name="ecr" value={value} />
    </div>
  );
}

/** Visible box formats as you type and ignores anything that isn't a digit; the form receives plain digits. */
function PhoneField({ id, name, label, placeholder, defaultValue = "", auto }: {
  id: string; name: string; label: string; placeholder: string; defaultValue?: string; auto?: string;
}) {
  const [d, setD] = useState(() => digitsOf(defaultValue));
  return (
    <div>
      <label htmlFor={id}>{label} <span className="req">*</span></label>
      <input id={id} type="tel" inputMode="numeric" autoComplete={auto} placeholder={placeholder} required
        value={fmtPh(d)} onChange={(e) => setD(digitsOf(e.target.value))} />
      <input type="hidden" name={name} value={d} />
    </div>
  );
}

function PwField({ id, name, label, auto }: { id: string; name: string; label: string; auto: string }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id}>{label} <span className="req">*</span></label>
      <div className="pw">
        <input suppressHydrationWarning id={id} name={name} type={show ? "text" : "password"} autoComplete={auto} required />
        <button suppressHydrationWarning type="button" onClick={() => setShow((s) => !s)}>{show ? "Hide" : "Show"}</button>
      </div>
    </div>
  );
}

/* ---------------- leave ---------------- */
export function LeaveForm({ today, shift, hols, remaining, gender }: {
  today: string; shift: Shift; hols: Record<string, string>; remaining: number; gender: string | null;
}) {
  const types = leavesFor(gender); // only the leaves that apply to this employee, names only
  const [type, setType] = useState(types[0].key);
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const n = from && to ? daysFor(type, from, to, shift.rest, new Set(Object.keys(hols))) : null;
  const cal = !!typeDef(type)?.calendar;
  return (
    <ActionForm action={submitLeave} submit="Submit request"
      popup={{ title: "Leave request sent!", body: "Your leave request has been sent to HR. Please wait for HR to approve it. You can check its status in Leave history below." }} onOk={() => { setFrom(""); setTo(""); setType(types[0].key); }}>
      <div><label htmlFor="lvT">Leave type <span className="req">*</span></label>
        <select id="lvT" name="t" value={type} onChange={(e) => setType(e.target.value)}>
          {types.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select></div>
      <div><label htmlFor="lvF">Start date <span className="req">*</span></label>
        <input id="lvF" type="date" name="f" min={today} value={from} onChange={(e) => setFrom(e.target.value)} required /></div>
      <div><label htmlFor="lvTo">End date <span className="req">*</span></label>
        <input id="lvTo" type="date" name="to" min={from || today} value={to} onChange={(e) => setTo(e.target.value)} required /></div>
      <div className="hintbox" aria-live="polite">
        {n === null
          ? "Pick your dates — the number of leave days is calculated automatically."
          : <><b style={{ color: "var(--tx)" }}>{n} leave day{n === 1 ? "" : "s"}</b> — {cal ? "every calendar day counts" : "rest days and holidays are excluded"}.{type === "Vacation" && <> Available right now: <b style={{ color: "var(--tx)" }}>{remaining} days</b>.</>}</>}
      </div>
      <div className="full"><label htmlFor="lvR">Reason</label>
        <textarea id="lvR" name="why" rows={2} maxLength={500} placeholder="Optional context for HR" /></div>
    </ActionForm>
  );
}

/* ---------------- attendance correction ---------------- */
export function FixForm({ today }: { today: string }) {
  return (
    <ActionForm action={submitFix} submit="Submit request"
      popup={{ title: "Correction request sent", body: "HR will review your attendance correction request." }}>
      <div><label htmlFor="fxD">Date of attendance <span className="req">*</span></label>
        <input id="fxD" type="date" name="d" max={today} required /></div>
      <div><label htmlFor="fxT">Correction type <span className="req">*</span></label>
        <select id="fxT" name="ty"><option>Forgot to Clock In</option><option>Forgot to Clock Out</option><option>Incorrect Clock In</option><option>Incorrect Clock Out</option></select></div>
      <div><label htmlFor="fxTime">Requested time <span className="req">*</span></label>
        <input id="fxTime" type="time" name="time" required /></div>
      <div className="full"><label htmlFor="fxW">Reason for correction <span className="req">*</span></label>
        <textarea id="fxW" name="why" rows={2} maxLength={500} placeholder="e.g. I left the office in an emergency and forgot to clock out." required /></div>
    </ActionForm>
  );
}

/* ---------------- profile ---------------- */
export function ContactForm({ ph, email, addr, ec = "", ecn, ecr = "", ecp }: {
  ph: string; email: string; addr: string;
  ec?: string;                                    // old single-field value ("Name · phone"), used only if ecn/ecp are empty
  ecn?: string; ecr?: string; ecp?: string;       // emergency contact name / relationship / number
}) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);   // success popup, shown after the form closes
  const legacy = splitLegacy(ec);
  const ecName = ecn || legacy.name, ecPhone = ecp || legacy.phone;
  const savedModal = saved && (
    <Modal>
      <div className="fig">SAVED</div>
      <h3 style={{ marginTop: 10 }}>Saved Successfully!</h3>
      <p className="mut" style={{ margin: "8px 0 0" }}>Your profile has been saved successfully!</p>
      <div className="mact">
        <button className="pri" autoFocus onClick={() => setSaved(false)}>OK</button>
      </div>
    </Modal>
  );
  if (!open) return (
    <>
      {savedModal}
      <button suppressHydrationWarning className="pri" onClick={() => setOpen(true)}><Icon name="edit" /> Edit contact details</button>
    </>
  );
  return (
    <div className="card" style={{ width: "100%", marginTop: 14 }}>
      <div className="fig">EDIT CONTACT DETAILS</div>
      <p className="mut" style={{ fontSize: 13, margin: "6px 0 0" }}>Name, position, department, salary and shift are managed by HR.</p>
      <ActionForm action={updateContact} submit="Save changes" reset={false} onOk={() => { setOpen(false); setSaved(true); }} validate={both(need(["ecn", "Emergency contact name"], ["ecr", "Relationship"]), phoneCheck(["ph", "Contact number"], ["ecp", "Emergency contact number"]))}>
        <PhoneField id="epP" name="ph" label="Contact number" placeholder="0917 123 4567" defaultValue={ph} auto="tel" />
        <div><label htmlFor="epE">Email address <span className="req">*</span></label><input id="epE" name="email" type="email" defaultValue={email} required /></div>
        <div className="full"><label htmlFor="epA">Address <span className="req">*</span></label><input id="epA" name="addr" defaultValue={addr} required /></div>
        <div className="full"><div className="fig" style={{ margin: "4px 0 0" }}>IN CASE OF EMERGENCY / IF FOUND</div></div>
        <div><label htmlFor="epEn">Contact name <span className="req">*</span></label><input id="epEn" name="ecn" defaultValue={ecName} placeholder="e.g. Ana Santos" required /></div>
        <RelationshipField id="epEr" defaultValue={ecr} />
        <PhoneField id="epEp" name="ecp" label="Mobile number" placeholder="0917 000 0000" defaultValue={ecPhone} auto="tel" />
      </ActionForm>
      <button className="sm" style={{ marginTop: 10 }} onClick={() => setOpen(false)}>Cancel</button>
    </div>
  );
}

export function PasswordForm() {
  return (
    <ActionForm action={changePassword} submit="Update password"
      popup={{ title: "Password changed", body: "You have successfully changed your password. Use your new password the next time you sign in." }}>
      <div className="full"><PwField id="pwC" name="cur" label="Current password" auto="current-password" /></div>
      <PwField id="pwN" name="new" label="New password" auto="new-password" />
      <PwField id="pwR" name="rep" label="Confirm new password" auto="new-password" />
      <div className="hintbox">Use at least 8 characters, mixing letters and numbers.</div>
    </ActionForm>
  );
}

export function SignOutOthersButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  return (
    <>
      <button suppressHydrationWarning className="sm dngr" disabled={pending} onClick={() => { if (confirm("Sign out all other sessions and devices?")) start(async () => setMsg((await signOutOthers()).msg)); }}>
        Sign out other sessions
      </button>
      {msg && <span className="mut" style={{ fontSize: 12.5 }}>{msg}</span>}
    </>
  );
}

/* ---------------- first-login setup ---------------- */
export function SetupForm({ today, children }: { today: string; children: ReactNode }) {
  return (
    <ActionForm action={completeSetup} submit="Save and continue" reset={false} className="setupform"
      validate={both(need(["ecn", "Emergency contact name"], ["ecr", "Relationship"]), phoneCheck(["ph", "Contact number"], ["ecp", "Emergency contact number"]))}>
      {children}
      <div className="card">
        <div className="fig">STEP 2 · FILLED IN BY YOU</div><h3 style={{ marginTop: 4 }}>About you</h3>
        <div className="fgrid">
          <div><label htmlFor="suB">Birthday <span className="req">*</span></label><input id="suB" name="bd" type="date" min="1940-01-01" max={today} required /></div>
          <PhoneField id="suP" name="ph" label="Contact number" placeholder="0917 123 4567" auto="tel" />
          <div className="full"><label htmlFor="suA">Home address <span className="req">*</span></label><input id="suA" name="addr" autoComplete="street-address" placeholder="House no., street, barangay, city" required /></div>
          <div><label htmlFor="suEn">Emergency contact name <span className="req">*</span></label><input id="suEn" name="ecn" placeholder="e.g. Ana Santos" required /></div>
          <RelationshipField id="suEr" />
          <PhoneField id="suEp" name="ecp" label="Emergency contact number" placeholder="0917 000 0000" />
        </div>
      </div>
      <div className="card">
        <div className="fig">STEP 3 · SECURITY</div><h3 style={{ marginTop: 4 }}>Choose your own password</h3>
        <div className="fgrid">
          <PwField id="suN" name="new" label="New password" auto="new-password" />
          <PwField id="suR" name="rep" label="Confirm new password" auto="new-password" />
          <div className="hintbox full">At least 8 characters, mixing letters and numbers, and different from the temporary password HR gave you.</div>
        </div>
      </div>
    </ActionForm>
  );
}