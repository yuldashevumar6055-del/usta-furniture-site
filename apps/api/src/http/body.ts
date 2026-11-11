export class HttpInputError extends Error {
  readonly status: 400 | 413 | 415;
  readonly code: string;

  constructor(status: 400 | 413 | 415, code: string) {
    super(code);
    this.name = "HttpInputError";
    this.status = status;
    this.code = code;
  }
}

async function readLimited(req: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = req.headers.get("content-length");
  if (declared !== null) {
    if (!/^\d+$/.test(declared)) throw new HttpInputError(400, "bad_request");
    const length = Number(declared);
    if (!Number.isSafeInteger(length)) throw new HttpInputError(400, "bad_request");
    if (length > maxBytes) throw new HttpInputError(413, "too_large");
  }

  if (!req.body) {
    if (declared !== null && Number(declared) !== 0) throw new HttpInputError(400, "bad_request");
    return new Uint8Array();
  }

  const reader = req.body.getReader();
  // With a declared length, write straight into one buffer of that size: a 25 MB photo then occupies 25 MB of the
  // Worker's 128 MB, not 50 MB (chunk list + final copy). Without one, fall back to collecting chunks.
  const expected = declared !== null ? Number(declared) : null;
  const direct = expected !== null ? new Uint8Array(expected) : null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.byteLength > maxBytes) {
        await reader.cancel();
        throw new HttpInputError(413, "too_large");
      }
      // More bytes than declared: stop storing but keep counting, so an oversized body still reports 413
      // and an undersized declaration reports 400 at the end (same results as before this optimisation).
      if (direct) { if (total + value.byteLength <= direct.length) direct.set(value, total); }
      else chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  if (declared !== null && total !== Number(declared)) throw new HttpInputError(400, "bad_request");
  if (direct) return direct;
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function readJsonObject(req: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const contentType = req.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") throw new HttpInputError(415, "unsupported_media_type");
  const bytes = await readLimited(req, maxBytes);
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new HttpInputError(400, "bad_request");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new HttpInputError(400, "bad_request");
  }
  return value as Record<string, unknown>;
}

export async function readBinaryBody(req: Request, maxBytes: number): Promise<Uint8Array> {
  return readLimited(req, maxBytes);
}
