"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { record, uuid } from "@/lib/admin/admin-infrastructure-contract";
import InvoicePreview from "./invoice-preview";

type Invoice = { id: string; issued_on: string; reference: string | null; bytes: number };
type Props = { serviceId: string; name: string; language: "fr" | "en"; disabled: boolean };
type Action = "list" | "upload" | "view" | "download";
const maxBytes = 3 * 1024 * 1024;
const pageSize = 10;

const errors: Record<string, [string, string]> = {
  DENIED: ["Vous n’avez pas accès à ces factures.", "You do not have access to these invoices."],
  RECENT_MFA_REQUIRED: ["Reconnectez-vous avec MFA, puis ouvrez de nouveau la charge pour téléverser la facture.", "Sign in again with MFA, then reopen the charge to upload the invoice."],
  INVALID_PDF: ["PDF refusé. Vérifiez le format, la taille et l’absence de mot de passe ou de contenu actif.", "PDF rejected. Check the format, size, password protection and active content."],
  INVALID: ["Vérifiez la date et la référence.", "Check the date and reference."],
  DUPLICATE: ["Ce PDF est déjà associé à cette charge.", "This PDF is already attached to this charge."],
  NOT_FOUND: ["Facture ou charge introuvable.", "Invoice or charge not found."],
  UNAVAILABLE: ["Actualisez la liste avant de réessayer.", "Refresh the list before trying again."],
};

function isInvoice(value: unknown): value is Invoice {
  return record(value) && uuid(value.id) &&
    typeof value.issued_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.issued_on) &&
    (value.reference === null || typeof value.reference === "string") &&
    typeof value.bytes === "number" && Number.isInteger(value.bytes) &&
    value.bytes >= 16 && value.bytes <= maxBytes;
}

export default function AdminInvoices({ serviceId, name, language, disabled }: Props) {
  const fr = language === "fr";
  const tr = (a: string, b: string) => fr ? a : b;
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [items, setItems] = useState<Invoice[] | null>(null);
  const [manager, setManager] = useState(false);
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);
  const [preview, setPreview] = useState<{ invoice: Invoice; file: Blob } | null>(null);

  useEffect(() => () => {
    active.current?.abort();
  }, []);

  function reset() {
    active.current?.abort();
    active.current = null;
    setAdding(false);
    setPreview(null);
    setItems(null);
    setManager(false);
    setOffset(0);
    setError("");
    setNotice("");
    setBusy(false);
  }

  async function run(action: Action, invoice?: Invoice, start = 0, form?: FormData) {
    if (active.current || disabled) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]);
    active.current = controller;
    setBusy(true);
    setError("");
    setNotice("");

    async function send(op: Action, headers: Record<string, string> = {}, file?: File) {
      const response = await fetch("/admin/api/infrastructure/invoices/", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        signal,
        headers: { "X-Invoice-Service": serviceId, "X-Invoice-Action": op, ...headers },
        body: file,
      });
      if (response.ok) return response;

      const data: unknown = await response.json().catch(() => null);
      const code = record(data) && typeof data.code === "string" ? data.code : "UNAVAILABLE";
      if (!controller.signal.aborted && (code === "SESSION_DENIED" || code === "REVALIDATE")) {
        const target = code === "SESSION_DENIED" ? "/admin/login/" : "/admin/session/recover/";
        window.location.replace(target + "?lang=" + language);
      }
      throw Error(code);
    }

    try {
      if (action === "upload" && form) {
        const file = form.get("file");
        if (!(file instanceof File) || !/\.pdf$/i.test(file.name) ||
            file.size < 16 || file.size > maxBytes ||
            (file.type && file.type !== "application/pdf")) throw Error("INVALID_PDF");

        await send("upload", {
          "Content-Type": "application/pdf",
          "X-Invoice-Date": String(form.get("date")),
          "X-Invoice-Reference": encodeURIComponent(String(form.get("ref") || "").trim()),
        }, file);
        if (controller.signal.aborted) return;
        setAdding(false);
        setNotice(tr("Facture téléversée.", "Invoice uploaded."));
      }

      if (action === "list" || action === "upload") {
        const response = await send("list", { "X-Invoice-Offset": String(start) });
        const payload: unknown = await response.json();
        if (controller.signal.aborted) return;
        if (!record(payload) || payload.code !== "OK" || !record(payload.data) ||
            !Array.isArray(payload.data.items) || !payload.data.items.every(isInvoice) ||
            typeof payload.data.manager !== "boolean") throw Error("UNAVAILABLE");
        setItems(payload.data.items);
        setManager(payload.data.manager);
        setOffset(start);
      } else if (invoice) {
        const response = await send(action, { "X-Invoice-Id": invoice.id });
        const file = await response.blob();
        if (controller.signal.aborted) return;
        if (file.type !== "application/pdf" || file.size !== invoice.bytes) throw Error("UNAVAILABLE");
        if (action === "view") {
          setPreview({ invoice, file });
        } else {
          const url = URL.createObjectURL(file);
          const link = document.createElement("a");
          link.href = url;
          link.download = (fr ? "Facture" : "Invoice") + "-" + invoice.issued_on + "-" + invoice.id + ".pdf";
          dialog.current?.append(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
        }
      }
    } catch (caught) {
      if (controller.signal.aborted) return;
      const code = caught instanceof Error ? caught.message : "UNAVAILABLE";
      if (code === "DENIED" || code === "SESSION_DENIED" || code === "REVALIDATE") {
        setPreview(null);
        setItems(null);
        setAdding(false);
        setManager(false);
      }
      setError((Object.hasOwn(errors, code) ? errors[code] : errors.UNAVAILABLE)[fr ? 0 : 1]);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run("upload", undefined, 0, new FormData(event.currentTarget));
  }

  return <>
    <button type="button" className="adm-rec-button" aria-haspopup="dialog" disabled={disabled}
      onClick={() => { reset(); dialog.current?.showModal(); void run("list"); }}>
      {tr("Facture en PDF", "PDF invoice")}
    </button>
    <dialog ref={dialog} aria-labelledby={title} className="adm-confirmation-dialog adm-invoice-dialog"
      data-preview={Boolean(preview)} onClose={reset}
      onCancel={event => { if (busy && adding) event.preventDefault(); }}>
      <div className="adm-confirmation-content">
        <header className="adm-confirmation-header">
          <h2 id={title}>{tr("Factures", "Invoices")} · {name}</h2>
          <button type="button" className="adm-confirmation-close" aria-label={tr("Fermer", "Close")}
            disabled={busy && adding} onClick={() => dialog.current?.close()}>×</button>
        </header>
        <div className="adm-confirmation-body">
          {busy && <p role="status">{tr("Traitement en cours…", "Working…")}</p>}
          {notice && <p role="status">{notice}</p>}
          {error && <p className="adm-rec-error" role="alert">{error}</p>}
          {preview ? <>
            <div className="adm-rec-filter-actions">
              <button type="button" className="adm-rec-button" disabled={busy}
                onClick={() => { setPreview(null); setError(""); }}>{tr("Retour aux factures", "Back to invoices")}</button>
              <button type="button" className="adm-rec-button" disabled={busy}
                onClick={() => void run("download", preview.invoice)}>{tr("Télécharger l’original", "Download original")}</button>
            </div>
            <p><strong>{preview.invoice.issued_on} · {preview.invoice.reference || preview.invoice.id.slice(0, 8)}</strong></p>
            <InvoicePreview file={preview.file} fr={fr} />
          </> : adding ? <form onSubmit={submit}>
            <fieldset className="adm-invoice-fieldset" disabled={busy}>
              <div className="adm-inf-fields">
                <label>{tr("Date de la facture", "Invoice date")}
                  <input name="date" type="date" min="1900-01-01" max="9999-12-31" required />
                </label>
                <label>{tr("Référence (facultatif)", "Reference (optional)")}
                  <input name="ref" maxLength={150} />
                </label>
                <label className="adm-invoice-file">{tr("Facture originale reçue par courriel", "Original invoice received by email")}
                  <input name="file" type="file" accept=".pdf,application/pdf" required aria-describedby={title + "-file"} />
                </label>
              </div>
              <p id={title + "-file"}>{tr("PDF sans mot de passe. Maximum 3 Mio et 250 pages.",
                "Password-free PDF. Up to 3 MiB and 250 pages.")}</p>
              <div className="adm-rec-filter-actions">
                <button type="button" className="adm-rec-button"
                  onClick={() => { setAdding(false); setError(""); }}>{tr("Annuler", "Cancel")}</button>
                <button type="submit" className="adm-rec-button adm-rec-primary">{tr("Téléverser", "Upload")}</button>
              </div>
            </fieldset>
          </form> : <>
            <div className="adm-rec-filter-actions">
              {manager && <button type="button" className="adm-rec-button adm-rec-primary" disabled={busy}
                onClick={() => { setAdding(true); setError(""); setNotice(""); }}>{tr("Téléverser une facture", "Upload invoice")}</button>}
              <button type="button" className="adm-rec-button" disabled={busy}
                onClick={() => void run("list")}>{tr("Actualiser", "Refresh")}</button>
            </div>
            {items?.length === 0 && <p>{tr("Aucune facture pour cette charge.", "No invoices for this charge.")}</p>}
            {items?.slice(0, pageSize).map(item =>
              <div key={item.id} className="adm-invoice-row">
                <div>
                  <strong>{item.issued_on}</strong> · {item.reference || tr("Sans référence", "No reference")}
                  <small>{Math.ceil(item.bytes / 1024)} {fr ? "Kio" : "KiB"} · {item.id.slice(0, 8)}</small>
                </div>
                <div className="adm-rec-filter-actions">
                  <button type="button" className="adm-rec-button adm-rec-primary" disabled={busy}
                    onClick={() => void run("view", item)}>{tr("Consulter", "View")}</button>
                  <button type="button" className="adm-rec-button" disabled={busy}
                    onClick={() => void run("download", item)}>{tr("Télécharger", "Download")}</button>
                </div>
              </div>
            )}
            {items && (offset > 0 || items.length > pageSize) && <div className="adm-rec-filter-actions">
              <button type="button" className="adm-rec-button" disabled={busy || offset === 0}
                onClick={() => void run("list", undefined, offset - pageSize)}>{tr("Précédent", "Previous")}</button>
              <button type="button" className="adm-rec-button" disabled={busy || items.length <= pageSize}
                onClick={() => void run("list", undefined, offset + pageSize)}>{tr("Suivant", "Next")}</button>
            </div>}
          </>}
        </div>
      </div>
    </dialog>
  </>;
}
