// Browser-side photo pipeline for the admin panel.
//  1. Original: uploaded as taken, except GPS is removed (losslessly for JPEG). The server refuses originals with GPS.
//  2. Public versions 480 / 960 / 1600 px wide: re-encoded in the browser (WebP if the browser really produces WebP,
//     otherwise JPEG). Re-encoding drops all metadata; the server re-checks that none is left.
//  3. Upload in small steps, each one retryable: register -> original -> each width. A step that already succeeded is skipped.
// Photos are processed one at a time so a phone never holds several decoded 12-megapixel images in memory.
import { api, ApiError, REQUIRED_WIDTHS } from "./api";
import type { AdminLang } from "./texts";
import { stripJpegGpsInBrowser } from "./jpeg-gps";

export const MAX_PHOTO_BYTES = 25 * 1024 * 1024; // the API's single-upload limit
const MAX_VARIANT_BYTES = 3 * 1024 * 1024;

export interface PreparedPhoto {
  name: string;
  original: Uint8Array;
  originalSha: string;
  variants: { width: number; bytes: Uint8Array; sha: string }[];
}

export interface UploadState {
  imageId?: string;
  originalDone?: boolean;
  doneWidths: number[];
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  // An <img> applies the EXIF orientation when drawn to a canvas (all current browsers), so phone photos are upright.
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("unreadable")); };
    img.src = url;
  });
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function encode(img: HTMLImageElement, width: number): Promise<Uint8Array> {
  const w = Math.min(width, img.naturalWidth);
  const h = Math.round((img.naturalHeight * w) / img.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("unreadable");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  try {
    for (const quality of [0.82, 0.7, 0.55]) {
      // Ask for WebP and check what really came back: a browser without WebP encoding silently returns PNG.
      let blob = await canvasBlob(canvas, "image/webp", quality);
      if (!blob || blob.type !== "image/webp") blob = await canvasBlob(canvas, "image/jpeg", quality);
      if (!blob) throw new Error("unreadable");
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (bytes.length <= MAX_VARIANT_BYTES) return bytes;
    }
    throw new Error("too_big");
  } finally {
    canvas.width = 0; canvas.height = 0; // free the pixel memory right away (matters on phones)
  }
}

/** Throws Error("too_big") or Error("unreadable") with a code the UI turns into a message. */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (file.size > MAX_PHOTO_BYTES) throw new Error("too_big");
  const img = await loadImage(file);
  let original: Uint8Array = new Uint8Array(await file.arrayBuffer());
  const stripped = stripJpegGpsInBrowser(original);
  if (stripped.xmpGps) {
    // GPS hidden in XMP cannot be cut out losslessly: keep a full-size, high-quality copy without any metadata instead.
    original = await encodeFull(img);
  } else {
    original = stripped.bytes;
  }
  const variants = [];
  for (const width of REQUIRED_WIDTHS) {
    const bytes = await encode(img, width);
    variants.push({ width, bytes, sha: await sha256Hex(bytes) });
  }
  return { name: file.name.slice(0, 200) || "photo.jpg", original, originalSha: await sha256Hex(original), variants };
}

async function encodeFull(img: HTMLImageElement): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  canvas.getContext("2d")!.drawImage(img, 0, 0);
  try {
    const blob = await canvasBlob(canvas, "image/jpeg", 0.95);
    if (!blob) throw new Error("unreadable");
    return new Uint8Array(await blob.arrayBuffer());
  } finally { canvas.width = 0; canvas.height = 0; }
}

/**
 * Uploads one prepared photo into a project. `state` is updated after every successful step, so calling this
 * again after a failure continues where it stopped instead of creating a duplicate photo.
 */
export async function uploadPhoto(lang: AdminLang, projectId: string, photo: PreparedPhoto, state: UploadState): Promise<void> {
  if (!state.imageId) {
    const r = await api<{ id: string }>(lang, "POST", "/api/admin/images", { projectId, name: photo.name, size: photo.original.length, sha256: photo.originalSha, kind: "single" });
    state.imageId = r.id;
  }
  if (!state.originalDone) {
    try { await api(lang, "PUT", `/api/admin/images/${state.imageId}/original`, photo.original); }
    catch (e) { if (!(e instanceof ApiError && e.code === "already_stored")) throw e; }
    state.originalDone = true;
  }
  for (const v of photo.variants) {
    if (state.doneWidths.includes(v.width)) continue;
    await api(lang, "PUT", `/api/admin/images/${state.imageId}/variants/${v.width}`, v.bytes, { "x-sha256": v.sha });
    state.doneWidths.push(v.width);
  }
}
