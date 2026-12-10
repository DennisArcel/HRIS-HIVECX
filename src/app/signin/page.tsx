"use client";
import { useActionState, useState } from "react";
import { requestPasswordReset, signIn } from "./actions";

const Check = () => (
  <svg className="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />
  </svg>
);

// Same honeycomb art as hexArt() in the old core.js
function HexArt() {
  const r = 26, w = Math.sqrt(3) * r, on = [2, 5, 6, 9, 12, 14];
  let i = 0, cx = 0, cy = 0;
  const cells: React.ReactNode[] = [];
  for (let a = 0; a < 4; a++)
    for (let b = 0; b < 5; b++) {
      const x = b * w + (a % 2 ? w / 2 : 0) + w / 2 + 8, y = a * r * 1.5 + r + 8;
      const pts = [0, 1, 2, 3, 4, 5].map((k) => {
        const t = (Math.PI / 180) * (60 * k - 30);
        return (x + r * 0.92 * Math.cos(t)).toFixed(1) + "," + (y + r * 0.92 * Math.sin(t)).toFixed(1);
      }).join(" ");
      if (i === 7) { cx = x; cy = y; }
      cells.push(<polygon key={i} points={pts} className={"hx" + (i === 7 ? " core" : on.includes(i) ? " on" : "")} />);
      i++;
    }
  return (
    <svg className="hex" viewBox={`0 0 ${(5.5 * w + 16).toFixed(0)} ${(3 * r * 1.5 + 2 * r + 16).toFixed(0)}`} aria-hidden="true">
      {cells}
      <text x={cx} y={cy + 5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#0b0b0a">HR</text>
    </svg>
  );
}

function SignInForm({ onForgot }: { onForgot: () => void }) {
  const [state, action, pending] = useActionState(signIn, {});
  const [show, setShow] = useState(false);
  return (
    <form action={action} noValidate>
      <div className="full">
        <label htmlFor="lgU">Email or username <span className="req">*</span></label>
        <input id="lgU" name="identifier" autoComplete="username" placeholder="username or email" required />
      </div>
      <div className="full">
        <div className="label-row">
          <label htmlFor="lgP">Password <span className="req">*</span></label>
          <button type="button" className="lnk" onClick={onForgot}>Forgot password?</button>
        </div>
        <div className="pw">
          <input id="lgP" name="password" type={show ? "text" : "password"} autoComplete="current-password" placeholder="Your password" required />
          <button type="button" onClick={() => setShow((s) => !s)}>{show ? "Hide" : "Show"}</button>
        </div>
      </div>
      {state.error && <div className="err-box" role="alert">{state.error}</div>}
      <div className="full"><button className="pri wide" type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button></div>
      <div className="hintbox">First time here? Sign in with the username and temporary password HR gave you — you’ll finish your profile and choose your own password next.</div>
    </form>
  );
}

function ForgotForm({ onBack }: { onBack: () => void }) {
  const [state, action, pending] = useActionState(requestPasswordReset, {});

  if (state.sent)
    return (
      <div className="stack">
        <div className="hintbox" role="status">
          If an account uses that email, we’ve sent a reset link to it. Check your inbox and spam folder — the link expires in 1 hour.
        </div>
        <div className="full"><button className="pri wide" type="button" onClick={onBack}>Back to sign in</button></div>
      </div>
    );

  return (
    <form action={action} noValidate>
      <p className="mut full" style={{ margin: 0 }}>
        Enter the email on your Hive HRIS account and we’ll send you a link to set a new password.
      </p>
      <div className="full">
        <label htmlFor="fpE">Email <span className="req">*</span></label>
        <input id="fpE" name="email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" required autoFocus />
      </div>
      {state.error && <div className="err-box" role="alert">{state.error}</div>}
      <div className="full"><button className="pri wide" type="submit" disabled={pending}>{pending ? "Sending…" : "Send reset link"}</button></div>
      <div className="full center"><button type="button" className="lnk" onClick={onBack}>Back to sign in</button></div>
      <div className="hintbox">Don’t know which email is on your account, or can’t access it? Ask HR to reset your password.</div>
    </form>
  );
}

export default function SignIn() {
  const [mode, setMode] = useState<"signin" | "forgot">("signin");
  return (
    <div className="login">
      <div className="login__art">
        <div className="fig">HIVE HRIS · HUMAN RESOURCE INFORMATION SYSTEM</div>
        <h1>People work,<br /><em>moving forward.</em></h1>
        <p className="mut" style={{ maxWidth: "46ch", margin: 0 }}>
          Attendance, leave, payslips and people — one connected HR platform for the whole team.
        </p>
        <ul>
          <li><Check /> Live attendance with clock in / clock out</li>
          <li><Check /> Automatic leave balances &amp; monthly attendance bonus</li>
          <li><Check /> Payslips, announcements and notifications</li>
        </ul>
        <HexArt />
      </div>
      <div className="login__form">
        <div className="logo">
          <i className="hxi" />
          <span>Hive HRIS<small>{mode === "signin" ? "Sign in to continue" : "Reset your password"}</small></span>
        </div>
        {mode === "signin"
          ? <SignInForm onForgot={() => setMode("forgot")} />
          : <ForgotForm onBack={() => setMode("signin")} />}
      </div>
    </div>
  );
}