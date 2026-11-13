import photoSizes from "./project-photos.json" with { type: "json" };

export type Locale = "uz" | "ru";
export type CategoryId = "kitchens" | "storage" | "bedrooms" | "living" | "doors" | "stairs";

export interface Category {
  id: CategoryId;
  title: Record<Locale, string>;
  short: Record<Locale, string>;
}

export interface ProjectPhoto {
  id: string;
  src: string;
  width: number;
  height: number;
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

// Real workshop photos (phone originals are kept outside the repository). The public copies in
// /public/images/projects are re-encoded WebP (max 2000 px) with all metadata removed.
const sizes = photoSizes as Record<string, { width: number; height: number }>;

function photos(ids: string[], alt: Record<Locale, string>): ProjectPhoto[] {
  return ids.map((id, index) => {
    const size = sizes[id];
    if (!size) throw new Error(`Missing size for photo ${id}`);
    const suffix = index > 0 ? ` (${index + 1})` : "";
    return { id, src: `/images/projects/${id}.webp`, width: size.width, height: size.height, alt: { uz: alt.uz + suffix, ru: alt.ru + suffix } };
  });
}

export const categories: Category[] = [
  { id: "kitchens", title: { uz: "Oshxonalar", ru: "Кухни" }, short: { uz: "Oshxona", ru: "Кухня" } },
  { id: "storage", title: { uz: "Shkaflar", ru: "Шкафы" }, short: { uz: "Shkaf", ru: "Шкаф" } },
  { id: "bedrooms", title: { uz: "Yotoqxonalar", ru: "Спальни" }, short: { uz: "Yotoqxona", ru: "Спальня" } },
  { id: "living", title: { uz: "Mehmonxonalar", ru: "Гостиные" }, short: { uz: "Mehmonxona", ru: "Гостиная" } },
  { id: "doors", title: { uz: "Eshiklar", ru: "Двери" }, short: { uz: "Eshik", ru: "Двери" } },
  { id: "stairs", title: { uz: "Zinapoyalar", ru: "Лестницы" }, short: { uz: "Zinapoya", ru: "Лестница" } },
];

export const projects: Project[] = [
  {
    id: "living-room-wall-panels", slug: "living-room-wall-panels", category: "living", featured: true,
    title: { uz: "Devor panelli mehmonxona", ru: "Гостиная с настенными панелями" },
    description: { uz: "Mehmonxona devori yog‘och ohangli panellar, ikkita shisha vitrina va oq qolipli panellar bilan bezatilgan.", ru: "Стена гостиной оформлена панелями в тёплом древесном тоне, двумя стеклянными витринами и белыми панелями с молдингами." },
    photos: photos(["38866", "38867", "38868", "38865"], { uz: "Devor panellari va vitrinalari bor mehmonxona", ru: "Гостиная с настенными панелями и витринами" }),
  },
  {
    id: "tv-wall-marble", slug: "tv-wall-marble-pattern", category: "living", featured: true,
    title: { uz: "Marmar naqshli TV devori", ru: "ТВ-стена с мраморным узором" },
    description: { uz: "Qora marmar naqshli markaziy panel, oq qolipli panellar va devorga osilgan oq tumba.", ru: "Центральная панель с чёрным мраморным узором, белые панели с молдингами и подвесная белая тумба." },
    photos: photos(["38864", "38859", "38863", "38862", "38861", "38860", "38858", "38857"], { uz: "Marmar naqshli panel va osma tumbali TV devori", ru: "ТВ-стена с мраморной панелью и подвесной тумбой" }),
  },
  {
    id: "staircase-black-gold", slug: "staircase-black-gold-railing", category: "stairs", featured: true,
    title: { uz: "Qora-oltin rangli panjarali zinapoya", ru: "Лестница с чёрно-золотыми перилами" },
    description: { uz: "Ikki rangli pog‘onali zinapoya, qora tayanchlar va oltin rangli bezakli panjara.", ru: "Лестница с двухцветными ступенями, чёрными столбами и декоративным ограждением золотого цвета." },
    photos: photos(["38873", "38874", "38882"], { uz: "Qora-oltin rangli panjarali zinapoya", ru: "Лестница с чёрно-золотыми перилами" }),
  },
  {
    id: "large-living-room", slug: "large-living-room", category: "living",
    title: { uz: "Keng mehmonxona", ru: "Просторная гостиная" },
    description: { uz: "Keng mehmonxona: devor bo‘ylab shisha eshikli shkaf, TV zonasi va oq devor panellari.", ru: "Просторная гостиная: шкаф со стеклянными дверцами вдоль стены, ТВ-зона и белые стеновые панели." },
    photos: photos(["38875", "38878", "38877", "38876"], { uz: "Shisha shkaf va TV zonali keng mehmonxona", ru: "Просторная гостиная со стеклянным шкафом и ТВ-зоной" }),
  },
  {
    id: "tv-zone-living", slug: "living-room-tv-zone", category: "living",
    title: { uz: "TV zonali mehmonxona", ru: "Гостиная с ТВ-зоной" },
    description: { uz: "Marmar naqshli TV paneli, osma tumba va oq qolipli devor panellari.", ru: "ТВ-панель с мраморным узором, подвесная тумба и белые стеновые панели с молдингами." },
    photos: photos(["38870"], { uz: "Marmar naqshli TV paneli va osma tumba", ru: "ТВ-панель с мраморным узором и подвесной тумбой" }),
  },
  {
    id: "living-room-sideboard", slug: "living-room-sideboard-showcase", category: "living",
    title: { uz: "Vitrinali komod", ru: "Комод с витриной" },
    description: { uz: "Oltin rangli hoshiyali uzun komod, shisha vitrina va to‘q rangli ikki tavaqali eshik.", ru: "Длинный комод с золотистой окантовкой, стеклянная витрина и тёмная двустворчатая дверь." },
    photos: photos(["38840"], { uz: "Shisha vitrinali komod va ikki tavaqali eshik", ru: "Комод со стеклянной витриной и двустворчатая дверь" }),
  },
  {
    id: "classic-white-kitchen", slug: "classic-white-kitchen", category: "kitchens", featured: true,
    title: { uz: "Klassik oq oshxona", ru: "Классическая белая кухня" },
    description: { uz: "Ramkali fasadli oq oshxona, shisha eshikli yuqori shkaflar va o‘rnatiladigan texnika uchun joy.", ru: "Белая кухня с рамочными фасадами, верхними шкафами со стеклом и нишами под встроенную технику." },
    photos: photos(["38843"], { uz: "Ramkali fasadli klassik oq oshxona", ru: "Классическая белая кухня с рамочными фасадами" }),
  },
  {
    id: "beige-kitchen", slug: "beige-kitchen", category: "kitchens",
    title: { uz: "Och sariq oshxona", ru: "Светло-жёлтая кухня" },
    description: { uz: "Och sariq fasadli oshxona, to‘q rangli ish yuzasi hamda muzlatgich va kir yuvish mashinasi uchun joy.", ru: "Кухня со светло-жёлтыми фасадами, тёмной столешницей и местом под холодильник и стиральную машину." },
    photos: photos(["38889"], { uz: "Och sariq fasadli oshxona", ru: "Кухня со светло-жёлтыми фасадами" }),
  },
  {
    id: "wardrobe-bed-apartment", slug: "sliding-wardrobe-and-bed", category: "storage",
    title: { uz: "Kupe shkaf va karavot", ru: "Шкаф-купе и кровать" },
    description: { uz: "Ichki javonli kupe shkaf, yumshoq bosh qismli karavot va mehmonxona uchun burchak divan.", ru: "Шкаф-купе с внутренними полками, кровать с мягким изголовьем и угловой диван для гостиной." },
    photos: photos(["38844", "38845", "38846"], { uz: "Kupe shkaf, karavot va burchak divan", ru: "Шкаф-купе, кровать и угловой диван" }),
  },
  {
    id: "green-bookcases", slug: "green-bookcases-with-arch", category: "storage",
    title: { uz: "Ravoqli yashil kitob javonlari", ru: "Зелёные книжные шкафы с аркой" },
    description: { uz: "Yashil rangli o‘rnatilgan kitob javonlari, o‘rtada naqshli ravoq va yoritilgan tokchalar.", ru: "Встроенные книжные шкафы зелёного цвета с резной аркой посередине и подсвеченными полками." },
    photos: photos(["38872", "38871"], { uz: "Ravoqli yashil o‘rnatilgan kitob javonlari", ru: "Зелёные встроенные книжные шкафы с аркой" }),
  },
  {
    id: "bedroom-wood-wardrobes", slug: "bedroom-wood-wardrobes", category: "bedrooms", featured: true,
    title: { uz: "Yog‘och shkafli yotoqxona", ru: "Спальня с деревянными шкафами" },
    description: { uz: "Butun devor bo‘ylab yog‘och ohangli shkaflar, devor panellari va oltin rangli tutqichlar.", ru: "Шкафы в древесном тоне во всю стену, стеновые панели и золотистые ручки." },
    photos: photos(["38869"], { uz: "Devor bo‘ylab yog‘och shkaflar o‘rnatilgan yotoqxona", ru: "Спальня со шкафами во всю стену" }),
  },
  {
    id: "bedroom-wall-panels", slug: "bedroom-wall-panels", category: "bedrooms",
    title: { uz: "Devor panelli yotoqxona", ru: "Спальня со стеновыми панелями" },
    description: { uz: "Och kulrang devor panellari va yog‘och ohangli o‘rnatilgan shkaf.", ru: "Светло-серые стеновые панели и встроенный шкаф в древесном тоне." },
    photos: photos(["38880"], { uz: "Kulrang devor panellari va yog‘och shkafli yotoqxona", ru: "Спальня с серыми панелями и деревянным шкафом" }),
  },
  {
    id: "green-room-wardrobe-desk", slug: "room-with-wardrobe-and-desk", category: "bedrooms",
    title: { uz: "Shkaf va ish stolli xona", ru: "Комната со шкафом и рабочим столом" },
    description: { uz: "Ochiq javonli shkaf, yashil devor panellari hamda osma tokchali ish stoli.", ru: "Шкаф с открытыми полками, зелёные стеновые панели и рабочий стол с навесными полками." },
    photos: photos(["38879", "38881"], { uz: "Shkaf va ish stoli bor xona", ru: "Комната со шкафом и рабочим столом" }),
  },
  {
    id: "white-bedroom-wardrobe", slug: "white-bedroom-mirror-wardrobe", category: "bedrooms",
    title: { uz: "Oynali oq shkafli yotoqxona", ru: "Спальня с белым зеркальным шкафом" },
    description: { uz: "Oynali eshikli oq shkaf, karavotlar va tumbalar bitta oq to‘plamda.", ru: "Белый шкаф с зеркальными дверцами, кровати и тумбы в одном белом гарнитуре." },
    photos: photos(["38849", "38848"], { uz: "Oynali oq shkaf va karavotli yotoqxona", ru: "Спальня с белым зеркальным шкафом и кроватями" }),
  },
  {
    id: "classic-white-doors", slug: "classic-white-doors", category: "doors", featured: true,
    title: { uz: "Klassik oq eshiklar", ru: "Классические белые двери" },
    description: { uz: "Panelli oq eshiklar: bir va ikki tavaqali, shishali variant, oltin rangli tutqichlar.", ru: "Белые филёнчатые двери: одностворчатые, двустворчатые и со стеклом, с золотистой фурнитурой." },
    photos: photos(["38853", "38851", "38852", "38854", "38855", "38856"], { uz: "Oltin tutqichli klassik oq eshiklar", ru: "Классические белые двери с золотистыми ручками" }),
  },
  {
    id: "double-white-doors", slug: "double-white-doors", category: "doors",
    title: { uz: "Ikki tavaqali oq eshiklar", ru: "Белые двустворчатые двери" },
    description: { uz: "Baland ikki tavaqali va bir tavaqali oq eshiklar, shu jumladan dekorativ shishali eshik.", ru: "Высокие двустворчатые и одностворчатые белые двери, в том числе дверь с декоративным стеклом." },
    photos: photos(["38883", "38884", "38885", "38886", "38887", "38888"], { uz: "Ikki tavaqali va shishali oq eshiklar", ru: "Белые двустворчатые двери и дверь со стеклом" }),
  },
  {
    id: "staircase-gold-railing", slug: "staircase-gold-railing", category: "stairs",
    title: { uz: "Oltin rangli panjarali zinapoya", ru: "Лестница с золотистыми перилами" },
    description: { uz: "To‘q va oq pog‘onali zinapoya, oltin rangli metall panjara bilan.", ru: "Лестница с тёмными и белыми ступенями и металлическим ограждением золотого цвета." },
    photos: photos(["38850"], { uz: "Oltin rangli panjarali zinapoya", ru: "Лестница с золотистым ограждением" }),
  },
  {
    id: "white-staircase-door", slug: "white-staircase-and-door", category: "stairs",
    title: { uz: "Oq zinapoya va eshik", ru: "Белая лестница и дверь" },
    description: { uz: "Yog‘och pog‘onali oq zinapoya va klassik oq eshik.", ru: "Белая лестница с деревянными ступенями и классическая белая дверь." },
    photos: photos(["38842", "38841"], { uz: "Yog‘och pog‘onali oq zinapoya va eshik", ru: "Белая лестница с деревянными ступенями и дверь" }),
  },
  {
    id: "slatted-partition", slug: "slatted-partition", category: "stairs",
    title: { uz: "Reykali to‘siq", ru: "Реечная перегородка" },
    description: { uz: "Zinapoya yonidagi yog‘och reykali to‘siq: xonani ajratadi, lekin yorug‘likni o‘tkazadi.", ru: "Перегородка из деревянных реек у лестницы: разделяет пространство и пропускает свет." },
    photos: photos(["38847"], { uz: "Zinapoya yonidagi yog‘och reykali to‘siq", ru: "Перегородка из деревянных реек у лестницы" }),
  },
];

export const heroPhoto = projects[0].photos[0];

export const copy = {
  uz: {
    brand: "USTA",
    nav: { home: "Bosh sahifa", projects: "Loyihalar", categories: "Kategoriyalar", about: "Biz haqimizda", contact: "Bog‘lanish" },
    heroEyebrow: "Buyurtma asosida mebel · O‘zbekiston",
    heroTitle: "Makoningizga ilhom beruvchi mebel tayyorlab beramiz.",
    heroText: "Mukammal sifat. Sizga mos individual yechimlar.",
    viewProjects: "Loyihalarni ko‘rish", startProject: "Loyihani muhokama qilish",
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
    footerLine: "O‘lchov bilan tayyorlangan. Uzoq yillar xizmat qilishga mo‘ljallangan.",
    footerLocation: "O‘zbekiston",
  },
  ru: {
    brand: "USTA",
    nav: { home: "Главная", projects: "Проекты", categories: "Категории", about: "О нас", contact: "Контакты" },
    heroEyebrow: "Мебель на заказ · Узбекистан",
    heroTitle: "Создаём мебель, которая вдохновляет.",
    heroText: "Премиальный дизайн. Безупречное качество. Индивидуальные решения для вашего пространства.",
    viewProjects: "Посмотреть проекты", startProject: "Обсудить проект",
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
  const telegramUser = telegramUserName(telegram);
  const telegramUrl = telegramUser ? `https://t.me/${telegramUser}` : "";
  return {
    phone: phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : "",
    phoneLabel: phone,
    telegram: telegramUrl,
    // Shown next to the link: the real user name from the address, e.g. "https://t.me/usta" -> "@usta".
    telegramLabel: telegramUrl ? `@${telegramUrl.slice("https://t.me/".length)}` : "",
    whatsapp: /^https:\/\/wa\.me\/\d+$/.test(whatsapp) ? whatsapp : "",
  };
}

/**
 * The Telegram user name from whatever the owner typed in the setting: "https://t.me/name", "t.me/name",
 * "http://telegram.me/name/", "@name" or just "name". Returns "" for anything that is not a plain user name,
 * so a mistyped value hides the link instead of producing a broken one.
 */
export function telegramUserName(value: string): string {
  const name = value.trim()
    .replace(/^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\//i, "")
    .replace(/^@/, "")
    .replace(/\/+$/, "");
  return /^[A-Za-z0-9_]{3,32}$/.test(name) ? name : "";
}
