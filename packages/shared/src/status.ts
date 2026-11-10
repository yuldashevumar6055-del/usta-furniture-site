// The three SEPARATE statuses of an original photo. They must never be merged into one flag.
export const UPLOAD_STATUSES = ["pending", "uploading", "stored", "failed"] as const;
export const INTEGRITY_STATUSES = ["unverified", "transport_checked", "verified", "failed"] as const;
export const BACKUP_STATUSES = ["none", "copied", "verified", "failed"] as const;
export const INTEGRITY_METHODS = ["r2_put_sha256", "md5_parts_etag", "independent_sha256"] as const;

export type UploadStatus = (typeof UPLOAD_STATUSES)[number];
export type IntegrityStatus = (typeof INTEGRITY_STATUSES)[number];
export type BackupStatus = (typeof BACKUP_STATUSES)[number];
export type IntegrityMethod = (typeof INTEGRITY_METHODS)[number];
export type UploadKind = "single" | "multipart";

export class TransitionError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "TransitionError";
    this.code = code;
  }
}

export interface ImageState {
  kind: UploadKind;
  upload: UploadStatus;
  integrity: IntegrityStatus;
  method: IntegrityMethod | null;
  verifiedAt: string | null;
  backup: BackupStatus;
}

export type IntegrityEvent =
  | { type: "single_r2_verified"; at: string }
  | { type: "multipart_transport_ok"; at: string }
  | { type: "independent_sha256_ok"; at: string }
  | { type: "mismatch"; at: string; reason: string };

/**
 * Integrity rules:
 *  - single upload: R2 verified the SHA-256 on receipt AND the server re-checked checksum and size -> "verified".
 *  - multipart upload: R2 cannot verify a whole-file SHA-256, so the best a transport check can reach is
 *    "transport_checked". Only an independent SHA-256 re-hash may make it "verified".
 */
export function applyIntegrityEvent(s: ImageState, ev: IntegrityEvent): ImageState {
  if (s.upload !== "stored") {
    throw new TransitionError("not_stored", "Integrity can only change after the upload is stored");
  }
  switch (ev.type) {
    case "single_r2_verified":
      if (s.kind !== "single") throw new TransitionError("wrong_kind", "single_r2_verified applies to single uploads only");
      return { ...s, integrity: "verified", method: "r2_put_sha256", verifiedAt: ev.at };
    case "multipart_transport_ok":
      if (s.kind !== "multipart") throw new TransitionError("wrong_kind", "multipart_transport_ok applies to multipart uploads only");
      if (s.integrity === "verified") return s; // never downgrade
      return { ...s, integrity: "transport_checked", method: "md5_parts_etag", verifiedAt: null };
    case "independent_sha256_ok":
      return { ...s, integrity: "verified", method: "independent_sha256", verifiedAt: ev.at };
    case "mismatch":
      return { ...s, integrity: "failed", method: null, verifiedAt: null, backup: s.backup === "verified" ? "copied" : s.backup };
  }
}

export type BackupEvent = { type: "copied" } | { type: "copy_verified"; at: string } | { type: "copy_failed" };

export function applyBackupEvent(s: ImageState, ev: BackupEvent): ImageState {
  if (s.upload !== "stored") throw new TransitionError("not_stored", "Only stored originals can be backed up");
  switch (ev.type) {
    case "copied":
      return { ...s, backup: s.backup === "verified" ? "verified" : "copied" };
    case "copy_verified":
      // A backup can only be called verified against an original whose own integrity is proven.
      if (s.integrity !== "verified") throw new TransitionError("integrity_required", "Backup cannot be verified before the original is integrity-verified");
      return { ...s, backup: "verified" };
    case "copy_failed":
      return { ...s, backup: "failed" };
  }
}

const UPLOAD_NEXT: Record<UploadStatus, UploadStatus[]> = {
  pending: ["uploading", "failed"],
  uploading: ["stored", "failed", "uploading"],
  failed: ["uploading"],
  stored: [],
};
export function canTransitionUpload(from: UploadStatus, to: UploadStatus): boolean {
  return UPLOAD_NEXT[from].includes(to);
}

/** "Fully backed up" requires all three statuses to be good for every original. */
export function isFullyBackedUp(images: ImageState[]): boolean {
  return images.length > 0 && images.every((i) => i.upload === "stored" && i.integrity === "verified" && i.backup === "verified");
}
