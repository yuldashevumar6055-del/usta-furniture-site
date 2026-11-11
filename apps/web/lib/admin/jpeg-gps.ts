// Lossless GPS removal for JPEG originals, run in the browser BEFORE upload (the server refuses originals with GPS).
// Same algorithm as stripJpegGps in apps/api/src/uploads/validate.ts: the GPS IFD inside EXIF is zeroed in place, the file
// keeps its length and pixels. tests/unit/admin-ui.test.ts checks both copies give identical bytes.
// GPS written in XMP cannot be removed this way; `xmpGps` reports it so the caller can re-encode instead.
// Pure function, no imports.

const ascii = (b: Uint8Array, s: number, e: number) => String.fromCharCode(...b.slice(s, e));

export function stripJpegGpsInBrowser(input: Uint8Array): { bytes: Uint8Array; gpsFound: boolean; xmpGps: boolean } {
  const b = input.slice();
  let gpsFound = false; let xmpGps = false;
  if (!(b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) return { bytes: b, gpsFound, xmpGps };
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
        if (u16(e) === 0x8825) {
          const gps = t + u32(e + 8); const cnt = u16(gps);
          b.fill(0, gps, gps + 2 + cnt * 12 + 4);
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
