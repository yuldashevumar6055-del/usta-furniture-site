import Link from "next/link";
import type { Locale } from "@/lib/content";
import type { SiteCategory, SiteProject } from "@/lib/site-data";
import { siteBase } from "@/lib/site-path";
import { SiteImage } from "./site-image";

export function ProjectCard({ project, categories, locale, handle }: { project: SiteProject; categories: SiteCategory[]; locale: Locale; handle?: string }) {
  const category = categories.find((item) => item.id === project.category);
  const photo = project.photos[0];
  const sizes = "(max-width: 760px) 50vw, (max-width: 1020px) 50vw, 33vw";
  return (
    <Link href={`${siteBase(locale, handle)}/projects/${project.slug}`} className="project-card">
      <div className="project-image">
        {/* Same frame for every card: the whole photo is shown (never cropped or stretched);
            the empty space around it is filled with a blurred copy of the same photo (same URL, downloaded once). */}
        {photo && <SiteImage className="project-photo-fill" photo={photo} alt="" decorative fill sizes={sizes} />}
        {photo && <SiteImage className="project-photo" photo={photo} alt={photo.alt[locale]} fill sizes={sizes} />}
      </div>
      <div className="project-card-copy">
        <h3>{project.title[locale]}</h3>
        {category && <p>{category.short[locale]}</p>}
      </div>
    </Link>
  );
}
