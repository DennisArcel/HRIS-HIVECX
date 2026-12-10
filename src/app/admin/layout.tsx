import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { signOut } from "@/app/signin/actions";
import { SideNav, TopBar } from "@/components/admin-chrome";
import { Icon } from "@/components/Icon";
import { AdminMessageToaster } from "@/components/AdminMessageToaster";
import { supabaseAdmin } from "@/lib/supabase/admin";

const ini = (n: string) =>
  n.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/signin");

  const { data: me } = await sb
    .from("profiles")
    .select("full_name, position, role")
    .eq("id", user.id)
    .single();
  if (!me) redirect("/signin");
  if (me.role !== "admin") redirect("/employee/home");
  const since = new Date().toISOString(); // employee replies newer than this pop up while the page is open
  // Unread employee replies: the red number on the Messages menu item. It refreshes whenever this layout refreshes
  // (a new reply pops up, a conversation is opened, or the Messages page reloads itself).
  const { count: unread } = await supabaseAdmin().from("hr_replies").select("id", { count: "exact", head: true }).eq("read", false);
  const unreadReplies = unread ?? 0;

  return (
    <div className="shell">
      <aside className="side" aria-label="Sidebar">
        <Link href="/admin/dashboard" className="brand" aria-label="Hive HRIS: go to dashboard" style={{ color: "inherit", textDecoration: "none" }}>
          <i />
          <span>
            Hive HRIS<small>HR admin</small>
          </span>
        </Link>
        <SideNav unreadReplies={unreadReplies} />
        <div className="sidefoot">
          <div className="who">
            <span className="av">{ini(me.full_name)}</span>
            <span>
              <b>{me.full_name}</b>
              <span>{me.position ?? "Administrator"}</span>
            </span>
          </div>
          <form action={signOut}>
            <button suppressHydrationWarning className="ni" type="submit">
              <Icon name="out" />
              <span>Sign out</span>
            </button>
          </form>
        </div>
      </aside>
      <div className="main">
        <TopBar />
        <AdminMessageToaster since={since} />
        <main id="app">{children}</main>
      </div>
    </div>
  );
}