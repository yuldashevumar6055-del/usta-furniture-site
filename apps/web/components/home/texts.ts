// Wording of the animated home page, in every site language. The workshop's own texts and facts come from
// brand/brand.json. Words shared with the rest of the site (contact labels, form fields) come from lib/content.ts.
import type { Locale } from "@/lib/content";
import { brandTexts } from "../../lib/brand.ts";

export interface HomeTexts {
  heroLine1: string;
  heroLine2: string;
  rulerLabel: string;
  /** Captions of the pieces in the 3D show, in the order of MODELS in models.ts. */
  pieces: { name: string }[];
  seeWorks: string;
  discuss: string;
  mm: string;
  nav: { about: string; works: string; craft: string };
  aboutLabel: string;
  aboutSide: string;
  stats: { since: string; sinceText: string; projects: string; projectsText: string };
  reasons: string[];
  worksLabel: string;
  worksTitle: string;
  worksTitleEm: string;
  craftLabel: string;
  craftTitle: string;
  craftTitleEm: string;
  craftSteps: string[];
  contactLabel: string;
  contactTitleEm: string;
  formNote: string;
  formRequired: string;
  top: string;
  menu: string;
}

const ownTexts = (locale: Locale) => {
  const t = brandTexts(locale);
  return {
    heroLine1: t.heroLine1, heroLine2: t.heroLine2, aboutSide: t.aboutText,
    stats: { since: t.yearsValue, sinceText: t.yearsLabel, projects: t.projectsValue, projectsText: t.projectsLabel },
    reasons: t.reasons, worksTitle: t.worksTitle, worksTitleEm: t.worksTitleEm, craftSteps: t.steps.map((s) => s.text),
  };
};

export const homeTexts: Record<Locale, HomeTexts> = {
  ru: {
    ...ownTexts("ru"),
    rulerLabel: "Сборка",
    pieces: [
      { name: "Комод" },
      { name: "Шкаф" },
      { name: "Стол и стулья" },
      { name: "Диван и торшер" },
      { name: "Настенные полки" },
      { name: "Свет и зелень" },
    ],
    seeWorks: "Смотреть работы",
    discuss: "Обсудить проект",
    mm: "мм",
    nav: { about: "О нас", works: "Проекты", craft: "Как работаем" },
    aboutLabel: "Мастерская",
    worksLabel: "Выбор мастерской",
    craftLabel: "Как работаем",
    craftTitle: "От идеи",
    craftTitleEm: "до готовой мебели",
    contactLabel: "Следующий шаг",
    contactTitleEm: "пространства.",
    formNote: "Сообщение откроется в выбранном приложении; оно не отправляется автоматически.",
    formRequired: "Заполните все поля.",
    top: "Наверх",
    menu: "Основная навигация",
  },
  uz: {
    ...ownTexts("uz"),
    rulerLabel: "Yig‘ish",
    pieces: [
      { name: "Komod" },
      { name: "Shkaf" },
      { name: "Stol va stullar" },
      { name: "Divan va torsher" },
      { name: "Devor javonlari" },
      { name: "Yorug‘lik va gul" },
    ],
    seeWorks: "Loyihalarni ko‘rish",
    discuss: "Loyihani muhokama qilish",
    mm: "mm",
    nav: { about: "Biz haqimizda", works: "Loyihalar", craft: "Jarayon" },
    aboutLabel: "Ustaxona haqida",
    worksLabel: "Ustaxona tanlovi",
    craftLabel: "Jarayon",
    craftTitle: "G‘oyadan",
    craftTitleEm: "tayyor mebelgacha",
    contactLabel: "Keyingi qadam",
    contactTitleEm: "makoningizdan.",
    formNote: "Xabar tanlangan aloqa ilovasida ochiladi; hech narsa avtomatik yuborilmaydi.",
    formRequired: "Barcha maydonlarni to‘ldiring.",
    top: "Yuqoriga",
    menu: "Asosiy navigatsiya",
  },
  en: {
    ...ownTexts("en"),
    rulerLabel: "Assembly",
    pieces: [
      { name: "Sideboard" },
      { name: "Wardrobe" },
      { name: "Table and chairs" },
      { name: "Sofa and lamp" },
      { name: "Wall shelves" },
      { name: "Light and greenery" },
    ],
    seeWorks: "View projects",
    discuss: "Discuss a project",
    mm: "mm",
    nav: { about: "About us", works: "Projects", craft: "How we work" },
    aboutLabel: "The workshop",
    worksLabel: "Workshop picks",
    craftLabel: "How we work",
    craftTitle: "From idea",
    craftTitleEm: "to finished furniture",
    contactLabel: "Next step",
    contactTitleEm: "your space.",
    formNote: "The message opens in the app you choose; nothing is sent automatically.",
    formRequired: "Please fill in all fields.",
    top: "Back to top",
    menu: "Main navigation",
  },
  ar: {
    ...ownTexts("ar"),
    rulerLabel: "التجميع",
    pieces: [
      { name: "كومود" },
      { name: "خزانة ملابس" },
      { name: "طاولة وكراسي" },
      { name: "أريكة ومصباح" },
      { name: "رفوف جدارية" },
      { name: "ضوء ونباتات" },
    ],
    seeWorks: "مشاهدة المشاريع",
    discuss: "ناقش مشروعك",
    mm: "مم",
    nav: { about: "من نحن", works: "المشاريع", craft: "طريقة عملنا" },
    aboutLabel: "عن الورشة",
    worksLabel: "مختارات الورشة",
    craftLabel: "طريقة عملنا",
    craftTitle: "من الفكرة",
    craftTitleEm: "إلى الأثاث الجاهز",
    contactLabel: "الخطوة التالية",
    contactTitleEm: "مساحتك.",
    formNote: "ستُفتح الرسالة في التطبيق الذي تختاره؛ لا يُرسل أي شيء تلقائياً.",
    formRequired: "يرجى ملء جميع الحقول.",
    top: "إلى الأعلى",
    menu: "التنقل الرئيسي",
  },
};
