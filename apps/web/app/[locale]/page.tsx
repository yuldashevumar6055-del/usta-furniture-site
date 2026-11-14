import { notFound } from "next/navigation";
import { Cormorant_Garamond, JetBrains_Mono, Manrope } from "next/font/google";
import { Experience, type HomeCategory, type HomeData, type HomePhoto, type HomeWork } from "@/components/home/experience";
import { getContactLinks, type Locale } from "@/lib/content";
import { getSiteData, type SitePhoto, type SiteProject } from "@/lib/site-data";
import "./home.css";

// Re-check the works from the admin panel every 60 s (Next.js needs a literal here; same value as REVALIDATE_SECONDS).
export const revalidate = 60;

const display = Cormorant_Garamond({ subsets: ["latin", "cyrillic"], weight: ["300", "400", "500"], style: ["normal", "italic"], variable: "--px-display", display: "swap" });
const body = Manrope({ subsets: ["latin", "cyrillic"], weight: ["400", "500", "600"], variable: "--px-body", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin", "cyrillic"], weight: ["400"], variable: "--px-mono", display: "swap" });

const ratioOf = (photo: SitePhoto) => (photo.width && photo.height ? `${photo.width} / ${photo.height}` : "4 / 3");
const toPhoto = (photo: SitePhoto, locale: Locale): HomePhoto => ({ src: photo.src, srcSet: photo.srcSet, alt: photo.alt[locale], ratio: ratioOf(photo) });
const coverOf = (project: SiteProject) => project.photos[0];

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  if (rawLocale !== "uz" && rawLocale !== "ru") notFound();
  const locale: Locale = rawLocale;
  const { projects, categories } = await getSiteData();
  const withPhoto = projects.filter((p) => coverOf(p));

  // Works marked "show on the home page"; if none are marked yet, the newest ones.
  const marked = withPhoto.filter((p) => p.featured);
  const featured = (marked.length ? marked : withPhoto).slice(0, 4);
  const categoryTitle = (id: string) => categories.find((c) => c.id === id)?.short[locale] ?? "";
  const works: HomeWork[] = featured.map((p) => ({
    ...toPhoto(coverOf(p), locale),
    alt: p.title[locale],
    title: p.title[locale],
    kind: categoryTitle(p.category),
    href: `/${locale}/projects/${p.slug}`,
  }));

  // Category cards: the cover of the newest work in each category.
  const cats: HomeCategory[] = categories.flatMap((category) => {
    const cover = withPhoto.find((p) => p.category === category.id);
    return cover ? [{ ...toPhoto(coverOf(cover), locale), alt: category.title[locale], title: category.title[locale], href: `/${locale}/projects?category=${category.id}` }] : [];
  });

  // Process and gallery pictures: covers of the works that are not already shown above, then the rest if there are few.
  const used = new Set(featured.map((p) => p.id));
  const rest = [...withPhoto.filter((p) => !used.has(p.id)), ...withPhoto.filter((p) => used.has(p.id))];
  const pic = (p: SiteProject): HomePhoto => ({ ...toPhoto(coverOf(p), locale), alt: p.title[locale] });
  const craft = rest.slice(0, 4).map(pic);
  const galleryPool = rest.slice(4, 16).map(pic);
  const pool = galleryPool.length >= 6 ? galleryPool : rest.map(pic);
  const gallery: HomePhoto[][] = [[], [], []];
  pool.forEach((p, i) => gallery[i % 3].push(p));
  // The big picture in "about" is the first one of the first column.
  if (!gallery[0].length && rest[0]) gallery[0].push(pic(rest[0]));

  const links = getContactLinks();
  const data: HomeData = {
    works, categories: cats, craft, gallery,
    contacts: { phone: links.phone, phoneLabel: links.phoneLabel, telegram: links.telegram, telegramLabel: links.telegramLabel, whatsapp: links.whatsapp },
  };
  return (
    <div className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <Experience key={locale} locale={locale} data={data} />
    </div>
  );
}
