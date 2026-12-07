"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { checkMessages, type NewMessage } from "@/app/employee/message-actions";
import { markRead } from "@/app/employee/actions";

const POLL_MS = 15000; // how often to look for a new message
const SHOW_MS = 9000;  // how long a pop-up stays on screen

/**
 * Pop-up at the lower right when HR sends the employee a new message.
 * `since` is the server time when the page loaded, so messages that were already there never pop up.
 * The sidebar badge and the bell are refreshed from the server whenever a new message arrives.
 */
export function MessageToaster({ since }: { since: string }) {
  const router = useRouter();
  const [toasts, setToasts] = useState<NewMessage[]>([]);
  const last = useRef(since); // time of the newest message already handled
  const busy = useRef(false);

  const drop = (id: string) => setToasts((t) => t.filter((x) => x.id !== id));

  useEffect(() => {
    let off = false;
    async function poll() {
      if (busy.current || document.visibilityState === "hidden") return;
      busy.current = true;
      try {
        const items = await checkMessages(last.current);
        if (off || items.length === 0) return;
        last.current = items[items.length - 1].created_at;
        setToasts((t) => [...t, ...items].slice(-3));
        for (const m of items) setTimeout(() => drop(m.id), SHOW_MS);
        router.refresh(); // updates the Messages badge in the sidebar and the bell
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

  async function open(m: NewMessage) {
    drop(m.id);
    try { await markRead(m.id); } catch {}
    router.push("/employee/messages");
    router.refresh();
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
            <div className="fig">NEW MESSAGE FROM HR</div>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => drop(m.id)}
              style={{ background: "none", border: 0, color: "inherit", cursor: "pointer", fontSize: 14, lineHeight: 1, padding: 2 }}
            >
              ✕
            </button>
          </div>
          <b style={{ display: "block", margin: "6px 0 2px" }}>{m.title}</b>
          <span
            className="mut"
            style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", fontSize: 13 }}
          >
            {m.body}
          </span>
          <button className="sm" type="button" style={{ marginTop: 10 }} onClick={() => void open(m)}>
            View message
          </button>
        </div>
      ))}
    </div>
  );
}
