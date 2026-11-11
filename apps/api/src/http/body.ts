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
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new HttpInputError(413, "too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (declared !== null && total !== Number(declared)) throw new HttpInputError(400, "bad_request");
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
