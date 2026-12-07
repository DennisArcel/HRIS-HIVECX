"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { checkReplies, type NewReply } from "@/app/admin/message-actions";

const POLL_MS = 15000; // how often to look for a new reply
const SHOW_MS = 9000;  // how long a pop-up stays on screen

/**
 * Pop-up at the lower right when an employee replies to an HR message.
 * `since` is the server time when the page loaded, so replies that were already there never pop up.
 * On the Messages page itself no pop-up is shown (that page already refreshes every few seconds).
 */
export function AdminMessageToaster({ since }: { since: string }) {
  const router = useRouter();
  const path = usePathname();
  const onMessages = path.startsWith("/admin/messages");
  const onMessagesRef = useRef(onMessages);
  onMessagesRef.current = onMessages;

  const [toasts, setToasts] = useState<NewReply[]>([]);
  const last = useRef(since); // time of the newest reply already handled
  const busy = useRef(false);

  const drop = (id: string) => setToasts((t) => t.filter((x) => x.id !== id));

  useEffect(() => {
    let off = false;
    async function poll() {
      if (busy.current || document.visibilityState === "hidden") return;
      busy.current = true;
      try {
        const items = await checkReplies(last.current);
        if (off || items.length === 0) return;
        last.current = items[items.length - 1].created_at;
        if (onMessagesRef.current) return; // already looking at the conversations
        setToasts((t) => [...t, ...items].slice(-3));
        for (const m of items) setTimeout(() => drop(m.id), SHOW_MS);
        router.refresh();
      } catch {
        /* offline or signed out: try again on the next round */
      } finally {
        busy.current = false;
      }
    }
    const timer = setInterval(() => void poll(), POLL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void poll(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      off = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);

  function open(m: NewReply) {
    drop(m.id);
    router.push(`/admin/messages?to=${encodeURIComponent(m.employee_id)}`); // opens that conversation
  }

  return (
    <div
      aria-live="polite"
      style={{
        position: "fixed", right: 16, bottom: 16, zIndex: 120, display: "grid", gap: 10,
        width: "min(340px, calc(100vw - 32px))", pointerEvents: toasts.length ? "auto" : "none",
      }}
    >
      {toasts.map((m) => (
        <div
          key={m.id}
          role="status"
          style={{
            background: "var(--card, #141414)", border: "1px solid var(--ac, #f5b301)", borderRadius: 14,
            padding: "14px 16px", boxShadow: "0 10px 30px rgba(0,0,0,.45)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div className="fig">NEW REPLY</div>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => drop(m.id)}
              style={{ background: "none", border: 0, color: "inherit", cursor: "pointer", fontSize: 14, lineHeight: 1, padding: 2 }}
            >
              ✕
            </button>
          </div>
          <b style={{ display: "block", margin: "6px 0 2px" }}>{m.name}</b>
          <span
            className="mut"
            style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", fontSize: 13 }}
          >
            {m.body}
          </span>
          <button className="sm" type="button" style={{ marginTop: 10 }} onClick={() => open(m)}>
            View conversation
          </button>
        </div>
      ))}
    </div>
  );
}
