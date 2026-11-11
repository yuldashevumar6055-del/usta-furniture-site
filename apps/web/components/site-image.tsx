import Image from "next/image";
import type { CSSProperties } from "react";
import type { SitePhoto } from "@/lib/site-data";

const FILL: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%" };

/**
 * One photo of a work, from either source:
 *  - built-in photos (public/images/projects) go through next/image;
 *  - photos from the admin panel already exist in 480/960/1600 px without metadata, so a plain <img srcSet> lets the
 *    browser pick the right one (no second resize, no extra image-optimization cost).
 */
export function SiteImage({ photo, alt, className, sizes, fill = false, priority = false, decorative = false }: {
  photo: SitePhoto; alt: string; className?: string; sizes: string; fill?: boolean; priority?: boolean; decorative?: boolean;
}) {
  const hidden = decorative ? { "aria-hidden": true as const } : {};
  if (photo.srcSet) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img className={className} src={photo.src} srcSet={photo.srcSet} sizes={sizes} alt={decorative ? "" : alt}
        loading={priority ? "eager" : "lazy"} decoding="async" fetchPriority={priority ? "high" : undefined} style={fill ? FILL : undefined} {...hidden} />
    );
  }
  if (fill || !photo.width || !photo.height) {
    return <Image className={className} src={photo.src} alt={decorative ? "" : alt} fill sizes={sizes} priority={priority} {...hidden} />;
  }
  return <Image className={className} src={photo.src} alt={decorative ? "" : alt} width={photo.width} height={photo.height} sizes={sizes} priority={priority} {...hidden} />;
}
