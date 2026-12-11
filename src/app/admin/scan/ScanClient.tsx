"use client";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import type QrScannerType from "qr-scanner";
import { Icon } from "@/components/Icon";
import { initials } from "@/lib/fmt";
import { simulateToken, getHistory, setEarlyOut, type HistoryDay, type HistoryRow } from "./actions";

type Emp = { id: string; name: string; no: string | null };
type Log = { ok: boolean; late?: boolean; msg: string; t: string; d: string };
type Info = { name: string; code: string | null; position: string | null; photo: string | null };
type Pop = Log & { kind?: "in" | "out"; emp: Info; attId?: string; short?: boolean; worked?: string };
type Cam = { id: string; label: string };

// Never leave a button on "Saving…" forever: give up after 15 s and show an error
const withTimeout = <T,>(p: Promise<T>, ms = 15000) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
const hm = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
const fmtD = (d: Date) => d.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });
const ds = () => fmtD(new Date());
const fromIso = (iso: string) => fmtD(new Date(iso + "T00:00:00+08:00"));
const shiftYm = (ym: string, d: number) => {
  const [y, m] = ym.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + d, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
};
const monthTitle = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
};
const dayLabel = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/* ---------------- fast scanning engine ----------------
   1) the browser's own BarcodeDetector when it can read QR codes (fastest),
   2) otherwise the "barcode-detector" package (ZXing compiled to WebAssembly),
   3) and if either fails, the page falls back to qr-scanner (the old engine). */
type Detector = { detect: (src: HTMLCanvasElement) => Promise<{ rawValue: string }[]> };
type Engine = { stop: () => void; setCamera: (id: string) => Promise<void> };
type EngineName = "native" | "wasm" | "qr-scanner";

async function makeDetector(): Promise<{ det: Detector; kind: "native" | "wasm" }> {
  const warm = document.createElement("canvas"); warm.width = warm.height = 16;   // a first dummy read loads/warms the engine
  const Native = (globalThis as unknown as { BarcodeDetector?: any }).BarcodeDetector;        // eslint-disable-line @typescript-eslint/no-explicit-any
  if (Native) {
    try {
      if ((await Native.getSupportedFormats()).includes("qr_code")) {
        const det = new Native({ formats: ["qr_code"] }) as Detector;
        await det.detect(warm);
        return { det, kind: "native" };
      }
    } catch { /* not usable here: use the WebAssembly one */ }
  }
  const { BarcodeDetector } = await import("barcode-detector/ponyfill");
  const det = new BarcodeDetector({ formats: ["qr_code"] }) as unknown as Detector;
  await det.detect(warm);
  return { det, kind: "wasm" };
}

/** Opens the camera and reads frames in a loop. Camera errors are thrown to the caller. */
async function runDetector(
  video: HTMLVideoElement, det: Detector,
  onCode: (text: string) => void, onFail: () => void, onCams: (c: Cam[]) => void,
): Promise<Engine> {
  const SIZE = 640;                                        // each frame is cropped to the middle 90% and shrunk to 640 px before reading
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let stream: MediaStream | null = null;
  let stopped = false;

  const open = async (id?: string) => {
    stream?.getTracks().forEach((t) => t.stop());
    const base = { width: { ideal: 1280 }, height: { ideal: 720 } };
    const next = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: id ? { ...base, deviceId: { exact: id } } : { ...base, facingMode: { ideal: "environment" } },   // laptops fall back to the webcam
    });
    if (stopped) { next.getTracks().forEach((t) => t.stop()); return; }
    stream = next;
    video.srcObject = next; video.muted = true;
    await video.play();
    try { await next.getVideoTracks()[0]?.applyConstraints({ advanced: [{ focusMode: "continuous" }] } as unknown as MediaTrackConstraints); } catch {}
  };
  await open();
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    onCams(devs.filter((d) => d.kind === "videoinput").map((d) => ({ id: d.deviceId, label: d.label })));
  } catch {}

  let busy = false, last = 0, fails = 0;
  const loop = async () => {
    if (stopped) return;
    const now = performance.now();
    if (!busy && ctx && video.readyState >= 2 && video.videoWidth && now - last >= 40) {   // at most ~25 reads per second
      busy = true; last = now;
      try {
        const side = Math.round(Math.min(video.videoWidth, video.videoHeight) * 0.9);
        ctx.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
        const r = await det.detect(canvas);
        fails = 0;
        if (r[0]?.rawValue) onCode(r[0].rawValue);
      } catch {
        if (++fails >= 5) { stopped = true; busy = false; onFail(); return; }   // keeps failing: let the page switch engines
      } finally { busy = false; }
    }
    if (!stopped) requestAnimationFrame(() => { void loop(); });
  };
  void loop();

  return {
    stop() { stopped = true; stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; },
    setCamera: open,
  };
}

// Short beep + vibration, so the guard knows a scan registered without looking at the screen.
let audio: AudioContext | null = null;
function primeAudio() {
  try { audio ??= new AudioContext(); if (audio.state === "suspended") void audio.resume(); } catch {}
}
function feedback(ok: boolean) {
  try { navigator.vibrate?.(ok ? 60 : [80, 60, 80]); } catch {}
  try {
    primeAudio();
    if (!audio) return;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = "sine"; o.frequency.value = ok ? 1000 : 300; g.gain.value = 0.08;
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + (ok ? 0.1 : 0.25));
  } catch {}
}

export function ScanClient({ employees, initialLog = [] }: { employees: Emp[]; initialLog?: Log[] }) {
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<Log[]>(initialLog);   // today's scans come from the database, so they survive leaving the tab
  const [banner, setBanner] = useState<Log | null>(null);
  const [notice, setNotice] = useState<Log | null>(null);   // popup for scans that were not accepted (not added to Recent scans)
  const [camErr, setCamErr] = useState("");
  const [checking, setChecking] = useState(false);   // shown the instant a code is read, while the server confirms it
  const [cams, setCams] = useState<Cam[]>([]);
  const [camId, setCamId] = useState("");
  const [sim, setSim] = useState(employees[0]?.id ?? "");
  const [pending, start] = useTransition();
  const videoRef = useRef<HTMLVideoElement>(null);
  const scanner = useRef<QrScannerType | null>(null);
  const lastText = useRef("");                            // last code the camera saw
  const lastSeen = useRef(0);                             // when the camera last saw it
  const lastHit = useRef<Record<string, number>>({});    // min. 60 s between a clock-in and a clock-out
  const busy = useRef(false);
  const starting = useRef(false);                        // true while the camera is opening, so it can never start twice
  const alive = useRef(true);                            // false once the page is left
  const engine = useRef<Engine | null>(null);            // the fast engine, when it is the one running
  const legacy = useRef(false);                          // true after the fast engine failed: use qr-scanner from now on
  const [, setEngineName] = useState<EngineName | "">("");   // which engine is running (not shown in the UI)
  const [badImg, setBadImg] = useState("");   // photo URL that failed to load, so initials are shown instead
  const [pop, setPop] = useState<Pop | null>(null);   // employee details popup
  // History window (one month at a time, loaded only when opened)
  const todayIso = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const curYm = todayIso.slice(0, 7);
  const [histOpen, setHistOpen] = useState(false);
  const [histMonth, setHistMonth] = useState(curYm);
  const [hist, setHist] = useState<HistoryDay[]>([]);
  const [histLoading, setHistLoading] = useState(false);
  const [histErr, setHistErr] = useState("");
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  // Early-out form (clock-out before completing 8 hours)
  const [eoId, setEoId] = useState<string | null>(null);
  const [eoReason, setEoReason] = useState("");
  const [eoSaving, setEoSaving] = useState(false);
  const [eoErr, setEoErr] = useState("");
  // Test date/time for "Simulate a scan" only. Camera scans always use the real date and time.
  // Time in is required; Time out is optional (when filled, a second scan is sent right after the first).
  const [simDate, setSimDate] = useState(todayIso);
  const [simIn, setSimIn] = useState("");
  const [simOut, setSimOut] = useState("");
  const testing = (simDate && simDate !== todayIso) || !!simIn || !!simOut;

  function openEo(r: HistoryRow) { setEoId(r.id); setEoReason(r.reason ?? ""); setEoErr(""); }
  // Early-out prompt inside the clock-out popup
  const [popEo, setPopEo] = useState<"" | "saved">("");
  const needsReason = !!pop && pop.ok && pop.kind === "out" && !!pop.short && !!pop.attId && popEo !== "saved";
  async function savePopEo() {
    if (!pop?.attId) return;
    if (!eoReason.trim()) { setEoErr("Please enter the reason."); return; }
    setEoSaving(true); setEoErr("");
    try {
      const res = await withTimeout(setEarlyOut(pop.attId, true, eoReason));
      if (!res.ok) { setEoErr(res.msg); return; }
      setPopEo("saved");
    } catch { setEoErr("Couldn't save. Please try again."); }
    finally { setEoSaving(false); }
  }
  async function saveEo(r: HistoryRow, on: boolean) {
    if (on && !eoReason.trim()) { setEoErr("Please enter the reason."); return; }
    setEoSaving(true); setEoErr("");
    try {
      const res = await withTimeout(setEarlyOut(r.id, on, eoReason));
      if (!res.ok) { setEoErr(res.msg); return; }
      setHist((days) => days.map((d) => ({ ...d, rows: d.rows.map((x) => (x.id === r.id ? { ...x, earlyOut: res.earlyOut, reason: res.reason } : x)) })));
      setEoId(null);
    } catch { setEoErr("Couldn't save. Please try again."); }
    finally { setEoSaving(false); }
  }

  /** Returns true when the server accepted the scan, so callers can chain a second scan. */
  async function handle(text: string, force: boolean, test?: { date?: string; time?: string }): Promise<boolean> {
    if (busy.current) return false;
    const id = text.split("|")[1] ?? text;               // only used for client-side de-duplication; the server verifies the signature
    let res: Log;
    let popNext: Pop | null = null;
    const wait = 60 - Math.floor((Date.now() - (lastHit.current[id] ?? 0)) / 1000);
    if (!force && wait > 0) {
      res = { ok: false, msg: `Already scanned a moment ago — wait ${wait}s before the next scan`, t: hm(), d: ds() };
    } else {
      busy.current = true; setChecking(true);
      try {
        const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 10000);   // never stay "busy" forever
        const r = await fetch("/api/scan", { signal: ctl.signal, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, testDate: test?.date || undefined, testTime: test?.time || undefined }) });
        clearTimeout(to);
        const j = (await r.json().catch(() => null)) as { ok: boolean; msg: string; late?: boolean; kind?: "in" | "out"; emp?: Info; date?: string; time?: string; attId?: string; short?: boolean; worked?: string } | null;
        res = { ok: !!j?.ok, late: j?.late, msg: j?.msg ?? (r.status === 401 ? "Unauthorized — please sign in again" : "Scan failed"), t: j?.time ?? hm(), d: j?.date ? fromIso(j.date) : ds() };
        if (j?.ok) lastHit.current[id] = Date.now();
        if (j?.emp) popNext = { ...res, kind: j.kind, emp: j.emp, attId: j.attId, short: j.short, worked: j.worked };
      } catch { res = { ok: false, msg: "Could not reach the server", t: hm(), d: ds() }; }
      finally { busy.current = false; setChecking(false); }
    }
    feedback(res.ok);
    if (res.ok) {
      setNotice(null);
      setBanner(res);
      if (popNext) setPop(popNext);
      setLog((l) => [res, ...l].slice(0, 50));   // only accepted scans go in Recent scans
    } else {
      setBanner(null);
      if (popNext) { setNotice(null); setPop(popNext); }   // the employee popup already shows the problem in red
      else { setPop(null); setNotice(res); }
    }
    return res.ok;
  }
  const handleRef = useRef(handle); handleRef.current = handle;

  // Badge QR codes never change, so "same code" can't mean "already scanned".
  // Instead: while the same badge stays in front of the camera it counts once;
  // take it away (1.5 s) and show it again, and it counts as a new scan.
  function onDecode(text: string) {
    const now = Date.now();
    const same = text === lastText.current;
    const holding = same && now - lastSeen.current < 1500;
    if (same) lastSeen.current = now;
    // If the server is still busy, don't remember this code: it is picked up again on the next frame
    // instead of being skipped until the badge is taken away and shown again.
    if (holding || busy.current) return;
    lastText.current = text; lastSeen.current = now;
    void handleRef.current(text, false);
  }

  async function startCam() {
    const video = videoRef.current;
    if (scanner.current || engine.current || starting.current || !video) return;
    starting.current = true;
    primeAudio();
    setCamErr("");
    try {
      if (!legacy.current) {
        let made: Awaited<ReturnType<typeof makeDetector>> | null = null;
        try { made = await makeDetector(); } catch { made = null; }   // library or WebAssembly not available: use qr-scanner below
        if (made) {
          if (!alive.current) return;
          const eng = await runDetector(
            video, made.det, onDecode,
            () => { engine.current?.stop(); engine.current = null; setRunning(false); legacy.current = true; void startCam(); },
            setCams,
          );
          if (!alive.current) { eng.stop(); return; }
          engine.current = eng; setEngineName(made.kind); setRunning(true);
          return;
        }
      }
      // qr-scanner decodes in a background worker and copes much better with webcams, screens and tilted codes
      const { default: QrScanner } = await import("qr-scanner");
      if (!(await QrScanner.hasCamera())) {
        setCamErr("No camera found on this device. Use “Simulate a scan” to test.");
        return;
      }
      const sc = new QrScanner(video, (r) => onDecode(r.data), {
        preferredCamera: "environment",   // falls back to the laptop webcam automatically
        maxScansPerSecond: 25,
        returnDetailedScanResult: true,
        highlightScanRegion: false,       // off: the library draws these boxes mirrored, which would not line up
        highlightCodeOutline: false,
        // look at most of the picture, but shrink it to 640 px before decoding: badge codes are short (big squares),
        // so this reads about twice as fast per frame as 900 px with no loss at normal distance
        calculateScanRegion: (v) => {
          const side = Math.round(Math.min(v.videoWidth, v.videoHeight) * 0.9);
          const out = Math.min(side, 640);
          return {
            x: Math.round((v.videoWidth - side) / 2),
            y: Math.round((v.videoHeight - side) / 2),
            width: side,
            height: side,
            downScaledWidth: out,
            downScaledHeight: out,
          };
        },
      });
      if (!alive.current) { try { sc.destroy(); } catch {} return; }
      scanner.current = sc;
      setEngineName("qr-scanner");
      setRunning(true);
      await sc.start();
      // keep autofocus running so a badge that moves doesn't blur (phones/tablets; ignored where unsupported)
      try {
        const track = (video.srcObject as MediaStream | null)?.getVideoTracks()[0];
        await track?.applyConstraints({ advanced: [{ focusMode: "continuous" }] } as unknown as MediaTrackConstraints);
      } catch {}
      const list = await QrScanner.listCameras(true);
      setCams(list.map((c) => ({ id: c.id, label: c.label })));
    } catch (e) {
      try { scanner.current?.destroy(); } catch {}
      scanner.current = null; setRunning(false);
      const m = String(e instanceof Error ? e.message : e);
      setCamErr(/denied|permission|NotAllowed/i.test(m)
        ? "Camera access was blocked. Click the camera icon in the address bar, allow it, then press Start camera again."
        : "Couldn't open the camera (" + m + "). Close other apps that use it, or use “Simulate a scan” to test.");
    } finally { starting.current = false; }
  }
  async function stopCam() {
    const sc = scanner.current; scanner.current = null; setRunning(false); setCams([]); setEngineName("");
    const eng = engine.current; engine.current = null; if (eng) { try { eng.stop(); } catch {} }
    if (sc) { try { sc.stop(); sc.destroy(); } catch {} }
  }
  async function switchCam(id: string) {
    setCamId(id);
    try { if (engine.current) await engine.current.setCamera(id); else await scanner.current?.setCamera(id); } catch { setCamErr("Couldn't switch to that camera."); }
  }
  useEffect(() => { alive.current = true; return () => { alive.current = false; void stopCam(); }; }, []);  // release the camera when leaving the page

  // Load the scanner library ahead of time, and start the camera by itself when permission was already given,
  // so the guard doesn't have to press Start every time.
  useEffect(() => {
    void import("qr-scanner");
    let off = false;
    (async () => {
      try {
        const p = await navigator.permissions?.query({ name: "camera" as PermissionName });
        if (!off && p?.state === "granted") void startCam();
      } catch {}
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close the "not accepted" popup after 5 s, or with the Esc key
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setNotice(null); };
    window.addEventListener("keydown", onKey);
    return () => { clearTimeout(t); window.removeEventListener("keydown", onKey); };
  }, [notice]);

  // Close the employee popup after 4 s, or with the Esc key
  useEffect(() => {
    if (!pop) return;
    const t = needsReason ? undefined : setTimeout(() => setPop(null), popEo === "saved" ? 2500 : 4000);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPop(null); };
    window.addEventListener("keydown", onKey);
    return () => { if (t) clearTimeout(t); window.removeEventListener("keydown", onKey); };
  }, [pop, needsReason, popEo]);
  // A new popup starts with an empty early-out form
  useEffect(() => { setEoReason(""); setEoErr(""); setPopEo(""); }, [pop]);

  // Load the history for the chosen month whenever the window opens or the month changes
  useEffect(() => {
    if (!histOpen) return;
    let stale = false;
    setHistLoading(true); setHistErr("");
    getHistory(histMonth)
      .then((r) => {
        if (stale) return;
        if (r.ok) { setHist(r.days); setOpenDays(r.days[0] ? { [r.days[0].date]: true } : {}); }
        else { setHist([]); setHistErr(r.msg); }
      })
      .catch(() => { if (!stale) { setHist([]); setHistErr("Couldn't load the history."); } })
      .finally(() => { if (!stale) setHistLoading(false); });
    return () => { stale = true; };
  }, [histOpen, histMonth]);
  useEffect(() => {
    if (!histOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !pop && !notice) setHistOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [histOpen, pop, notice]);

  return (
    <>
      {histOpen && (
        <div
          role="dialog" aria-modal="true" aria-label="Attendance history"
          onClick={() => setHistOpen(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.7)", display: "grid", placeItems: "center", zIndex: 90, padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(760px, 100%)", maxHeight: "86vh", display: "flex", flexDirection: "column", background: "var(--card, #141414)", border: "1px solid var(--bd, #2a2a2a)", borderRadius: 20 }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "18px 22px", borderBottom: "1px solid var(--bd, #2a2a2a)" }}>
              <div><div className="fig">HISTORY</div><h3 style={{ margin: 0 }}>Clock in / out by day</h3></div>
              <button type="button" onClick={() => setHistOpen(false)} aria-label="Close">✕</button>
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 16, padding: "12px 22px" }}>
              <button type="button" onClick={() => setHistMonth(shiftYm(histMonth, -1))} aria-label="Previous month">‹</button>
              <b style={{ minWidth: 160, textAlign: "center" }}>{monthTitle(histMonth)}</b>
              <button type="button" disabled={histMonth >= curYm} onClick={() => setHistMonth(shiftYm(histMonth, 1))} aria-label="Next month">›</button>
            </div>
            <div style={{ overflowY: "auto", padding: "0 22px 20px" }}>
              {histLoading && <p className="mut">Loading…</p>}
              {histErr && <p style={{ color: "var(--bad)" }}>{histErr}</p>}
              {!histLoading && !histErr && hist.length === 0 && <p className="mut">No clock-ins recorded this month.</p>}
              {!histLoading && hist.map((day) => {
                const open = !!openDays[day.date];
                return (
                  <div key={day.date} style={{ borderBottom: "1px solid var(--bd, #2a2a2a)" }}>
                    <button
                      type="button" aria-expanded={open}
                      onClick={() => setOpenDays((o) => ({ ...o, [day.date]: !o[day.date] }))}
                      style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 0", background: "none", border: "none", color: "inherit", cursor: "pointer", textAlign: "left" }}
                    >
                      <b>{dayLabel(day.date)}</b>
                      <span className="mut" style={{ fontSize: 13 }}>
                        {day.inCount} in · {day.outCount} out{day.late ? ` · ${day.late} late` : ""} {open ? "▴" : "▾"}
                      </span>
                    </button>
                    {open && (
                      <div className="wrap" style={{ paddingBottom: 12 }}>
                        <table>
                          <thead><tr>{["Employee", "In", "Out", "Worked", "Early out"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                          <tbody>
                            {day.rows.map((r, i) => (
                              <Fragment key={r.id ?? i}>
                                <tr>
                                  <td>{r.name}{r.code ? <span className="mut"> · {r.code}</span> : null}</td>
                                  <td>{r.tin ?? <span className="mut">—</span>}{r.late && <span className="tag wait" style={{ marginLeft: 6 }}>Late</span>}</td>
                                  <td>{r.tout ?? <span className="mut">—</span>}</td>
                                  <td>{r.worked ?? (r.tin ? <span className="tag wait">{day.date === todayIso ? "On shift" : "No clock-out"}</span> : <span className="mut">—</span>)}</td>
                                  <td>
                                    {r.earlyOut ? (
                                      <>
                                        <span className="tag wait">Early out</span>
                                        {r.reason && <div className="mut" style={{ fontSize: 12, marginTop: 4, maxWidth: 220 }}>{r.reason}</div>}
                                        <button type="button" style={{ marginTop: 6 }} onClick={() => openEo(r)}>Edit</button>
                                      </>
                                    ) : r.short ? (
                                      <button type="button" onClick={() => openEo(r)}>Mark early out</button>
                                    ) : (
                                      <span className="mut">—</span>
                                    )}
                                  </td>
                                </tr>
                                {eoId === r.id && (
                                  <tr>
                                    <td colSpan={5}>
                                      <div style={{ display: "grid", gap: 8, padding: "6px 0" }}>
                                        <label htmlFor={"eo-" + r.id}>
                                          Reason for early out · worked {r.worked ?? "—"} of 8h
                                        </label>
                                        <textarea
                                          id={"eo-" + r.id}
                                          rows={2}
                                          maxLength={300}
                                          value={eoReason}
                                          onChange={(e) => setEoReason(e.target.value)}
                                          placeholder="e.g. Sick, family emergency, approved by supervisor…"
                                        />
                                        {eoErr && <span style={{ color: "var(--bad)", fontSize: 13 }}>{eoErr}</span>}
                                        <div className="row" style={{ gap: 8 }}>
                                          <button type="button" className="pri" disabled={eoSaving} onClick={() => void saveEo(r, true)}>
                                            {eoSaving ? "Saving…" : "Save early out"}
                                          </button>
                                          {r.earlyOut && (
                                            <button type="button" disabled={eoSaving} onClick={() => void saveEo(r, false)}>Remove</button>
                                          )}
                                          <button type="button" disabled={eoSaving} onClick={() => setEoId(null)}>Cancel</button>
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {notice && (
        <div
          role="alertdialog" aria-modal="true" aria-label="Scan not accepted"
          onClick={() => setNotice(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.7)", display: "grid", placeItems: "center", zIndex: 110, padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(420px, 100%)", background: "var(--card, #141414)", border: "1px solid var(--bad, #e5484d)", borderRadius: 20, padding: "28px 24px 20px", textAlign: "center" }}
          >
            <div style={{ width: 64, height: 64, margin: "0 auto 14px", borderRadius: "50%", border: "3px solid var(--bad, #e5484d)", display: "grid", placeItems: "center", fontSize: 32, fontWeight: 700, color: "var(--bad, #e5484d)" }}>!</div>
            <h2 style={{ margin: "0 0 8px", fontSize: 20 }}>Scan not accepted</h2>
            <p style={{ margin: 0, fontSize: 15, color: "var(--bad, #e5484d)" }}>{notice.msg}</p>
            <p className="mut" style={{ margin: "10px 0 0", fontSize: 12.5 }}>{notice.d} · {notice.t}</p>
            <button type="button" onClick={() => setNotice(null)} style={{ marginTop: 14 }}>
              Close
            </button>
          </div>
        </div>
      )}
      {pop && (
        <div
          role="dialog" aria-modal="true" aria-label="Scanned employee"
          onClick={() => { if (!needsReason) setPop(null); }}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.7)", display: "grid", placeItems: "center", zIndex: 100, padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(420px, 100%)", maxHeight: "calc(100dvh - 32px)", display: "flex", flexDirection: "column", background: "var(--card, #141414)", border: "1px solid var(--bd, #2a2a2a)", borderRadius: 20, textAlign: "center" }}
          >
            {/* Scrolls when the screen is short; the Skip / Close button below stays pinned and always visible */}
            <div style={{ overflowY: "auto", minHeight: 0, padding: "28px 28px 8px" }}>
            <div style={{ width: "clamp(96px, 22vh, 168px)", height: "clamp(96px, 22vh, 168px)", margin: "0 auto 20px", borderRadius: "50%", border: "3px solid var(--ac, #f5b301)", overflow: "hidden", background: "#1d1d1d", display: "grid", placeItems: "center" }}>
              {pop.emp.photo && pop.emp.photo !== badImg ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={pop.emp.photo} alt={pop.emp.name} onError={() => setBadImg(pop.emp.photo ?? "")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <span style={{ fontSize: 56, fontWeight: 700, color: "var(--ac, #f5b301)" }}>{initials(pop.emp.name)}</span>
              )}
            </div>
            <h2 style={{ margin: "0 0 18px", fontSize: 24 }}>{pop.emp.name}</h2>
            <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "10px 20px", textAlign: "left", fontSize: 14, padding: "14px 16px", border: "1px solid var(--bd, #2a2a2a)", borderRadius: 12 }}>
              <span className="mut">Employee ID</span><b style={{ textAlign: "right" }}>{pop.emp.code ?? "—"}</b>
              <span className="mut">Full name</span><b style={{ textAlign: "right" }}>{pop.emp.name}</b>
              <span className="mut">Position</span><b style={{ textAlign: "right" }}>{pop.emp.position ?? "—"}</b>
            </div>
            <p style={{ margin: "16px 0 0", fontSize: 13.5, color: pop.ok ? (pop.late ? "var(--warn)" : "var(--ok)") : "var(--bad)" }}>
              {pop.ok && pop.kind ? `Clocked ${pop.kind === "in" ? "IN" : "OUT"} · ${pop.d} · ${pop.t}` : pop.msg}
            </p>
            {pop.ok && pop.kind === "out" && pop.short && pop.attId && (
              popEo === "saved" ? (
                <p style={{ margin: "12px 0 0", fontSize: 13.5, color: "var(--ok)" }}>Early out saved.</p>
              ) : (
                <div style={{ marginTop: 16, padding: "14px 16px", border: "1px solid var(--warn, #f5b301)", borderRadius: 12, textAlign: "left", display: "grid", gap: 8 }}>
                  <b style={{ fontSize: 14 }}>Early out · only {pop.worked} of 8h</b>
                  <label htmlFor="pop-eo" className="mut" style={{ fontSize: 12.5 }}>Reason for leaving early</label>
                  <textarea id="pop-eo" rows={2} maxLength={300} autoFocus value={eoReason} onChange={(e) => setEoReason(e.target.value)} placeholder="e.g. Sick, family emergency, approved by supervisor…" />
                  {eoErr && <span style={{ color: "var(--bad)", fontSize: 13 }}>{eoErr}</span>}
                  <button type="button" disabled={eoSaving} onClick={() => void savePopEo()}>{eoSaving ? "Saving…" : "Save early out"}</button>
                  <span className="mut" style={{ fontSize: 12 }}>Skip it? You can still mark it later from History or the Attendance page.</span>
                </div>
              )
            )}
            </div>
            <div style={{ padding: "12px 28px 22px", borderTop: "1px solid var(--bd, #2a2a2a)" }}>
              <button type="button" onClick={() => setPop(null)} style={{ width: "100%" }}>
                {needsReason ? "Skip for now" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}
      {checking && (
        <div
          role="status" aria-live="polite" aria-label="Checking badge"
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.7)", display: "grid", placeItems: "center", zIndex: 105, padding: 16 }}
        >
          <div style={{ width: "min(300px, 100%)", background: "var(--card, #141414)", border: "1px solid var(--bd, #2a2a2a)", borderRadius: 20, padding: "32px 28px", textAlign: "center" }}>
            <div
              aria-hidden="true"
              style={{ width: 44, height: 44, margin: "0 auto 18px", borderRadius: "50%", border: "4px solid var(--bd, #2a2a2a)", borderTopColor: "var(--ac, #f5b301)", animation: "sp 0.8s linear infinite" }}
            />
            <b style={{ fontSize: 16 }}>Checking badge…</b>
            <p className="mut" style={{ fontSize: 12.5, margin: "6px 0 0" }}>One moment, please.</p>
          </div>
        </div>
      )}
      {banner && !checking && (
        <div className={"hintbox"} role="status" aria-live="polite"
          style={{ marginBottom: 14, color: banner.ok ? (banner.late ? "var(--warn)" : "var(--ok)") : "var(--bad)" }}>
          {banner.msg}
        </div>
      )}
      <div className="grid g2">
        <div className="card">
          <div className="cardhd"><div><div className="fig">CAMERA</div><h3>Scan employee QR</h3></div></div>
          {/* qr-scanner mirrors laptop (front) cameras by default; this keeps the picture the normal way round */}
          <style>{`.scanvideo{transform:none !important}`}</style>
          {/* The video must stay display:block at all times: if it is hidden when the scanner starts,
              qr-scanner shrinks it to 0 px and the picture never shows (the camera still scans, invisibly). */}
          <div style={{ position: "relative", aspectRatio: "4 / 3", borderRadius: 12, overflow: "hidden", background: "#000" }}>
            <video
              ref={videoRef}
              className="scanvideo"
              muted
              playsInline
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", display: "block" }}
            />
            {!running && (
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "#9a9a9a", fontSize: 13 }}>
                The camera picture appears here
              </div>
            )}
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="pri" onClick={startCam} disabled={running}><Icon name="qr" /> Start camera</button>
            <button onClick={stopCam} disabled={!running}>Stop</button>
          </div>
          {cams.length > 1 && (
            <div style={{ marginTop: 12 }}>
              <label htmlFor="camSel">Camera</label>
              <select id="camSel" value={camId} onChange={(e) => void switchCam(e.target.value)}>
                <option value="" disabled>Choose a camera…</option>
                {cams.map((c) => <option key={c.id} value={c.id}>{c.label || c.id}</option>)}
              </select>
            </div>
          )}
          {camErr && <p style={{ fontSize: 12.5, margin: "10px 0 0", color: "var(--bad)" }}>{camErr}</p>}
          <p className="mut" style={{ fontSize: 12.5, margin: "10px 0 0" }}>
            Hold the badge steady, facing the camera, about 20–30 cm away. Printed badges scan best. Needs camera permission, and the page must be served over HTTPS or localhost.
          </p>
        </div>
        <div className="card">
          <div className="cardhd"><div><div className="fig">NO CAMERA?</div><h3>Simulate a scan</h3></div></div>
          <p className="mut" style={{ fontSize: 13, margin: "0 0 10px" }}>For testing on one device: pick an employee and it scans a fresh code for them.</p>
          <label htmlFor="simE">Employee</label>
          <select id="simE" value={sim} onChange={(e) => setSim(e.target.value)}>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.name}{e.no ? ` · ${e.no}` : ""}</option>)}
          </select>
          <div className="row" style={{ marginTop: 12, gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 130px" }}>
              <label htmlFor="simD">Date<span style={{ color: "var(--bad)" }} aria-hidden="true"> *</span></label>
              <input id="simD" type="date" required aria-required="true" value={simDate} max={todayIso} onChange={(e) => setSimDate(e.target.value)} />
            </div>
            <div style={{ flex: "1 1 110px" }}>
              <label htmlFor="simIn">Time in<span style={{ color: "var(--bad)" }} aria-hidden="true"> *</span></label>
              <input id="simIn" type="time" required aria-required="true" value={simIn} onChange={(e) => setSimIn(e.target.value)} />
            </div>
            <div style={{ flex: "1 1 110px" }}>
              <label htmlFor="simOut">Time out</label>
              <input id="simOut" type="time" value={simOut} onChange={(e) => setSimOut(e.target.value)} />
            </div>
          </div>
          <p className="mut" style={{ fontSize: 12.5, margin: "8px 0 0" }}>
            Pick the date and the times the scans will be saved as, to test attendance and payroll. Time in is required. Fill Time out too and a second scan (clock out) is sent right after the clock-in.
            If the employee already has a clock-in on that date, the first scan counts as the clock-out instead.
          </p>
          {testing && (
            <div className="hintbox" style={{ marginTop: 10, color: "var(--warn)" }}>
              Test scan: will be saved as {fromIso(simDate || todayIso)}{simIn ? ` · in ${simIn}` : ""}{simOut ? ` · out ${simOut}` : ""}. This is real attendance data.{" "}
              <button type="button" onClick={() => setSimDate(todayIso)}>Use today</button>
            </div>
          )}
          <div className="row" style={{ marginTop: 12 }}>
            <button
              disabled={pending || !sim || !simDate || !simIn}
              title={!simDate ? "Pick a date first" : !simIn ? "Pick a time in first" : undefined}
              onClick={() => start(async () => {
                if (simOut && simOut <= simIn) {
                  setNotice({ ok: false, msg: "Time out must be later than time in.", t: hm(), d: ds() });
                  return;
                }
                const date = simDate && simDate !== todayIso ? simDate : "";

                // 1) clock in
                const a = await simulateToken(sim);
                if (!a.ok || !a.text) {
                  setNotice({ ok: false, msg: a.msg ?? "Could not create a test code", t: hm(), d: ds() });
                  return;
                }
                const okIn = await handle(a.text, true, { date, time: simIn });
                if (!okIn || !simOut) return;   // stop if the clock-in was rejected, or no time out was given

                // 2) clock out (a fresh signed code for the same employee)
                const b = await simulateToken(sim);
                if (!b.ok || !b.text) {
                  setNotice({ ok: false, msg: b.msg ?? "Could not create a test code", t: hm(), d: ds() });
                  return;
                }
                await handle(b.text, true, { date, time: simOut });
              })}
            >
              {pending ? "Scanning…" : simOut ? "Simulate in + out" : "Simulate scan"}
            </button>
          </div>
        </div>
      </div>
      <div className="card mt">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div className="fig">RECENT SCANS</div>
          <button type="button" onClick={() => { setHistMonth(curYm); setHistOpen(true); }}>History</button>
        </div>
        <div>
          {log.length === 0 && <p className="mut">Nothing scanned yet today.</p>}
          {log.map((l, i) => (
            <div className="ls" key={i}><span className={"tag " + (l.ok ? "ok" : "wait")}>{l.ok ? "OK" : "Check"}</span> {l.msg} <span className="mut">· {l.d} · {l.t}</span></div>
          ))}
        </div>
      </div>
    </>
  );
}