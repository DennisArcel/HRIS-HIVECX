"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ACCEPT, IMG_EXT, MAX_BYTES, MAX_MB, WORKER_LABEL, extOf, labelFor, normalizeWorker, requirementsFor } from "@/lib/doc-types";
import { deleteDocument, documentUrl, uploadDocument } from "@/lib/document-actions";
import { DocStyles } from "@/components/DocStyles";

export type DocRow = { id: string; doc_type: string; file_name: string; size_bytes: number | null; date: string; by: string };

const size = (n: number | null) =>
  n == null ? "" : n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";

// Styles for the X button and the confirmation modal.
const REMOVE_CSS = `
.dc-x{position:absolute;top:10px;right:10px;z-index:5;width:30px;height:30px;padding:0;border-radius:999px;display:flex;align-items:center;justify-content:center;
  background:rgba(0,0,0,.65);color:#fff;border:1px solid rgba(255,255,255,.3);cursor:pointer;backdrop-filter:blur(4px);transition:.15s}
.dc-x:hover{color:#fff;border-color:#ef4444;background:#ef4444}
.dc-modal-bg{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px}
.dc-modal{width:100%;max-width:400px;background:#141414;color:#fff;border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
.dc-modal h2{margin:0;font-size:18px;font-weight:600}
.dc-modal p{margin:10px 0 0;font-size:14px;line-height:1.5;color:rgba(255,255,255,.65)}
.dc-modal .dc-rm-file{display:block;margin-top:2px;color:#fff;word-break:break-all;border:0;padding:0;background:none}
.dc-modal-err{color:#f87171;font-size:13.5px;margin-top:12px}
.dc-modal-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:22px}
.dc-modal-actions button{border-radius:999px;padding:9px 18px;font-size:14px;cursor:pointer;border:1px solid rgba(255,255,255,.2);background:transparent;color:#fff}
.dc-modal-actions button:hover:not(:disabled){background:rgba(255,255,255,.08)}
.dc-modal-actions button.danger{background:#ef4444;border-color:#ef4444;font-weight:500}
.dc-modal-actions button.danger:hover:not(:disabled){background:#dc2626}
.dc-modal-actions button:disabled{opacity:.55;cursor:not-allowed}
`;

/**
 * Required-documents summary + one card per uploaded file (preview on top, details and buttons below).
 * previews = { [documentId]: signedUrl } for images and PDFs.
 * Used on the employee page (admin=false) and the admin per-employee page (admin=true).
 */
export function DocumentsPanel({
  employeeId,
  docs,
  previews = {},
  workerType,
  admin = false,
}: {
  employeeId: string;
  docs: DocRow[];
  previews?: Record<string, string>;
  workerType?: string | null;
  admin?: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const target = useRef("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeErr, setRemoveErr] = useState<string | null>(null);

  const type = normalizeWorker(workerType);
  const { required, optional } = requirementsFor(type);
  const have = new Set(docs.map((d) => d.doc_type));
  const done = required.filter((k) => have.has(k)).length;
  const pct = required.length ? Math.round((done / required.length) * 100) : 100;
  // Once every required document is uploaded the employee no longer needs the "Add a document" card (HR still keeps it).
  const complete = required.length > 0 && done === required.length;
  const showAdd = admin || !complete;
  const [addType, setAddType] = useState(required.find((k) => !have.has(k)) ?? "other");

  const confirmDoc = confirmId ? docs.find((d) => d.id === confirmId) ?? null : null;

  function closeConfirm() {
    if (removing) return;
    setConfirmId(null);
    setRemoveErr(null);
  }

  useEffect(() => {
    if (!confirmId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !removing) {
        setConfirmId(null);
        setRemoveErr(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmId, removing]);

  function pick(key: string) {
    target.current = key;
    input.current?.click();
  }

  async function onFile(file: File | undefined) {
    const key = target.current;
    if (!file || !key) return;
    if (file.size === 0) { setMsg({ ok: false, text: "That file is empty." }); return; }
    if (file.size > MAX_BYTES) { setMsg({ ok: false, text: `That file is over ${MAX_MB} MB.` }); return; }
    setBusyKey(key);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.set("employeeId", employeeId);
      fd.set("docType", key);
      fd.set("file", file);
      const r = await uploadDocument(fd);
      if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
      setMsg({ ok: true, text: `${labelFor(key)} uploaded.` });
      const next = required.find((k) => k !== key && !have.has(k));
      if (next) setAddType(next);
      router.refresh();
    } catch {
      setMsg({ ok: false, text: "Upload failed. Check the file size and try again." });
    } finally {
      setBusyKey(null);
    }
  }

  async function view(id: string) {
    const r = await documentUrl(id);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    window.open(r.url, "_blank", "noopener");
  }

  async function remove(id: string) {
    const gone = docs.find((x) => x.id === id);
    setRemoving(true);
    setRemoveErr(null);
    try {
      const r = await deleteDocument(id);
      if (!r.ok) { setRemoveErr(r.error); return; }
      setConfirmId(null);
      setMsg({ ok: true, text: `${gone ? labelFor(gone.doc_type) : "Document"} removed.` });
      if (gone && required.includes(gone.doc_type)) setAddType(gone.doc_type);
      router.refresh();
    } catch {
      setRemoveErr("Couldn't remove the file. Please try again.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <DocStyles />
      <style>{REMOVE_CSS}</style>
      <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; onFile(f); }} />

      <div className="card" style={{ padding: 20, display: "grid", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <span className="fig">REQUIRED DOCUMENTS &middot; {WORKER_LABEL[type].toUpperCase()}</span>
          <span className="mut">{done} / {required.length} uploaded</span>
        </div>
        <div className={"dc-bar" + (pct === 100 ? " done" : "")}><i style={{ width: `${pct}%` }} /></div>
        <div className="dc-chips">
          {required.map((k) =>
            have.has(k) ? (
              <span key={k} className="tag ok">{labelFor(k)} &middot; uploaded</span>
            ) : (
              <button key={k} type="button" className="tag wait dc-chip" disabled={busyKey === k} onClick={() => pick(k)}>
                {busyKey === k ? "Uploading\u2026" : `+ ${labelFor(k)}`}
              </button>
            )
          )}
        </div>
        <p className="mut" style={{ fontSize: 12.5, margin: 0 }}>
          Tap a missing item to upload it. PDF, Word, JPG or PNG &middot; up to {MAX_MB} MB per file.
        </p>
        {msg && <p style={{ margin: 0, fontSize: 13.5, color: msg.ok ? "var(--ok)" : "var(--bad)" }}>{msg.text}</p>}
      </div>

      <div className="dc-grid" style={{ padding: 0 }}>
        {docs.map((d, i) => {
          const url = previews[d.id];
          const ext = extOf(d.file_name);
          const isImg = IMG_EXT.includes(ext);
          return (
            <div key={d.id} className="dc-card" style={{ animationDelay: `${i * 70}ms`, position: "relative" }}>
              {(admin || d.by === "you") && (
                <button
                  type="button"
                  className="dc-x"
                  aria-label={`Remove ${labelFor(d.doc_type)}`}
                  title="Remove"
                  onClick={() => { setRemoveErr(null); setConfirmId(d.id); }}
                >
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              )}
              <div className="dc-prev click" onClick={() => view(d.id)} title="Open file">
                {url && isImg && /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt={d.file_name} />}
                {url && !isImg && <iframe src={`${url}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`} title={d.file_name} />}
                {!url && (
                  <div className="dc-empty">
                    <span className="dc-ext">{ext ? ext.toUpperCase() : "FILE"}</span>
                    <span>No preview for this file type</span>
                  </div>
                )}
                <span className="dc-prev-tag">{labelFor(d.doc_type)}</span>
              </div>
              <div className="dc-body">
                <b style={{ fontSize: 15 }}>{labelFor(d.doc_type)}</b>
                <div>
                  <div className="dc-doc-meta" title={d.file_name}>{d.file_name}</div>
                  <div className="dc-doc-meta">{size(d.size_bytes)} &middot; {d.date} &middot; added by {d.by}</div>
                </div>
                <div className="dc-actions">
                  <button type="button" className="dc-mini" onClick={() => view(d.id)}>Open</button>
                </div>
              </div>
            </div>
          );
        })}

        {showAdd && (
        <div className="dc-add" style={{ animationDelay: `${docs.length * 70}ms` }}>
          <div className="dc-plus">+</div>
          <b>Add a document</b>
          <select value={addType} onChange={(e) => setAddType(e.target.value)}>
            {[...required, ...optional].map((k) => <option key={k} value={k}>{labelFor(k)}{required.includes(k) ? "" : " (optional)"}</option>)}
          </select>
          <button type="button" className="dc-mini" disabled={busyKey === addType} onClick={() => pick(addType)}>
            {busyKey === addType ? "Uploading\u2026" : "Choose file"}
          </button>
        </div>
        )}
      </div>

      {docs.length === 0 && <p className="mut" style={{ margin: 0 }}>No documents uploaded yet.</p>}

      {confirmDoc &&
        createPortal(
          <div className="dc-modal-bg" role="presentation" onClick={closeConfirm}>
            <div
              className="dc-modal"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="dc-rm-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 id="dc-rm-title">Remove this file?</h2>
              <p>
                Are you sure you want to remove this file?
                <br />
                <b style={{ color: "#fff" }}>{labelFor(confirmDoc.doc_type)}</b>
                <span className="dc-rm-file">{confirmDoc.file_name}</span>
              </p>
              {removeErr && <div className="dc-modal-err">{removeErr}</div>}
              <div className="dc-modal-actions">
                <button type="button" onClick={closeConfirm} disabled={removing} autoFocus>Cancel</button>
                <button type="button" className="danger" onClick={() => remove(confirmDoc.id)} disabled={removing}>
                  {removing ? "Removing\u2026" : "Yes, remove"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}