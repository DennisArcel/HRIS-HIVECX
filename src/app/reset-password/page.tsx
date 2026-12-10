import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import ResetForm from "./ResetForm";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();

  return (
    <div className="login login--single">
      <div className="login__form">
        <div className="logo"><i className="hxi" /><span>Hive HRIS<small>Set a new password</small></span></div>
        {user ? (
          <ResetForm email={user.email ?? ""} />
        ) : (
          <div className="stack">
            <div className="err-box" role="alert">
              This reset link has expired or was already used. Request a new one from the sign-in page.
            </div>
            <div className="full"><Link className="pri wide" href="/signin">Back to sign in</Link></div>
          </div>
        )}
      </div>
    </div>
  );
}