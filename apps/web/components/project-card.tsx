import Image from "next/image";
import Link from "next/link";
import { categories, type Locale, type Project } from "@/lib/content";

export function ProjectCard({ project, locale }: { project: Project; locale: Locale }) {
  const category = categories.find((item) => item.id === project.category)!;
  const photo = project.photos[0];
  const sizes = "(max-width: 760px) 50vw, (max-width: 1020px) 50vw, 33vw";
  return (
    <Link href={`/${locale}/projects/${project.slug}`} className="project-card">
      <div className="project-image">
        {/* Same frame for every card: the whole photo is shown (never cropped or stretched);
            the empty space around it is filled with a blurred copy of the same photo (same URL, downloaded once). */}
        <Image className="project-photo-fill" src={photo.src} alt="" aria-hidden="true" fill sizes={sizes} />
        <Image className="project-photo" src={photo.src} alt={photo.alt[locale]} fill sizes={sizes} />
      </div>
      <div className="project-card-copy">
        <h3>{project.title[locale]}</h3>
        <p>{category.short[locale]}</p>
      </div>
    </Link>
  );
}
