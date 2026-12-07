import { getPortal } from "@/lib/employee-data";
import type { Noti } from "@/components/employee-chrome";
import { signPaths } from "@/lib/documents";
import { MessagesList, type Reply } from "./MessagesList";

export const dynamic = "force-dynamic";

export default async function MessagesPage() {
  const p = await getPortal();
  const [all, rep, prof] = await Promise.all([
    // Only chat messages written by HR: kind "hr" with NO link (same rule the new-message pop-up uses). Clock-in / clock-out
    // notices and request decisions also have kind "hr" but carry a link, so they stay in the bell and out of this chat.
    // Filtering in the query also keeps them from pushing real messages past the 100 limit.
    p.sb.from("notifications").select("id, kind, title, body, link, read, created_at").eq("employee_id", p.user.id)
      .eq("kind", "hr").is("link", null).order("created_at", { ascending: false }).limit(100),
    p.sb.from("hr_replies").select("id, body, read, created_at").eq("employee_id", p.user.id)
      .order("created_at", { ascending: false }).limit(200),
    p.sb.from("profiles").select("avatar_path").eq("id", p.user.id).single(),
  ]);
  const path = prof.data?.avatar_path as string | null | undefined;
  const photo = path ? ((await signPaths(p.sb, [path])) as Record<string, string | undefined>)[path] ?? null : null;
  const msgs = (all.data ?? []) as unknown as Noti[]; // direct messages sent by HR
  const replies: Reply[] = (rep.data ?? []).map((r) => ({
    id: String(r.id), body: r.body as string, read: !!r.read, created_at: r.created_at as string,
  }));

  return (
    <>
      <div className="eyebrow">My workspace / Messages</div>
      <h1>
        Messages
      </h1>
      <p className="lead">Chat with HR here. Their messages also show in the bell at the top.</p>
      <MessagesList
        msgs={msgs}
        replies={replies}
        me={{ name: p.me.full_name, avatar: photo }}
      />
    </>
  );
}