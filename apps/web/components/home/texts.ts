// Wording of the animated home page, in every site language. Facts about the workshop (founded 1999, 2000+ projects)
// live here in one place. Words shared with the rest of the site (contact labels, form fields) come from lib/content.ts.
import type { Locale } from "@/lib/content";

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

export const homeTexts: Record<Locale, HomeTexts> = {
  ru: {
    heroLine1: "Мебель начинается",
    heroLine2: "с детали",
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
    aboutSide: "USTA — мебельная мастерская. Мы делаем мебель по индивидуальным размерам: от первого эскиза до установки. Без каталогов и типовых модулей.",
    stats: { since: "с 1999", sinceText: "года делаем мебель", projects: "2000+", projectsText: "выполненных проектов" },
    reasons: ["Премиальное качество: тщательная отделка и надёжные материалы", "Индивидуальный дизайн: проект с учётом размеров и вашего пространства", "Поддержка на каждом этапе: остаёмся на связи на протяжении проекта"],
    worksLabel: "Выбор мастерской",
    worksTitle: "Снято на объектах,",
    worksTitleEm: "после установки",
    craftLabel: "Как работаем",
    craftTitle: "От идеи",
    craftTitleEm: "до готовой мебели",
    craftSteps: [
      "Приезжаем, измеряем помещение и обсуждаем, как вы им пользуетесь.",
      "Рисуем мебель в размерах, подбираем материалы и фурнитуру.",
      "Изготавливаем мебель в своей мастерской.",
      "Привозим, собираем и выставляем всё по уровню.",
    ],
    contactLabel: "Следующий шаг",
    contactTitleEm: "пространства.",
    formNote: "Сообщение откроется в выбранном приложении; оно не отправляется автоматически.",
    formRequired: "Заполните все поля.",
    top: "Наверх",
    menu: "Основная навигация",
  },
  uz: {
    heroLine1: "Mebel",
    heroLine2: "detaldan boshlanadi",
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
    aboutSide: "USTA — mebel ustaxonasi. Biz mebelni individual o‘lchamlar bo‘yicha tayyorlaymiz: birinchi eskizdan o‘rnatishgacha. Katalog va tayyor modullarsiz.",
    stats: { since: "1999 yildan", sinceText: "mebel tayyorlaymiz", projects: "2000+", projectsText: "bajarilgan loyiha" },
    reasons: ["Premium sifat: puxta ishlov va ishonchli materiallar", "Individual dizayn: o‘lcham va makoningizga mos loyiha", "Har bir bosqichda yordam: loyiha davomida doim aloqadamiz"],
    worksLabel: "Ustaxona tanlovi",
    worksTitle: "Obyektlarda olingan,",
    worksTitleEm: "o‘rnatilgandan so‘ng",
    craftLabel: "Jarayon",
    craftTitle: "G‘oyadan",
    craftTitleEm: "tayyor mebelgacha",
    craftSteps: [
      "Borib, xonani o‘lchaymiz va undan qanday foydalanishingizni muhokama qilamiz.",
      "Mebelni o‘lchamlari bilan chizamiz, material va furnitura tanlaymiz.",
      "Mebelni o‘z ustaxonamizda tayyorlaymiz.",
      "Olib kelamiz, yig‘amiz va hamma narsani sathga to‘g‘rilaymiz.",
    ],
    contactLabel: "Keyingi qadam",
    contactTitleEm: "makoningizdan.",
    formNote: "Xabar tanlangan aloqa ilovasida ochiladi; hech narsa avtomatik yuborilmaydi.",
    formRequired: "Barcha maydonlarni to‘ldiring.",
    top: "Yuqoriga",
    menu: "Asosiy navigatsiya",
  },
  en: {
    heroLine1: "Furniture",
    heroLine2: "starts with a detail",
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
    aboutSide: "USTA is a furniture workshop. We make furniture to your exact measurements, from the first sketch to installation. No catalogues, no standard modules.",
    stats: { since: "since 1999", sinceText: "making furniture", projects: "2000+", projectsText: "projects completed" },
    reasons: ["Premium quality: careful finishing and reliable materials", "Custom design: a project made for your measurements and space", "Support at every stage: we stay in touch throughout the project"],
    worksLabel: "Workshop picks",
    worksTitle: "Photographed on site,",
    worksTitleEm: "after installation",
    craftLabel: "How we work",
    craftTitle: "From idea",
    craftTitleEm: "to finished furniture",
    craftSteps: [
      "We come, measure the room and talk about how you use it.",
      "We draw the furniture to size and choose materials and hardware.",
      "We make the furniture in our own workshop.",
      "We deliver, assemble and level everything.",
    ],
    contactLabel: "Next step",
    contactTitleEm: "your space.",
    formNote: "The message opens in the app you choose; nothing is sent automatically.",
    formRequired: "Please fill in all fields.",
    top: "Back to top",
    menu: "Main navigation",
  },
  ar: {
    heroLine1: "الأثاث",
    heroLine2: "يبدأ من التفاصيل",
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
    aboutSide: "أوستا ورشة أثاث. نصنع الأثاث على مقاساتك تماماً: من الرسم الأول حتى التركيب. بلا كتالوجات ولا وحدات جاهزة.",
    stats: { since: "منذ 1999", sinceText: "نصنع الأثاث", projects: "+2000", projectsText: "مشروع منجز" },
    reasons: ["جودة عالية: تشطيب دقيق ومواد موثوقة", "تصميم خاص: مشروع يناسب مقاساتك ومساحتك", "دعم في كل مرحلة: نبقى على تواصل طوال المشروع"],
    worksLabel: "مختارات الورشة",
    worksTitle: "صُوّرت في المواقع،",
    worksTitleEm: "بعد التركيب",
    craftLabel: "طريقة عملنا",
    craftTitle: "من الفكرة",
    craftTitleEm: "إلى الأثاث الجاهز",
    craftSteps: [
      "نأتي إليك، ونقيس الغرفة، ونتحدث عن طريقة استخدامك لها.",
      "نرسم الأثاث بمقاساته، ونختار المواد والإكسسوارات.",
      "نصنع الأثاث في ورشتنا الخاصة.",
      "نوصله ونركّبه ونضبط استواء كل شيء.",
    ],
    contactLabel: "الخطوة التالية",
    contactTitleEm: "مساحتك.",
    formNote: "ستُفتح الرسالة في التطبيق الذي تختاره؛ لا يُرسل أي شيء تلقائياً.",
    formRequired: "يرجى ملء جميع الحقول.",
    top: "إلى الأعلى",
    menu: "التنقل الرئيسي",
  },
};
