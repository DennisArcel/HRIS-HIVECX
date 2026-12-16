"use client";
import { useState, useTransition } from "react";
import { Modal } from "@/components/ui";
import { Icon } from "@/components/Icon";

/**
 * Sign-out button that asks first. `action` is the server action that actually signs out and redirects.
 * Use className="ni" (+ icon) in sidebars, or className="btn" with withIcon={false} for a plain button.
 */
export function SignOutConfirm({
  action,
  className = "ni",
  withIcon = true,
}: {
  action: () => void | Promise<void>;
  className?: string;
  withIcon?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  return (
    <>
      <button type="button" suppressHydrationWarning className={className} onClick={() => setOpen(true)}>
        {withIcon && <Icon name="out" />}
        <span>Sign out</span>
      </button>

      {open && (
        <Modal onClose={() => { if (!pending) setOpen(false); }}>
          <div className="fig">SIGN OUT</div>
          <h3 style={{ margin: "10px 0 8px" }}>Sign out of Hive HRIS?</h3>
          <p className="mut" style={{ fontSize: 13.5, margin: "0 0 4px" }}>
            You&apos;ll need to sign in again to get back in.
          </p>
          <div className="mact">
            <button type="button" disabled={pending} onClick={() => setOpen(false)}>Cancel</button>
            <button
              type="button"
              className="pri"
              disabled={pending}
              onClick={() => start(async () => { await action(); })}
            >
              {pending ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}