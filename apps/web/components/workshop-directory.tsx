"use client";

// The list of all workshops with a search box: by name or city, as the visitor types. Each card leads to that
// workshop's own page; the workshops are never mixed into one feed.
import Link from "next/link";
import { useMemo, useState } from "react";
import type { WorkshopCard } from "@/lib/site-data";
import { SiteImage } from "./site-image";

export interface DirectoryTexts { search: string; searchHint: string; works: string; empty: string; nothingFound: string }

const SIZES = "(max-width: 760px) 50vw, (max-width: 1020px) 50vw, 33vw";
const plain = (s: string) => s.toLowerCase().replace(/[‘’ʻʼ'`]/g, "").trim();

export function WorkshopDirectory({ workshops, t }: { workshops: (WorkshopCard & { href: string })[]; t: DirectoryTexts }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = plain(query);
    return q ? workshops.filter((w) => plain(`${w.name} ${w.location} ${w.handle}`).includes(q)) : workshops;
  }, [query, workshops]);
  if (!workshops.length) return <p className="catalog-lead">{t.empty}</p>;
  return (
    <>
      <label className="directory-search">
        <span>{t.search}</span>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.searchHint} autoComplete="off" />
      </label>
      {shown.length ? (
        <div className="project-grid">
          {shown.map((w) => (
            <Link key={w.handle} href={w.href} className="project-card">
              <div className="project-image">
                {w.cover && <SiteImage className="project-photo-fill" photo={w.cover} alt="" decorative fill sizes={SIZES} />}
                {w.cover && <SiteImage className="project-photo" photo={w.cover} alt={w.name} fill sizes={SIZES} />}
              </div>
              <div className="project-card-copy">
                <h3>{w.name}</h3>
                <p>{w.location ? `${w.location} · ` : ""}{w.works} {t.works}</p>
              </div>
            </Link>
          ))}
        </div>
      ) : <p className="catalog-lead">{t.nothingFound}</p>}
    </>
  );
}
