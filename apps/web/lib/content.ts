import demoPhotoSources from "./demo-photo-sources.json";

export type Locale = "uz" | "ru";
export type CategoryId = "kitchens" | "storage" | "bedrooms" | "living" | "bathrooms" | "workspaces" | "hallways";

export interface Category {
  id: CategoryId;
  title: Record<Locale, string>;
  short: Record<Locale, string>;
}

export interface ProjectPhoto {
  id: string;
  file: string;
  title: string;
  author: string;
  sourceUrl: string;
  originalUrl: string;
  license: string;
  licenseUrl: string;
  src: string;
  alt: Record<Locale, string>;
}

export interface Project {
  id: string;
  slug: string;
  category: CategoryId;
  title: Record<Locale, string>;
  description: Record<Locale, string>;
  photos: ProjectPhoto[];
  featured?: boolean;
}

function demoPhoto(id: string, alt: Record<Locale, string>): ProjectPhoto {
  const source = demoPhotoSources.find((item) => item.id === id);
  if (!source) throw new Error(`Missing demo photo source metadata for ${id}`);
  return { ...source, src: `/images/demo/${source.file}`, alt };
}

export const categories: Category[] = [
  { id: "kitchens", title: { uz: "Oshxonalar", ru: "Кухни" }, short: { uz: "Oshxona", ru: "Кухня" } },
  { id: "storage", title: { uz: "Shkaflar", ru: "Шкафы" }, short: { uz: "Shkaf", ru: "Шкаф" } },
  { id: "bedrooms", title: { uz: "Yotoqxona", ru: "Спальни" }, short: { uz: "Yotoqxona", ru: "Спальня" } },
  { id: "living", title: { uz: "Mehmonxona", ru: "Гостиные" }, short: { uz: "Mehmonxona", ru: "Гостиная" } },
  { id: "bathrooms", title: { uz: "Hammomlar", ru: "Ванные" }, short: { uz: "Hammom", ru: "Ванная" } },
  { id: "workspaces", title: { uz: "Ish joylari", ru: "Рабочие зоны" }, short: { uz: "Ish joyi", ru: "Рабочая зона" } },
  { id: "hallways", title: { uz: "Dahliz", ru: "Прихожие" }, short: { uz: "Dahliz", ru: "Прихожая" } },
];

export const projects: Project[] = [
  {
    id: "kitchen-dining", slug: "light-oak-kitchen", category: "kitchens", featured: true,
    title: { uz: "Ovqatlanish zonali oshxona", ru: "Кухня с обеденной зоной" },
    description: { uz: "Oshxona mebeli va dumaloq stol bir makonda uyg‘unlashgan.", ru: "Кухонная мебель и круглый стол объединены в одном пространстве." },
    photos: [demoPhoto("7166645", { uz: "Oshxona mebeli va dumaloq ovqatlanish stoli", ru: "Кухонная мебель и круглый обеденный стол" })],
  },
  {
    id: "kitchen-counter", slug: "graphite-kitchen-island", category: "kitchens",
    title: { uz: "Yog‘och ohangli oshxona", ru: "Кухня с деревянными акцентами" },
    description: { uz: "Oshxona interyeri yog‘och fasadlar va to‘q rangli detallar bilan.", ru: "Кухонный интерьер с деревянными фасадами и тёмными деталями." },
    photos: [demoPhoto("7045356", { uz: "Yog‘och fasadli zamonaviy oshxona", ru: "Современная кухня с деревянными фасадами" })],
  },
  {
    id: "kitchen-wood-table", slug: "compact-corner-kitchen", category: "kitchens",
    title: { uz: "Yog‘och stol bilan oshxona", ru: "Кухня с деревянным столом" },
    description: { uz: "Yog‘och stol va sodda yoritish bilan zamonaviy oshxona ko‘rinishi.", ru: "Современный кухонный интерьер с деревянным столом и лаконичным освещением." },
    photos: [demoPhoto("7195739", { uz: "Yog‘och stolli zamonaviy oshxona", ru: "Современная кухня с деревянным столом" })],
  },
  {
    id: "open-closet", slug: "bedroom-wardrobe", category: "storage", featured: true,
    title: { uz: "Ochiq garderob", ru: "Открытая гардеробная" },
    description: { uz: "Yorug‘ va keng garderobda ochiq javonlar ko‘rinadi.", ru: "В светлой просторной гардеробной видны открытые системы хранения." },
    photos: [demoPhoto("7587738", { uz: "Yorug‘ ochiq javonli garderob", ru: "Светлая гардеробная с открытыми полками" })],
  },
  {
    id: "wardrobe-shoes", slug: "built-in-wardrobe", category: "storage",
    title: { uz: "Oyoq kiyimlar uchun saqlash", ru: "Хранение обуви в гардеробной" },
    description: { uz: "Ochiq shkaf ichida oyoq kiyimlarni tartibli joylashtirish.", ru: "Открытый шкаф с местом для аккуратного хранения обуви." },
    photos: [demoPhoto("19846384", { uz: "Ochiq garderobdagi oyoq kiyim javonlari", ru: "Полки для обуви в открытой гардеробной" })],
  },
  {
    id: "bedroom-window", slug: "bed-and-nightstands", category: "bedrooms",
    title: { uz: "Deraza yonidagi yotoqxona", ru: "Спальня у окна" },
    description: { uz: "Kulrang to‘shak jihozlari va deraza yonidagi sokin yorug‘lik.", ru: "Серый текстиль и мягкий свет у окна создают спокойную атмосферу." },
    photos: [demoPhoto("6903157", { uz: "Deraza yonidagi kulrang to‘shak jihozli yotoqxona", ru: "Спальня с серым текстилем у окна" })],
  },
  {
    id: "bedroom-lamps", slug: "bedroom-suite", category: "bedrooms",
    title: { uz: "Yumshoq yorug‘likdagi yotoqxona", ru: "Спальня с мягким светом" },
    description: { uz: "Yotoq atrofidagi chiroqlar xonaga iliq kayfiyat beradi.", ru: "Светильники у кровати добавляют интерьеру тёплое настроение." },
    photos: [demoPhoto("6956842", { uz: "Yotoq atrofida yoritgichlari bo‘lgan yotoqxona", ru: "Спальня с освещением у кровати" })],
  },
  {
    id: "living-room-soft", slug: "living-room-wall", category: "living", featured: true,
    title: { uz: "Yorug‘ mehmonxona", ru: "Гостиная в светлых оттенках" },
    description: { uz: "Katta deraza, yumshoq mebel va och ranglar bilan sokin makon.", ru: "Спокойное пространство с большим окном, мягкой мебелью и светлой палитрой." },
    photos: [demoPhoto("29012619", { uz: "Katta deraza yonidagi och rangli yumshoq mebel", ru: "Светлая мягкая мебель у большого окна" })],
  },
  {
    id: "living-room-tv", slug: "open-bookcase", category: "living",
    title: { uz: "Mehmonxona TV zonasi", ru: "ТВ-зона в гостиной" },
    description: { uz: "Devorga o‘rnatilgan televizor va divan bilan mehmonxona ko‘rinishi.", ru: "Гостиная с настенным телевизором и диваном." },
    photos: [demoPhoto("7546648", { uz: "Devorga o‘rnatilgan televizor va divanli xona", ru: "Гостиная с настенным телевизором и диваном" })],
  },
  {
    id: "workspace-books", slug: "desk-and-shelves", category: "workspaces",
    title: { uz: "Kitoblar bilan ish joyi", ru: "Рабочее место с книгами" },
    description: { uz: "Yog‘och oyoqli oq stol ustida kitoblar va noutbuk.", ru: "На белом столе с деревянными ножками расположены книги и ноутбук." },
    photos: [demoPhoto("36123565", { uz: "Kitoblar va noutbuk qo‘yilgan ish stoli", ru: "Рабочий стол с книгами и ноутбуком" })],
  },
  {
    id: "workspace-window", slug: "reception-counter", category: "workspaces",
    title: { uz: "Deraza yonidagi ish joyi", ru: "Рабочее место у окна" },
    description: { uz: "Yorug‘ deraza yonida joylashgan ixcham uy ofisi.", ru: "Компактное домашнее рабочее место у светлого окна." },
    photos: [demoPhoto("15062127", { uz: "Deraza yonidagi uy ofisi", ru: "Домашний кабинет у окна" })],
  },
  {
    id: "hallway-open", slug: "entryway-storage", category: "hallways",
    title: { uz: "Keng zamonaviy dahliz", ru: "Просторная современная прихожая" },
    description: { uz: "Ko‘zgu va zamonaviy mebel bilan bezatilgan dahliz.", ru: "Прихожая с зеркалом и современной мебелью." },
    photos: [demoPhoto("6934176", { uz: "Ko‘zgu va mebelli zamonaviy dahliz", ru: "Современная прихожая с зеркалом и мебелью" })],
  },
  {
    id: "bathroom-minimal", slug: "minimal-bathroom", category: "bathrooms",
    title: { uz: "Minimal uslubdagi hammom", ru: "Минималистичная ванная" },
    description: { uz: "Ko‘k plitkalar, shisha dush va oq rakovina bilan yorug‘ hammom.", ru: "Светлая ванная с голубой плиткой, стеклянной душевой и белой раковиной." },
    photos: [demoPhoto("12870169", { uz: "Ko‘k plitkali yorug‘ hammom", ru: "Светлая ванная с голубой плиткой" })],
  },
  {
    id: "bathroom-brick", slug: "brick-bathroom", category: "bathrooms",
    title: { uz: "G‘isht devorli hammom", ru: "Ванная с кирпичной стеной" },
    description: { uz: "G‘isht devori fonida vintage uslubidagi rakovina ko‘rinishi.", ru: "Винтажная раковина на фоне стены из кирпича." },
    photos: [demoPhoto("29887333", { uz: "G‘isht devori va rakovinaga ega hammom", ru: "Ванная с кирпичной стеной и раковиной" })],
  },
  {
    id: "hallway-apartment", slug: "modern-apartment-hallway", category: "hallways",
    title: { uz: "Zamonaviy kirish hududi", ru: "Современная входная зона" },
    description: { uz: "Qora eshik va sodda bezakli zamonaviy kirish hududi.", ru: "Современная входная зона с чёрной дверью и лаконичным декором." },
    photos: [demoPhoto("17240673", { uz: "Qora eshikli zamonaviy kirish hududi", ru: "Современная входная зона с чёрной дверью" })],
  },
  {
    id: "closet-white-cabinet", slug: "white-closet-cabinet", category: "storage",
    title: { uz: "Oq javonli garderob", ru: "Гардеробная с белыми шкафами" },
    description: { uz: "Oq javonlar va yorug‘ yoritish bilan garderob interyeri.", ru: "Интерьер гардеробной с белыми шкафами и ярким освещением." },
    photos: [demoPhoto("7587776", { uz: "Oq javonli va yorug‘ yoritilgan garderob", ru: "Гардеробная с белыми шкафами и ярким светом" })],
  },
  {
    id: "bedroom-chair", slug: "bedroom-with-chair", category: "bedrooms",
    title: { uz: "Kresloli yotoqxona", ru: "Спальня с креслом" },
    description: { uz: "Krovat va kreslo joylashgan sokin yotoqxona interyeri.", ru: "Спокойный интерьер спальни с кроватью и креслом." },
    photos: [demoPhoto("6782479", { uz: "Krovat va kresloli yotoqxona", ru: "Спальня с кроватью и креслом" })],
  },
  {
    id: "living-room-tv-sofa", slug: "living-room-sofa-tv", category: "living",
    title: { uz: "Divan va TV zonali mehmonxona", ru: "Гостиная с диваном и ТВ-зоной" },
    description: { uz: "Kulrang divan va devorga o‘rnatilgan televizor bilan mehmonxona.", ru: "Гостиная с серым диваном и телевизором на стене." },
    photos: [demoPhoto("6980724", { uz: "Kulrang divan va devordagi televizor", ru: "Серый диван и телевизор на стене" })],
  },
  {
    id: "workspace-wooden-table", slug: "wooden-desk-library", category: "workspaces",
    title: { uz: "Kitob javonli yog‘och stol", ru: "Деревянный стол и книжные полки" },
    description: { uz: "Kitob javonlari va chiroqli yog‘och ish stoli.", ru: "Деревянный рабочий стол с лампой и книжными полками." },
    photos: [demoPhoto("6265942", { uz: "Kitob javonlari oldidagi yog‘och stol va chiroq", ru: "Деревянный стол с лампой перед книжными полками" })],
  },
  {
    id: "hallway-mirror", slug: "hallway-with-mirror", category: "hallways",
    title: { uz: "Ko‘zguli kirish hududi", ru: "Прихожая с зеркалом" },
    description: { uz: "Olti burchakli ko‘zgu va mebel bilan bezatilgan zamonaviy yo‘lak.", ru: "Современный коридор с мебелью и шестиугольным зеркалом." },
    photos: [demoPhoto("7018377", { uz: "Olti burchakli ko‘zgu va mebelli yo‘lak", ru: "Коридор с шестиугольным зеркалом и мебелью" })],
  },
];

export const heroPhoto = projects[0].photos[0];

export const copy = {
  uz: {
    brand: "USTA",
    nav: { home: "Bosh sahifa", projects: "Loyihalar", categories: "Kategoriyalar", about: "Biz haqimizda", contact: "Bog‘lanish" },
    heroEyebrow: "Buyurtma asosida mebel · O‘zbekiston",
    heroTitle: "Makoningizga ilhom beruvchi mebel yaratamiz.",
    heroText: "Mukammal sifat. Sizga mos individual yechimlar.",
    viewProjects: "Loyihalarni ko‘rish", startProject: "Loyihani muhokama qilish",
    demoTag: "Namoyish surati · USTA ishi emas",
    demoNotice: "Namoyish loyihalari. Suratlar sayt ko‘rinishini namoyish qilish uchun ishlatilgan va USTA ishlarini anglatmaydi",
    photoSource: "Foto manbasi",
    introLabel: "Ustaxona haqida", introTitle: "Yaxshi mebel — kundalik hayotning bir qismi.",
    introText: "Biz har bir buyurtmani xona o‘lchami, foydalanish odatlari va siz tanlagan materiallardan boshlaymiz. Natija — makonga tabiiy singadigan mebel.",
    categoriesLabel: "Yo‘nalishlar", categoriesTitle: "Har bir xona uchun yechim",
    featuredLabel: "Tanlangan ishlar", featuredTitle: "So‘nggi loyihalar", allProjects: "Barcha loyihalar",
    whyLabel: "Nega Usta", whyTitle: "Ustalik mayda detallarda bilinadi.",
    reasons: [
      { title: "Premium sifat", text: "Puxta ishlov va ishonchli materiallar." },
      { title: "Individual dizayn", text: "O‘lcham va makoningizga mos loyiha." },
      { title: "Ish kafolati", text: "Tayyor mebelga e’tibor va mas’uliyat." },
      { title: "Doimiy aloqa", text: "Har bir bosqichda siz bilan birgamiz." },
    ],
    processLabel: "Jarayon", processTitle: "G‘oyadan tayyor mebelgacha",
    steps: ["Uchrashuv va o‘lchov", "Loyiha va material tanlash", "Ustaxonada tayyorlash", "Yetkazish va o‘rnatish"],
    contactLabel: "Keyingi qadam", contactTitle: "Sizning xonangizdan boshlaymiz.",
    contactText: "Qisqacha yozing — siz bilan bog‘lanib, loyiha tafsilotlarini muhokama qilamiz.",
    phone: "Telefon", telegram: "Telegram", whatsapp: "WhatsApp",
    contactMissing: "Aloqa ma’lumotlari egasi tomonidan kiritilmoqda.",
    formName: "Ismingiz", formPhone: "Telefon raqamingiz", formMessage: "Qanday mebel kerak?", formSend: "Xabar tayyorlash",
    formHint: "Xabar tanlangan aloqa ilovasida ochiladi; hech narsa avtomatik yuborilmaydi.",
    projectsTitle: "Loyihalar", projectsIntro: "Har bir makon uchun alohida o‘ylangan mebel yechimlari.",
    filterAll: "Barchasi", projectCount: "loyiha",
    details: "Loyiha haqida", category: "Yo‘nalish",
    related: "O‘xshash yo‘nalishlar", back: "Loyihalarga qaytish", projectCta: "Shunga o‘xshash buyurtma",
    notFound: "Loyiha topilmadi", notFoundText: "Ushbu loyiha mavjud emas yoki manzil o‘zgargan.",
    footerLine: "O‘lchov bilan yaratilgan. Uzoq xizmat qilish uchun tayyorlangan.",
    footerLocation: "O‘zbekiston",
  },
  ru: {
    brand: "USTA",
    nav: { home: "Главная", projects: "Проекты", categories: "Категории", about: "О нас", contact: "Контакты" },
    heroEyebrow: "Мебель на заказ · Узбекистан",
    heroTitle: "Создаём мебель, которая вдохновляет.",
    heroText: "Премиальный дизайн. Безупречное качество. Индивидуальные решения для вашего пространства.",
    viewProjects: "Посмотреть проекты", startProject: "Обсудить проект",
    demoTag: "Демо-фото · не работа USTA",
    demoNotice: "Демонстрационные проекты. Фотографии представлены для визуализации сайта и не являются портфолио USTA",
    photoSource: "Источник фото",
    introLabel: "О мастерской", introTitle: "Хорошая мебель — часть повседневной жизни.",
    introText: "Каждый заказ начинается с размеров помещения, ваших привычек и выбранных материалов. В результате мебель естественно становится частью пространства.",
    categoriesLabel: "Направления", categoriesTitle: "Решения для каждой комнаты",
    featuredLabel: "Выбор мастерской", featuredTitle: "Недавние проекты", allProjects: "Все проекты",
    whyLabel: "Почему Usta", whyTitle: "Мастерство заметно в деталях.",
    reasons: [
      { title: "Премиальное качество", text: "Тщательная отделка и надёжные материалы." },
      { title: "Индивидуальный дизайн", text: "Проект с учётом размеров и вашего пространства." },
      { title: "Гарантия на работу", text: "Внимание к каждой детали готовой мебели." },
      { title: "Поддержка на каждом этапе", text: "Остаёмся на связи на протяжении проекта." },
    ],
    processLabel: "Как работаем", processTitle: "От идеи до готовой мебели",
    steps: ["Встреча и замер", "Проект и выбор материалов", "Изготовление в мастерской", "Доставка и установка"],
    contactLabel: "Следующий шаг", contactTitle: "Начнём с вашего пространства.",
    contactText: "Расскажите о задаче — свяжемся с вами и обсудим детали проекта.",
    phone: "Телефон", telegram: "Telegram", whatsapp: "WhatsApp",
    contactMissing: "Контактные данные добавляются владельцем.",
    formName: "Ваше имя", formPhone: "Номер телефона", formMessage: "Какая мебель вам нужна?", formSend: "Подготовить сообщение",
    formHint: "Сообщение откроется в выбранном приложении; оно не отправляется автоматически.",
    projectsTitle: "Проекты", projectsIntro: "Мебельные решения, продуманные для каждого пространства.",
    filterAll: "Все", projectCount: "проектов",
    details: "О проекте", category: "Направление",
    related: "Похожие направления", back: "Назад к проектам", projectCta: "Обсудить похожий заказ",
    notFound: "Проект не найден", notFoundText: "Проекта нет или адрес изменился.",
    footerLine: "Создано по размерам. Сделано, чтобы служить долго.",
    footerLocation: "Узбекистан",
  },
} as const;

export function getContactLinks() {
  const phone = process.env.NEXT_PUBLIC_CONTACT_PHONE?.trim() ?? "";
  const telegram = process.env.NEXT_PUBLIC_TELEGRAM_URL?.trim() ?? "";
  const whatsapp = process.env.NEXT_PUBLIC_WHATSAPP_URL?.trim() ?? "";
  return {
    phone: phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : "",
    phoneLabel: phone,
    telegram: /^https:\/\/t\.me\/[A-Za-z0-9_]+$/.test(telegram) ? telegram : "",
    whatsapp: /^https:\/\/wa\.me\/\d+$/.test(whatsapp) ? whatsapp : "",
  };
}
