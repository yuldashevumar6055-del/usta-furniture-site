// Where a site's pages live: the main site at /uz, /uz/projects…; a workshop profile at /uz/w/name, /uz/w/name/projects…
// Every link inside a page is built from this, so a visitor of a profile never lands on another workshop's pages.
export const siteBase = (locale: string, handle?: string) => (handle ? `/${locale}/w/${handle}` : `/${locale}`);

/** Languages of workshop profiles: works are written in Uzbek and Russian, so English and Arabic visitors are sent to
 * the Russian page instead of a page with Russian texts under an English menu. */
export const PROFILE_LOCALES = ["uz", "ru"] as const;
export const isProfileLocale = (locale: string): locale is (typeof PROFILE_LOCALES)[number] => (PROFILE_LOCALES as readonly string[]).includes(locale);
