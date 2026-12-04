"use client";
import { useEffect } from "react";

/**
 * Mobile menu helper, mounted once in the root layout so it works for the admin and the employee portal.
 * The burger button toggles the "menu-open" class on <body>, which slides the sidebar in (see globals.css).
 * - Renders the dim backdrop (#sc) that globals.css already styles; tapping it closes the menu.
 * - Also closes the menu when you tap anywhere else outside the sidebar, or press Esc.
 * Taps inside the sidebar and on the burger button itself are left alone.
 */
export function MenuCloser() {
  useEffect(() => {
    const body = document.body;
    const close = () => body.classList.remove("menu-open");

    function onClick(e: MouseEvent) {
      if (!body.classList.contains("menu-open")) return;
      const t = e.target as Element | null;
      if (t?.closest(".side, .burger")) return;
      close();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }

    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      close();
    };
  }, []);

  return <div id="sc" aria-hidden="true" onClick={() => document.body.classList.remove("menu-open")} />;
}