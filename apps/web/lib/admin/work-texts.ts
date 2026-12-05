// Texts of a work, written "in one message": the owner may fill in only one language. Pure function, no imports
// (also run by the Node tests in tests/unit/admin-ui.test.ts).

export type WorkTexts = { uz: { title: string; description: string }; ru: { title: string; description: string } };

/** An empty field takes the other language's text, an empty description takes the title, so the work is complete in
 * both languages the site needs. `first` is the language the owner writes in (it wins when both are filled). */
export function completeTexts(texts: WorkTexts, first: "uz" | "ru"): WorkTexts {
  const second = first === "uz" ? "ru" : "uz";
  const a = { title: texts[first].title.trim(), description: texts[first].description.trim() };
  const b = { title: texts[second].title.trim(), description: texts[second].description.trim() };
  const title1 = a.title || b.title, title2 = b.title || a.title;
  const desc1 = a.description || b.description || title1, desc2 = b.description || a.description || title2;
  return { [first]: { title: title1, description: desc1 }, [second]: { title: title2, description: desc2 } } as WorkTexts;
}
