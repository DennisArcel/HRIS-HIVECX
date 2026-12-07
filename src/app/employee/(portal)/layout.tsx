import { redirect } from "next/navigation";
import Link from "next/link";
import { getPortal, loadNotifications } from "@/lib/employee-data";
import { SideNav, TopBar } from "@/components/employee-chrome";
import { requirementsFor } from "@/lib/doc-types";
import { MessageToaster } from "@/components/MessageToaster";

/** Portal shell. Until first-login setup is finished, every portal page sends the employee to /employee/setup. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const p = await getPortal();
  if (!p.me.profile_complete) redirect("/employee/setup");
  const [notis, docs, unreadMsgs] = await Promise.all([
    loadNotifications(p),
    p.sb.from("employee_documents").select("doc_type").eq("employee_id", p.user.id),
    // unread direct messages from HR (kind "hr", no link), shown as a red number on the Messages menu item
    p.sb.from("notifications").select("id", { count: "exact", head: true })
      .eq("employee_id", p.user.id).eq("kind", "hr").is("link", null).eq("read", false),
  ]);
  const unreadMessages = unreadMsgs.count ?? 0;
  const since = new Date().toISOString(); // messages newer than this pop up while the page is open
  // Required documents this employee has not uploaded yet (shown as a red number on the Documents menu item).
  const have = new Set((docs.data ?? []).map((d) => d.doc_type as string));
  const missingDocs = requirementsFor(p.me.is_ic ? "contractor" : "employee").required.filter((k) => !have.has(k)).length;
  return (
    <div className="shell">
      <aside className="side" aria-label="Sidebar">
        <Link
          href="/employee/home"
          className="brand"
          aria-label="Hive HRIS: go to home"
          style={{ color: "inherit", textDecoration: "none" }}
        >
          <i></i><span>Hive HRIS<small>Employee portal</small></span>
        </Link>
        <SideNav name={p.me.full_name} role={p.me.position ?? "Employee"} missingDocs={missingDocs} unreadMessages={unreadMessages} />
      </aside>
      <div className="main">
        <TopBar notis={notis} />
        <MessageToaster since={since} />
        <main id="app">{children}</main>
      </div>
    </div>
  );
}