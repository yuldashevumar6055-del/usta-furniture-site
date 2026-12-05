"use client";

import { useMemo, useState } from "react";
import { copy, type Locale } from "@/lib/content";
import type { SiteCategory, SiteProject } from "@/lib/site-data";
import { ProjectCard } from "./project-card";

export function ProjectFilter({ locale, projects, categories, initialCategory = "all", handle }: { locale: Locale; projects: SiteProject[]; categories: SiteCategory[]; initialCategory?: string; handle?: string }) {
  const [active, setActive] = useState<string>(initialCategory);
  const t = copy[locale];
  const visible = useMemo(() => active === "all" ? projects : projects.filter((project) => project.category === active), [active, projects]);
  if (!projects.length) return <p className="catalog-lead">{t.noProjects}</p>;
  return (
    <>
      <div className="filter-bar" role="group" aria-label={t.filterAll}>
        <button type="button" aria-pressed={active === "all"} className={active === "all" ? "filter-button filter-all is-active" : "filter-button filter-all"} onClick={() => setActive("all")}>
          {t.filterAll}<small>{projects.length}</small>
        </button>
        {categories.map((category) => (
          <button key={category.id} type="button" aria-pressed={active === category.id} className={active === category.id ? "filter-button is-active" : "filter-button"} onClick={() => setActive(category.id)}>
            {category.title[locale]}<small>{projects.filter((project) => project.category === category.id).length}</small>
          </button>
        ))}
      </div>
      <div className="project-grid">
        {visible.map((project) => <ProjectCard key={project.id} project={project} categories={categories} locale={locale} handle={handle} />)}
      </div>
    </>
  );
}
