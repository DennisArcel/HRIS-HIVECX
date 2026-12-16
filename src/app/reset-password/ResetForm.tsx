"use client";
import { useActionState, useState } from "react";
import { updatePassword } from "./actions";

export default function ResetForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(updatePassword, {});
  const [show, setShow] = useState(false);
  return (
    <form action={action} noValidate>
      <p className="mut full" style={{ margin: 0 }}>Choose a new password for {email}.</p>
      {/* Hidden username field so password managers save the new password to the right account */}
      <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
      <div className="full">
        <label htmlFor="rpP">New password <span className="req">*</span></label>
        <div className="pw">
          <input id="rpP" name="password" type={show ? "text" : "password"} autoComplete="new-password" placeholder="At least 8 characters" required autoFocus />
          <button type="button" onClick={() => setShow((s) => !s)}>{show ? "Hide" : "Show"}</button>
        </div>
      </div>
      <div className="full">
        <label htmlFor="rpC">Confirm new password <span className="req">*</span></label>
        <input id="rpC" name="confirm" type={show ? "text" : "password"} autoComplete="new-password" placeholder="Type it again" required />
      </div>
      {state.error && <div className="err-box" role="alert">{state.error}</div>}
      <div className="full"><button className="pri wide" type="submit" disabled={pending}>{pending ? "Saving…" : "Save new password"}</button></div>
    </form>
  );
}