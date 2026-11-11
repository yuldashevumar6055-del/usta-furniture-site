"use client";

import { useMemo, useState } from "react";
import { categories, copy, type CategoryId, type Locale, type Project } from "@/lib/content";
import { ProjectCard } from "./project-card";

export function ProjectFilter({ locale, projects, initialCategory = "all" }: { locale: Locale; projects: Project[]; initialCategory?: CategoryId | "all" }) {
  const [active, setActive] = useState<CategoryId | "all">(initialCategory);
  const t = copy[locale];
  const visible = useMemo(() => active === "all" ? projects : projects.filter((project) => project.category === active), [active, projects]);
  return (
    <>
      <div className="filter-bar" role="group" aria-label={t.filterAll}>
        <button type="button" aria-pressed={active === "all"} className={active === "all" ? "filter-button is-active" : "filter-button"} onClick={() => setActive("all")}>{t.filterAll}</button>
        {categories.map((category) => (
          <button key={category.id} type="button" aria-pressed={active === category.id} className={active === category.id ? "filter-button is-active" : "filter-button"} onClick={() => setActive(category.id)}>
            {category.title[locale]}
          </button>
        ))}
      </div>
      <div className="project-grid">
        {visible.map((project) => <ProjectCard key={project.id} project={project} locale={locale} />)}
      </div>
    </>
  );
}
