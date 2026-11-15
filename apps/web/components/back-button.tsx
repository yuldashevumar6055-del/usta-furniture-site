import Link from "next/link";

/** A large, clearly visible "← back" button at the top of inner pages. The arrow is mirrored in Arabic (see globals.css). */
export function BackButton({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="back-button">
      <span className="back-button-arrow" aria-hidden="true">←</span>
      {label}
    </Link>
  );
}
