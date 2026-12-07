"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { HiveLoader } from "./HiveLoader";

/**
 * Shows the bee loader when you switch to another page (sidebar tabs, links) and hides it once the new page has arrived.
 * Mount it once, inside <body> of the root layout.
 *
 * It starts on the click itself, so it appears even when the wait happens before the server answers.
 * Pages that open faster than SHOW_AFTER never show it; once it is visible it stays long enough for the bee to finish.
 * (Don't add loading.tsx files next to it: they make the page "arrive" immediately, and this would hide too early.)
 */
const SHOW_AFTER = 120;    // ms: a quicker page change never shows the loader (no flash)
const MIN_VISIBLE = 800;   // ms: once it shows, stay at least this long
const FADE = 300;          // ms
const GIVE_UP = 15000;     // ms: safety net, in case the page never arrives

export function NavLoader() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<"idle" | "on" | "leaving">("idle");
  const active = useRef(false);
  const startedAt = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)); };

  // 1) a click on a link to another page starts the loader right away
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;   // new tab / window: not a navigation here
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      let url: URL;
      try { url = new URL(a.href, window.location.href); } catch { return; }
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;   // other site, or same page
      clear();
      active.current = true;
      startedAt.current = performance.now();
      setPhase("on");
      later(() => { active.current = false; setPhase("idle"); }, GIVE_UP);
    };
    document.addEventListener("click", onClick, true);   // capture: runs before Next's own link handler
    return () => { document.removeEventListener("click", onClick, true); clear(); };
  }, []);

  // 2) the new page has arrived (the path changed): wait out the minimum time, then fade away
  useEffect(() => {
    if (!active.current) return;
    active.current = false;
    clear();
    const elapsed = performance.now() - startedAt.current;
    if (elapsed < SHOW_AFTER) { setPhase("idle"); return; }
    const wait = Math.max(0, MIN_VISIBLE - elapsed);
    later(() => setPhase("leaving"), wait);
    later(() => setPhase("idle"), wait + FADE);
  }, [pathname]);

  if (phase === "idle") return null;
  return (
    <div
      aria-hidden={phase === "leaving"}
      style={{ opacity: phase === "on" ? 1 : 0, transition: `opacity ${FADE}ms ease`, pointerEvents: phase === "leaving" ? "none" : "auto" }}
    >
      <HiveLoader fullscreen />
    </div>
  );
}