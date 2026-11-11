// Web address (slug) for a new project, made from its Uzbek title. The admin never has to type or see it.
// Pure function, no imports (also run by the Node tests in tests/unit/admin-ui.test.ts).

const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu",
  я: "ya", қ: "q", ғ: "g", ҳ: "h", ў: "o",
};

/** "Oq oshxona" -> "oq-oshxona"; Uzbek apostrophes (o‘, g‘, ʻ) are dropped; Cyrillic is transliterated. Max 60 chars. */
export function slugFromTitle(title: string): string {
  const lower = title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  const latin = [...lower].map((ch) => CYRILLIC[ch] ?? ch).join("");
  const slug = latin
    .replace(/[ʻʼ‘’'`´]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "ish";
}

/** Candidates to try when a slug is already taken: "oq-oshxona", "oq-oshxona-2", "oq-oshxona-3", … */
export function slugCandidates(base: string, count = 20): string[] {
  return Array.from({ length: count }, (_, i) => (i === 0 ? base : `${base}-${i + 1}`));
}
