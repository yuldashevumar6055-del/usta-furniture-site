// Validation and metadata handling for image bytes. Pure functions, no I/O.
export const MAX_VARIANT_BYTES = 3 * 1024 * 1024;
export const MAX_SINGLE_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_ORIGINAL_BYTES = 100 * 1024 * 1024;
export const MAX_MULTIPART_PART_BYTES = 16 * 1024 * 1024;
export type Format = "jpeg" | "webp";

export function detectFormat(b: Uint8Array): Format | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length > 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "webp";
  return null;
}
const ascii = (b: Uint8Array, s: number, e: number) => String.fromCharCode(...b.slice(s, e));

/** True if the file carries EXIF or XMP metadata (where GPS, device and date information lives). */
export function hasMetadata(b: Uint8Array): boolean {
  const f = detectFormat(b);
  if (f === "jpeg") {
    let p = 2;
    while (p + 4 < b.length) {
      if (b[p] !== 0xff) break;
      const marker = b[p + 1];
      if (marker === 0xda || marker === 0xd9) break; // start of scan / end of image
      const len = (b[p + 2] << 8) | b[p + 3];
      if (marker === 0xe1) return true; // APP1 = EXIF or XMP
      p += 2 + len;
    }
    return false;
  }
  if (f === "webp") {
    let p = 12;
    while (p + 8 <= b.length) {
      const id = ascii(b, p, p + 4);
      const size = b[p + 4] | (b[p + 5] << 8) | (b[p + 6] << 16) | (b[p + 7] << 24);
      if (id === "EXIF" || id === "XMP ") return true;
      p += 8 + size + (size & 1);
    }
  }
  return false;
}

export type VariantCheck = { ok: true; format: Format } | { ok: false; reason: "unsupported_format" | "too_large" | "metadata_present" | "empty" };
export function checkPublicVariant(b: Uint8Array): VariantCheck {
  if (b.length === 0) return { ok: false, reason: "empty" };
  if (b.length > MAX_VARIANT_BYTES) return { ok: false, reason: "too_large" };
  const format = detectFormat(b);
  if (!format) return { ok: false, reason: "unsupported_format" };
  if (hasMetadata(b)) return { ok: false, reason: "metadata_present" };
  return { ok: true, format };
}

/**
 * Lossless GPS removal for JPEG originals: zeroes the GPS IFD inside the EXIF block in place.
 * The file keeps its exact length and its pixel data is untouched. Returns gpsFound=false if there was nothing to remove.
 * Limitation: GPS stored in XMP, or in non-JPEG containers (HEIC), is NOT handled here (reported via xmpGps).
 */
export function stripJpegGps(input: Uint8Array): { bytes: Uint8Array; gpsFound: boolean; xmpGps: boolean } {
  return scanJpegGps(input.slice(), true);
}

/**
 * Read-only GPS check: same parser as stripJpegGps but without copying the file.
 * Used on upload, where a 25 MB original must not be duplicated in the Worker's 128 MB memory.
 */
export function jpegHasGps(input: Uint8Array): { gpsFound: boolean; xmpGps: boolean } {
  const { gpsFound, xmpGps } = scanJpegGps(input, false);
  return { gpsFound, xmpGps };
}

function scanJpegGps(b: Uint8Array, strip: boolean): { bytes: Uint8Array; gpsFound: boolean; xmpGps: boolean } {
  let gpsFound = false; let xmpGps = false;
  if (detectFormat(b) !== "jpeg") return { bytes: b, gpsFound, xmpGps };
  let p = 2;
  while (p + 4 < b.length && b[p] === 0xff) {
    const marker = b[p + 1]; if (marker === 0xda || marker === 0xd9) break;
    const len = (b[p + 2] << 8) | b[p + 3]; const start = p + 4;
    if (marker === 0xe1 && ascii(b, start, start + 6) === "Exif\0\0") {
      const t = start + 6; const le = ascii(b, t, t + 2) === "II";
      const u16 = (o: number) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
      const u32 = (o: number) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
      const ifd0 = t + u32(t + 4); const n = u16(ifd0);
      for (let i = 0; i < n; i++) {
        const e = ifd0 + 2 + i * 12;
        if (u16(e) === 0x8825) { // GPSInfo pointer
          const gps = t + u32(e + 8); const cnt = u16(gps);
          if (strip) b.fill(0, gps, gps + 2 + cnt * 12 + 4); // count, entries and next-IFD offset -> an empty IFD
          gpsFound = cnt > 0;
        }
      }
    } else if (marker === 0xe1 && ascii(b, start, start + 28).startsWith("http://ns.adobe.com/xap/1.0/")) {
      const x = new TextDecoder("latin1").decode(b.subarray(start, start + len - 2));
      if (/GPSLatitude|GPSLongitude/.test(x)) xmpGps = true;
    }
    p += 2 + len;
  }
  return { bytes: b, gpsFound, xmpGps };
}
