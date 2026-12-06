// The animated home page of one site: the main site (no handle) or a workshop profile (/w/name). The pages in app/ only
// check the address and render this, so both kinds of site always look and behave the same way.
import "@/components/fonts/classic";
import "@/components/fonts/extra";
import "@/app/[locale]/home.css";
import { Experience, type HomeData, type HomePhoto, type HomeWork } from "@/components/home/experience";
import { homeCopy } from "@/components/home/texts";
import { MobileContactBar } from "@/components/mobile-contact-bar";
import { getContactLinks, siteCopy, type Locale } from "@/lib/content";
import { fontVars } from "@/lib/fonts";
import { getBrand } from "@/lib/site-brand";
import { apiBase, getSiteData, heroPhotoOf, type SitePhoto, type SiteProject } from "@/lib/site-data";
import { PROFILE_LOCALES, siteBase } from "@/lib/site-path";

const ratioOf = (photo: SitePhoto) => (photo.width && photo.height ? `${photo.width} / ${photo.height}` : "4 / 3");
// Built-in photos are 2000 px originals; the home page asks the image optimizer (as the project pages do) for the size it needs.
const WIDTHS = [384, 640, 750, 1080, 1920];
const srcSetOf = (photo: SitePhoto) => photo.srcSet ?? (photo.src.startsWith("/") ? WIDTHS.map((w) => `/_next/image?url=${encodeURIComponent(photo.src)}&w=${w}&q=72 ${w}w`).join(", ") : undefined);
const toPhoto = (photo: SitePhoto, locale: Locale): HomePhoto => ({ src: photo.src, srcSet: srcSetOf(photo), alt: photo.alt[locale], ratio: ratioOf(photo) });
const coverOf = (project: SiteProject) => project.photos[0];

export async function HomeView({ locale, handle }: { locale: Locale; handle?: string }) {
  const site = await getSiteData(handle);
  const { projects, categories } = site;
  const base = siteBase(locale, handle);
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
    href: `${base}/projects/${p.slug}`,
  }));

  // Process pictures and the big "about" picture: covers of the works that are not already shown above.
  const used = new Set(featured.map((p) => p.id));
  const rest = [...withPhoto.filter((p) => !used.has(p.id)), ...withPhoto.filter((p) => used.has(p.id))];
  const pic = (p: SiteProject): HomePhoto => ({ ...toPhoto(coverOf(p), locale), alt: p.title[locale] });
  const craft = rest.slice(0, 4).map(pic);
  const aboutPhoto = rest[4] ? pic(rest[4]) : rest[0] ? pic(rest[0]) : null;

  const brand = await getBrand(handle);
  const links = getContactLinks(brand.contacts);
  const top = heroPhotoOf(site);
  const data: HomeData = {
    logo: brand.logo, night: brand.colors.home.night, texts: homeCopy(locale, brand), copy: siteCopy(locale, brand),
    works, aboutPhoto, craft,
    contacts: { phone: links.phone, phoneLabel: links.phoneLabel, telegram: links.telegram, telegramLabel: links.telegramLabel, whatsapp: links.whatsapp },
    // "Photo" with no work on the site yet would be an empty dark screen: the 3D show is used until there is one.
    hero: top ? brand.hero ?? "3d" : "3d",
    heroPhoto: top ? toPhoto(top, locale) : null,
    base,
    ...(handle ? { inquiryUrl: `${apiBase()}/api/public/inquiries?workshop=${handle}`, languages: [...PROFILE_LOCALES] } : {}),
  };
  return (
    <>
      <div style={fontVars(brand.font)}>
        <Experience key={locale} locale={locale} data={data} />
      </div>
      <MobileContactBar locale={locale} handle={handle} />
    </>
  );
}
