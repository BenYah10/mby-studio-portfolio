"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";

const workerPath = "/vendor/mby-pdfjs-6.5.438/pdf.worker.min.mjs";

export default function InvoicePreview({ file, fr }: { file: Blob; fr: boolean }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let closed = false;
    let loading: PDFDocumentLoadingTask | undefined;

    async function load() {
      const [lib, bytes] = await Promise.all([import("pdfjs-dist"), file.arrayBuffer()]);
      if (closed) return;
      lib.GlobalWorkerOptions.workerSrc = workerPath;
      loading = lib.getDocument({
        data: new Uint8Array(bytes),
        enableXfa: false,
        useWasm: false,
        useWorkerFetch: false,
        maxImageSize: 24_000_000,
      });
      const document = await loading.promise;
      if (!closed) setPdf(document);
    }

    void load().catch(() => { if (!closed) setFailed(true); });
    return () => {
      closed = true;
      void loading?.destroy().catch(() => {});
    };
  }, [file]);

  useEffect(() => {
    const holder = container.current;
    if (!pdf || !holder) return;
    let closed = false;
    let rendering: RenderTask | undefined;
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    holder.replaceChildren(canvas);

    async function renderPage(document: PDFDocumentProxy) {
      const sheet = await document.getPage(page);
      if (closed) return;
      const base = sheet.getViewport({ scale: 1 });
      const scale = Math.min(2000 / base.width, 2600 / base.height, 3);
      const viewport = sheet.getViewport({ scale });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.style.width = "100%";
      canvas.style.display = "block";
      // PDF.js AnnotationMode.DISABLE. The preview renders only the page canvas.
      rendering = sheet.render({ canvas, viewport, annotationMode: 0 });
      await rendering.promise;
    }

    void renderPage(pdf).catch(() => { if (!closed) setFailed(true); });
    return () => {
      closed = true;
      rendering?.cancel();
      canvas.remove();
    };
  }, [pdf, page]);

  if (failed) return <p role="alert">
    {fr ? "Aperçu indisponible. Vous pouvez télécharger le fichier original." :
      "Preview unavailable. You can download the original file."}
  </p>;

  return <>
    {pdf ? <div className="adm-rec-filter-actions">
      <button type="button" className="adm-rec-button" disabled={page === 1}
        onClick={() => setPage(page - 1)}>{fr ? "Précédente" : "Previous"}</button>
      <span aria-live="polite">Page {page} / {pdf.numPages}</span>
      <button type="button" className="adm-rec-button" disabled={page === pdf.numPages}
        onClick={() => setPage(page + 1)}>{fr ? "Suivante" : "Next"}</button>
      <button type="button" className="adm-rec-button" onClick={() => setZoomed(!zoomed)}>
        {zoomed ? "Zoom 100 %" : "Zoom 200 %"}
      </button>
    </div> : <p role="status">{fr ? "Ouverture du PDF…" : "Loading PDF…"}</p>}
    <div className="adm-invoice-preview" tabIndex={0} role="region"
      aria-label={fr ? "Aperçu de la facture" : "Invoice preview"}>
      <div ref={container} style={{ width: zoomed ? "200%" : "100%" }} />
    </div>
  </>;
}
