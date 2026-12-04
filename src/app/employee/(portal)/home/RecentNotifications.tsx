"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { ago } from "@/lib/employee-calc";
import { markAllRead, markRead } from "@/app/employee/actions";

type N = { id: string | number; title: string; body: string; link: string | null; read: boolean; created_at: string };

/** "Recent notifications" card on Home. A notification clicked here (or "Mark all read") stops looking unread right away. */
export function RecentNotifications({ notis }: { notis: N[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  const isRead = (n: N) => n.read || seen.has(String(n.id));

  return (
    <>
      <div className="cardhd">
        <div><div className="fig">RECENT NOTIFICATIONS</div><h3>Latest activity</h3></div>
        <button
          className="sm"
          disabled={pending}
          onClick={() => {
            setSeen(new Set(notis.map((n) => String(n.id))));
            start(async () => { await markAllRead(); router.refresh(); });
          }}
        >
          Mark all read
        </button>
      </div>
      <div>
        {notis.map((n) => (
          <Link
            key={n.id}
            href={n.link ?? "/employee/home"}
            className={"nitem" + (isRead(n) ? "" : " unread")}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;   // let "open in new tab" work normally
              e.preventDefault();
              setSeen((prev) => new Set(prev).add(String(n.id)));   // the dot clears immediately
              start(async () => {
                await markRead(String(n.id));
                router.push(n.link ?? "/employee/home");
                router.refresh();   // updates the bell counter too
              });
            }}
          >
            <span className="nd" /><Icon name="info" />
            <span style={{ flex: 1 }}><b>{n.title}</b><span>{n.body}</span><time>{ago(n.created_at)}</time></span>
          </Link>
        ))}
        {notis.length === 0 && <p className="mut">All caught up.</p>}
      </div>
    </>
  );
}