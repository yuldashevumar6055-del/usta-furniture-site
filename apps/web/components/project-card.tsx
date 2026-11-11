import Image from "next/image";
import Link from "next/link";
import { categories, copy, type Locale, type Project } from "@/lib/content";

export function ProjectCard({ project, locale }: { project: Project; locale: Locale }) {
  const t = copy[locale];
  const category = categories.find((item) => item.id === project.category)!;
  const photo = project.photos[0];
  return (
    <Link href={`/${locale}/projects/${project.slug}`} className="project-card">
      <div className="project-image">
        <Image className="project-photo" src={photo.src} alt={photo.alt[locale]} fill sizes="(max-width: 760px) 50vw, (max-width: 1020px) 50vw, 33vw" />
        <span className="concept-tag">{t.demoTag}</span>
      </div>
      <div className="project-card-copy">
        <h3>{project.title[locale]}</h3>
        <p>{category.short[locale]}</p>
      </div>
    </Link>
  );
}
