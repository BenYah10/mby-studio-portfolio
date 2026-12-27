import "server-only";

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";

export const MAX_INVOICE_PDF_BYTES = 3 * 1024 * 1024;

// The child reads the PDF over stdin and returns only an exit status.
const validator = String.raw`
const { PDFArray, PDFDict, PDFDocument, PDFName, PDFStream } = require(process.argv[1]);

async function verify() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const doc = await PDFDocument.load(Buffer.concat(chunks), {
    updateMetadata: false,
    throwOnInvalidObject: true,
  });
  const pageCount = doc.getPageCount();
  if (doc.isEncrypted || pageCount === 0 || pageCount > 250) return false;

  const blockedKeys = ["JS", "JavaScript", "AA", "OpenAction", "EmbeddedFiles",
    "EF", "XFA", "RichMediaContent"].map(key => PDFName.of(key));
  const blockedActions = new Set(["/Launch", "/JavaScript", "/SubmitForm", "/ImportData"]);
  const pending = doc.context.enumerateIndirectObjects().map(([, value]) => value);
  const visited = new Set();
  while (pending.length) {
    let value = pending.pop();
    if (value instanceof PDFStream) value = value.dict;
    if (visited.has(value)) continue;
    visited.add(value);
    if (value instanceof PDFDict) {
      if (blockedKeys.some(key => value.has(key)) ||
          blockedActions.has(String(value.get(PDFName.of("S"))))) return false;
      for (const [, entry] of value.entries()) pending.push(entry);
    } else if (value instanceof PDFArray) {
      for (const entry of value.asArray()) pending.push(entry);
    }
  }
  return true;
}
verify().then(ok => { process.exitCode = ok ? 0 : 10; }, () => { process.exitCode = 10; });
`;

async function validatePdf(bytes: Buffer): Promise<boolean> {
  const resolveInstalled = createRequire(join(process.cwd(), "package.json"));
  const libraryPath = resolveInstalled.resolve("pdf-lib");

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--max-old-space-size=128", "-e", validator, libraryPath], {
      env: { NODE_ENV: "test", SystemRoot: process.env.SystemRoot },
      stdio: ["pipe", "ignore", "ignore"],
      windowsHide: true,
    });
    const timeout = setTimeout(() => child.kill(), 8_000);
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("close", (code) => {
      clearTimeout(timeout);
      resolve(code === 0);
    });
    child.stdin.on("error", () => {
      // A child that exits early may close stdin before the write finishes.
    });
    child.stdin.end(bytes);
  });
}

export async function readInvoicePdf(request: Request): Promise<Buffer | null> {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const length = request.headers.get("content-length");
  if (contentType !== "application/pdf" ||
      (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_INVOICE_PDF_BYTES))) {
    return null;
  }

  const reader = request.body?.getReader();
  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_INVOICE_PDF_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }

  if (length !== null && size !== Number(length)) return null;
  const bytes = Buffer.concat(chunks, size);
  if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(bytes.subarray(0, 10).toString("latin1")) ||
      !/startxref\s+\d+\s+%%EOF\s*$/.test(bytes.subarray(-1024).toString("latin1"))) return null;
  return await validatePdf(bytes) ? bytes : null;
}
