"use client";
import { useEffect, useRef, type CSSProperties } from "react";

/**
 * Hive loading screen: a bee builds the honeycomb, then hovers until the page is ready.
 * Used by loading.tsx, so it shows while a page is fetching its data and disappears by itself when the page arrives.
 * First time in a browser session: the full build (~2.6 s). Later: a quick one (~1.2 s).
 * It only becomes visible after a short delay, so pages that load instantly don't flash it.
 * Follows the theme tokens (--bg, --ac, --tx, --mut, --line / --bd) and honors "reduce motion".
 *
 *   <HiveLoader />              fills the content area (the sidebar stays visible)
 *   <HiveLoader fullscreen />   covers the whole window
 */
const CFG = { firstSpeed: 1.15, laterSpeed: 2.4 };   // 1 = relaxed, higher = faster
const KEY = "hive.loader.seen";

const OX = 120, OY = 128, RL = 30, STEP = Math.sqrt(3) * RL;
const hex = (r: number) => {
  const p: string[] = [];
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 180) * (60 * k - 30);
    p.push((r * Math.cos(a)).toFixed(2) + "," + (r * Math.sin(a)).toFixed(2));
  }
  return "M" + p.join("L") + "Z";
};
const HEX27 = hex(27), HEX165 = hex(16.5);
const CELLS: { x: number; y: number }[] = [{ x: 0, y: 0 }];
for (let k = 0; k < 6; k++) { const a = (Math.PI / 180) * (60 * k); CELLS.push({ x: STEP * Math.cos(a), y: STEP * Math.sin(a) }); }

const CSS = `
.hvl{display:grid;place-items:center;color:var(--tx,#f2efe6);animation:hvl-in .25s ease .12s both}
.hvl-inline{min-height:62vh;width:100%}
.hvl-full{position:fixed;inset:0;z-index:2147483000;overscroll-behavior:contain;background:var(--bg,#0b0b0a);
background:radial-gradient(60% 40% at 12% 0%,color-mix(in srgb,var(--ac,#f5b301) 13%,transparent),transparent 70%) var(--bg,#0b0b0a)}
@keyframes hvl-in{from{opacity:0}to{opacity:1}}
.hvl-stage{display:flex;flex-direction:column;align-items:center;gap:6px}
.hvl-svg{width:min(270px,66vw);height:auto;overflow:visible;display:block}
.hvl-cap{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center}
.hvl-fig{font:11px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.12em;text-transform:uppercase;color:var(--mut,#8f8b7e)}
.hvl-st{font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--tx,#f2efe6);min-height:20px}
.hvl-glow{opacity:.55;transition:opacity .6s}.hvl.done .hvl-glow{animation:hvl-pulse 2.2s ease-in-out infinite}
@keyframes hvl-pulse{50%{opacity:1}}
.hvl-ghost{fill:none;stroke:var(--line,var(--bd,#2a2a26));stroke-width:1.5;stroke-dasharray:3 4;transition:opacity .3s}
.hvl-cell.on .hvl-ghost{opacity:0}
.hvl-fill{opacity:0;transform:scale(.3);transform-box:fill-box;transform-origin:center;transition:transform .5s cubic-bezier(.2,1.6,.4,1),opacity .18s}
.hvl-cell.on .hvl-fill{opacity:1;transform:scale(1)}
.hvl-wax{fill:url(#hvl-honey);stroke:#b17c00;stroke-width:1.6;stroke-linejoin:round}
.hvl-pool{fill:#ffe9a6;opacity:.32}
.hvl-shine{fill:none;stroke:#fff;stroke-opacity:.55;stroke-width:2.2;stroke-linecap:round}
.hvl-ring{fill:none;stroke:var(--ac,#f5b301);stroke-width:2;opacity:0;transform-box:fill-box;transform-origin:center}
.hvl-cell.on .hvl-ring{animation:hvl-ring .6s ease-out}
@keyframes hvl-ring{0%{opacity:.9;transform:scale(1)}100%{opacity:0;transform:scale(1.4)}}
.hvl.done .hvl-wax{animation:hvl-shimmer 1.8s ease-in-out infinite;animation-delay:calc(var(--i,0)*.14s)}
.hvl.done .hvl-cell{--i:0}
@keyframes hvl-shimmer{50%{filter:brightness(1.16)}}
.hvl-wingA ellipse,.hvl-wingB ellipse{fill:#eaf4ff;fill-opacity:.78;stroke:rgba(110,120,140,.65);stroke-width:.6}
.hvl-wingA,.hvl-wingB{transform-box:fill-box;transform-origin:50% 100%;animation:hvl-flap .09s ease-in-out infinite alternate}
.hvl-wingB{animation-delay:.045s}
@keyframes hvl-flap{from{transform:rotate(-32deg)}to{transform:rotate(-2deg)}}
@media (prefers-reduced-motion:reduce){.hvl-wingA,.hvl-wingB,.hvl-glow,.hvl-wax,.hvl-ring{animation:none!important}
.hvl-fill,.hvl-ghost{transition-duration:.01s!important}}
`;

export function HiveLoader({ fullscreen = false }: { fullscreen?: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const cellEls = Array.from(root.querySelectorAll<SVGGElement>(".hvl-cell"));
    const bee = root.querySelector<SVGGElement>("#hvl-bee");
    const stEl = root.querySelector<HTMLElement>(".hvl-st");
    if (!bee || !stEl) return;
    cellEls.forEach((c) => c.classList.remove("on"));
    root.classList.remove("done");
    stEl.textContent = "Building your workspace";

    let first = true;
    try { first = !sessionStorage.getItem(KEY); sessionStorage.setItem(KEY, "1"); } catch { /* storage blocked: treat as first */ }
    const speed = first ? CFG.firstSpeed : CFG.laterSpeed;
    const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    const finish = () => { cellEls.forEach((c) => c.classList.add("on")); root.classList.add("done"); stEl.textContent = "Ready"; };

    if (reduce) {                                   // finished comb, no flight
      finish();
      bee.setAttribute("transform", `translate(${OX} 44) scale(1.15)`);
      return;
    }

    /* ---- timeline ---- */
    const T_ENTER = 450 / speed, T_FLY = 210 / speed, T_DWELL = 110 / speed;
    const entry = { x: -34, y: 34 };
    const pts = CELLS.map((c) => ({ x: OX + c.x, y: OY + c.y - 16 }));
    type Seg = { f0: number; f1: number; end: number; from: { x: number; y: number }; to: { x: number; y: number }; arc: number };
    const segs: Seg[] = [];
    let tt = 0, prev = entry;
    pts.forEach((p, i) => {
      const fd = i === 0 ? T_ENTER : T_FLY;
      segs.push({ f0: tt, f1: tt + fd, end: tt + fd + T_DWELL, from: prev, to: p, arc: i === 0 ? 16 : 9 });
      tt += fd + T_DWELL; prev = p;
    });
    const tEnd = tt, lastPt = pts[pts.length - 1];
    const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
    const built: boolean[] = [];
    let doneFlag = false, raf = 0, t0 = 0, px = entry.x, py = entry.y, pt = 0, dir = 1, tilt = 0, vxs = 0, vys = 0;

    const frame = (now: number) => {
      if (!t0) { t0 = now; pt = now; }
      const t = now - t0;
      let x: number, y: number, i: number;

      if (t < tEnd) {
        for (i = 0; i < segs.length; i++) if (t < segs[i].end) break;
        const s = segs[i];
        if (t < s.f1) {
          const u = (t - s.f0) / (s.f1 - s.f0), e = ease(u);
          x = s.from.x + (s.to.x - s.from.x) * e;
          y = s.from.y + (s.to.y - s.from.y) * e - Math.sin(Math.PI * u) * s.arc;
        } else {
          x = s.to.x + Math.sin(t * 0.016) * 1.3; y = s.to.y + Math.sin(t * 0.024) * 1.8;
          if (!built[i]) { built[i] = true; cellEls[i].classList.add("on"); }
        }
      } else {
        if (!doneFlag) {
          for (i = 0; i < cellEls.length; i++) if (!built[i]) { built[i] = true; cellEls[i].classList.add("on"); }
          root.classList.add("done"); stEl.textContent = "Ready"; doneFlag = true;
        }
        const t2 = t - tEnd, w = t2 * 0.0042,
          lx = OX + Math.sin(w) * 38, ly = 44 + Math.sin(w * 2) * 7, m = ease(Math.min(t2 / 350, 1));
        x = lastPt.x + (lx - lastPt.x) * m; y = lastPt.y + (ly - lastPt.y) * m;
      }

      /* facing + tilt from the bee's own velocity */
      const dt = Math.max(now - pt, 1); pt = now;
      vxs += ((x - px) / dt - vxs) * 0.3; vys += ((y - py) / dt - vys) * 0.3; px = x; py = y;
      if (Math.abs(vxs) > 0.03) dir = vxs > 0 ? 1 : -1;
      const mag = Math.sqrt(vxs * vxs + vys * vys),
        goal = mag > 0.06 ? Math.max(-22, Math.min(22, Math.atan2(vys, Math.max(Math.abs(vxs), 0.05)) * 57.3 * 0.4)) : 0;
      tilt += (goal - tilt) * 0.25;
      bee.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${(dir * tilt).toFixed(1)}) scale(${dir * 1.15} 1.15)`);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div ref={rootRef} className={"hvl " + (fullscreen ? "hvl-full" : "hvl-inline")} role="status" aria-live="polite" aria-busy="true">
      <style>{CSS}</style>
      <div className="hvl-stage">
        <svg className="hvl-svg" viewBox="0 0 240 230" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="hvl-honey" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffd966" /><stop offset=".55" stopColor="#f5b301" /><stop offset="1" stopColor="#d28d00" />
            </linearGradient>
            <radialGradient id="hvl-glow">
              <stop offset="0" stopColor="#f5b301" stopOpacity=".26" /><stop offset="1" stopColor="#f5b301" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle className="hvl-glow" cx={OX} cy={OY} r="112" fill="url(#hvl-glow)" />
          {CELLS.map((c, i) => (
            <g key={i} className="hvl-cell" style={{ "--i": i } as CSSProperties} transform={`translate(${(OX + c.x).toFixed(2)} ${(OY + c.y).toFixed(2)})`}>
              <path className="hvl-ghost" d={HEX27} />
              <g className="hvl-fill">
                <path className="hvl-wax" d={HEX27} />
                <path className="hvl-pool" d={HEX165} />
                <path className="hvl-shine" d="M-13,-8 L-6.5,-14" />
              </g>
              <path className="hvl-ring" d={HEX27} />
            </g>
          ))}
          <g className="hvl-bee" id="hvl-bee" transform="translate(-34 34) scale(1.15 1.15)">
            <g className="hvl-beeinner">
              <g className="hvl-wingA"><ellipse cx="-3" cy="-11" rx="4.4" ry="7.2" /></g>
              <g className="hvl-wingB"><ellipse cx="3" cy="-11" rx="4" ry="6.6" /></g>
              <path d="M-10.4,-1.5 L-16,0 L-10.4,1.5Z" fill="#1a1710" />
              <clipPath id="hvl-bclip"><ellipse cx="0" cy="0" rx="11" ry="7.6" /></clipPath>
              <ellipse cx="0" cy="0" rx="11" ry="7.6" fill="#f5b301" />
              <g clipPath="url(#hvl-bclip)">
                <rect x="-7.2" y="-9" width="3.2" height="18" fill="#1a1710" />
                <rect x="-1.2" y="-9" width="3.2" height="18" fill="#1a1710" />
                <rect x="4.8" y="-9" width="3" height="18" fill="#1a1710" />
              </g>
              <ellipse cx="-1.5" cy="-4.2" rx="6" ry="1.8" fill="#ffe08a" opacity=".55" />
              <circle cx="11" cy="0.4" r="5.2" fill="#1a1710" />
              <circle cx="12.6" cy="-1.3" r="1.7" fill="#fff" /><circle cx="13.1" cy="-1.2" r=".8" fill="#1a1710" />
              <path d="M13,-4.2 Q15.5,-8.5 19,-9" fill="none" stroke="#1a1710" strokeWidth="1.1" strokeLinecap="round" />
              <circle cx="19.2" cy="-9" r="1.1" fill="#1a1710" />
            </g>
          </g>
        </svg>
        <div className="hvl-cap">
          <span className="hvl-fig">Loading Hive HRIS</span>
          <span className="hvl-st">Building your workspace</span>
        </div>
      </div>
    </div>
  );
}