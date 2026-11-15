import photoSizes from "./project-photos.json" with { type: "json" };

/** Site languages, in the order the language switcher shows them. The first one is the default. */
export const LOCALES = ["uz", "ru", "en", "ar"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "uz";
export const isLocale = (value: string | undefined | null): value is Locale => (LOCALES as readonly string[]).includes(value ?? "");
/** Arabic is written right to left; the page direction follows the language. */
export const dirOf = (locale: Locale): "rtl" | "ltr" => (locale === "ar" ? "rtl" : "ltr");
/** Names of the languages in the language itself, for the switcher's tooltips. */
export const LOCALE_NAMES: Record<Locale, string> = { uz: "O‘zbekcha", ru: "Русский", en: "English", ar: "العربية" };
/** hreflang links for one page path ("" for the home page), for every language plus the default. */
export function languageAlternates(path: string): Record<string, string> {
  return { ...Object.fromEntries(LOCALES.map((l) => [l, `/${l}${path}`])), "x-default": `/${DEFAULT_LOCALE}${path}` };
}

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
    const numbered = Object.fromEntries(LOCALES.map((l) => [l, alt[l] + suffix])) as Record<Locale, string>;
    return { id, src: `/images/projects/${id}.webp`, width: size.width, height: size.height, alt: numbered };
  });
}

export const categories: Category[] = [
  { id: "kitchens", title: { uz: "Oshxonalar", ru: "Кухни", en: "Kitchens", ar: "المطابخ" }, short: { uz: "Oshxona", ru: "Кухня", en: "Kitchen", ar: "مطبخ" } },
  { id: "storage", title: { uz: "Shkaflar", ru: "Шкафы", en: "Wardrobes", ar: "الخزائن" }, short: { uz: "Shkaf", ru: "Шкаф", en: "Wardrobe", ar: "خزانة" } },
  { id: "bedrooms", title: { uz: "Yotoqxonalar", ru: "Спальни", en: "Bedrooms", ar: "غرف النوم" }, short: { uz: "Yotoqxona", ru: "Спальня", en: "Bedroom", ar: "غرفة نوم" } },
  { id: "living", title: { uz: "Mehmonxonalar", ru: "Гостиные", en: "Living rooms", ar: "غرف المعيشة" }, short: { uz: "Mehmonxona", ru: "Гостиная", en: "Living room", ar: "غرفة معيشة" } },
  { id: "doors", title: { uz: "Eshiklar", ru: "Двери", en: "Doors", ar: "الأبواب" }, short: { uz: "Eshik", ru: "Двери", en: "Doors", ar: "أبواب" } },
  { id: "stairs", title: { uz: "Zinapoyalar", ru: "Лестницы", en: "Staircases", ar: "السلالم" }, short: { uz: "Zinapoya", ru: "Лестница", en: "Staircase", ar: "درج" } },
];

export const projects: Project[] = [
  {
    id: "living-room-wall-panels", slug: "living-room-wall-panels", category: "living", featured: true,
    title: { uz: "Devor panelli mehmonxona", ru: "Гостиная с настенными панелями", en: "Living room with wall panels", ar: "غرفة معيشة بألواح جدارية" },
    description: {
      uz: "Mehmonxona devori yog‘och ohangli panellar, ikkita shisha vitrina va oq qolipli panellar bilan bezatilgan.",
      ru: "Стена гостиной оформлена панелями в тёплом древесном тоне, двумя стеклянными витринами и белыми панелями с молдингами.",
      en: "The living room wall is finished with warm wood-tone panels, two glass display cabinets and white moulded panels.",
      ar: "جدار غرفة المعيشة مكسوّ بألواح بلون الخشب الدافئ، مع خزانتَي عرض زجاجيتين وألواح بيضاء مزخرفة بالقوالب.",
    },
    photos: photos(["38866", "38867", "38868", "38865"], { uz: "Devor panellari va vitrinalari bor mehmonxona", ru: "Гостиная с настенными панелями и витринами", en: "Living room with wall panels and display cabinets", ar: "غرفة معيشة بألواح جدارية وخزائن عرض" }),
  },
  {
    id: "tv-wall-marble", slug: "tv-wall-marble-pattern", category: "living", featured: true,
    title: { uz: "Marmar naqshli TV devori", ru: "ТВ-стена с мраморным узором", en: "TV wall with marble pattern", ar: "جدار تلفاز بنقش رخامي" },
    description: {
      uz: "Qora marmar naqshli markaziy panel, oq qolipli panellar va devorga osilgan oq tumba.",
      ru: "Центральная панель с чёрным мраморным узором, белые панели с молдингами и подвесная белая тумба.",
      en: "A central panel with a black marble pattern, white moulded panels and a wall-mounted white TV unit.",
      ar: "لوح مركزي بنقش رخامي أسود، وألواح بيضاء بقوالب، ووحدة تلفاز بيضاء معلّقة على الجدار.",
    },
    photos: photos(["38864", "38859", "38863", "38862", "38861", "38860", "38858", "38857"], { uz: "Marmar naqshli panel va osma tumbali TV devori", ru: "ТВ-стена с мраморной панелью и подвесной тумбой", en: "TV wall with a marble panel and a floating unit", ar: "جدار تلفاز بلوح رخامي ووحدة معلّقة" }),
  },
  {
    id: "staircase-black-gold", slug: "staircase-black-gold-railing", category: "stairs", featured: true,
    title: { uz: "Qora-oltin rangli panjarali zinapoya", ru: "Лестница с чёрно-золотыми перилами", en: "Staircase with black and gold railing", ar: "درج بدرابزين أسود وذهبي" },
    description: {
      uz: "Ikki rangli pog‘onali zinapoya, qora tayanchlar va oltin rangli bezakli panjara.",
      ru: "Лестница с двухцветными ступенями, чёрными столбами и декоративным ограждением золотого цвета.",
      en: "A staircase with two-tone steps, black posts and a decorative gold-coloured railing.",
      ar: "درج بدرجات بلونين، وأعمدة سوداء، ودرابزين زخرفي بلون ذهبي.",
    },
    photos: photos(["38873", "38874", "38882"], { uz: "Qora-oltin rangli panjarali zinapoya", ru: "Лестница с чёрно-золотыми перилами", en: "Staircase with black and gold railing", ar: "درج بدرابزين أسود وذهبي" }),
  },
  {
    id: "large-living-room", slug: "large-living-room", category: "living",
    title: { uz: "Keng mehmonxona", ru: "Просторная гостиная", en: "Spacious living room", ar: "غرفة معيشة واسعة" },
    description: {
      uz: "Keng mehmonxona: devor bo‘ylab shisha eshikli shkaf, TV zonasi va oq devor panellari.",
      ru: "Просторная гостиная: шкаф со стеклянными дверцами вдоль стены, ТВ-зона и белые стеновые панели.",
      en: "A spacious living room: a glass-door cabinet along the wall, a TV area and white wall panels.",
      ar: "غرفة معيشة واسعة: خزانة بأبواب زجاجية على امتداد الجدار، وركن للتلفاز، وألواح جدارية بيضاء.",
    },
    photos: photos(["38875", "38878", "38877", "38876"], { uz: "Shisha shkaf va TV zonali keng mehmonxona", ru: "Просторная гостиная со стеклянным шкафом и ТВ-зоной", en: "Spacious living room with a glass cabinet and TV area", ar: "غرفة معيشة واسعة بخزانة زجاجية وركن للتلفاز" }),
  },
  {
    id: "tv-zone-living", slug: "living-room-tv-zone", category: "living",
    title: { uz: "TV zonali mehmonxona", ru: "Гостиная с ТВ-зоной", en: "Living room with TV area", ar: "غرفة معيشة بركن للتلفاز" },
    description: {
      uz: "Marmar naqshli TV paneli, osma tumba va oq qolipli devor panellari.",
      ru: "ТВ-панель с мраморным узором, подвесная тумба и белые стеновые панели с молдингами.",
      en: "A marble-pattern TV panel, a floating unit and white moulded wall panels.",
      ar: "لوح تلفاز بنقش رخامي، ووحدة معلّقة، وألواح جدارية بيضاء بقوالب.",
    },
    photos: photos(["38870"], { uz: "Marmar naqshli TV paneli va osma tumba", ru: "ТВ-панель с мраморным узором и подвесной тумбой", en: "Marble-pattern TV panel and floating unit", ar: "لوح تلفاز بنقش رخامي ووحدة معلّقة" }),
  },
  {
    id: "living-room-sideboard", slug: "living-room-sideboard-showcase", category: "living",
    title: { uz: "Vitrinali komod", ru: "Комод с витриной", en: "Sideboard with display cabinet", ar: "كومود مع خزانة عرض" },
    description: {
      uz: "Oltin rangli hoshiyali uzun komod, shisha vitrina va to‘q rangli ikki tavaqali eshik.",
      ru: "Длинный комод с золотистой окантовкой, стеклянная витрина и тёмная двустворчатая дверь.",
      en: "A long sideboard with gold trim, a glass display cabinet and a dark double door.",
      ar: "كومود طويل بحواف ذهبية، وخزانة عرض زجاجية، وباب داكن بمصراعين.",
    },
    photos: photos(["38840"], { uz: "Shisha vitrinali komod va ikki tavaqali eshik", ru: "Комод со стеклянной витриной и двустворчатая дверь", en: "Sideboard with a glass display cabinet and a double door", ar: "كومود بخزانة عرض زجاجية وباب بمصراعين" }),
  },
  {
    id: "classic-white-kitchen", slug: "classic-white-kitchen", category: "kitchens", featured: true,
    title: { uz: "Klassik oq oshxona", ru: "Классическая белая кухня", en: "Classic white kitchen", ar: "مطبخ أبيض كلاسيكي" },
    description: {
      uz: "Ramkali fasadli oq oshxona, shisha eshikli yuqori shkaflar va o‘rnatiladigan texnika uchun joy.",
      ru: "Белая кухня с рамочными фасадами, верхними шкафами со стеклом и нишами под встроенную технику.",
      en: "A white kitchen with framed fronts, glass-door wall cabinets and spaces for built-in appliances.",
      ar: "مطبخ أبيض بواجهات مؤطّرة، وخزائن علوية بأبواب زجاجية، وفراغات للأجهزة المدمجة.",
    },
    photos: photos(["38843"], { uz: "Ramkali fasadli klassik oq oshxona", ru: "Классическая белая кухня с рамочными фасадами", en: "Classic white kitchen with framed fronts", ar: "مطبخ أبيض كلاسيكي بواجهات مؤطّرة" }),
  },
  {
    id: "beige-kitchen", slug: "beige-kitchen", category: "kitchens",
    title: { uz: "Och sariq oshxona", ru: "Светло-жёлтая кухня", en: "Light yellow kitchen", ar: "مطبخ أصفر فاتح" },
    description: {
      uz: "Och sariq fasadli oshxona, to‘q rangli ish yuzasi hamda muzlatgich va kir yuvish mashinasi uchun joy.",
      ru: "Кухня со светло-жёлтыми фасадами, тёмной столешницей и местом под холодильник и стиральную машину.",
      en: "A kitchen with light yellow fronts, a dark worktop and space for a fridge and a washing machine.",
      ar: "مطبخ بواجهات صفراء فاتحة، وسطح عمل داكن، ومكان للثلاجة والغسالة.",
    },
    photos: photos(["38889"], { uz: "Och sariq fasadli oshxona", ru: "Кухня со светло-жёлтыми фасадами", en: "Kitchen with light yellow fronts", ar: "مطبخ بواجهات صفراء فاتحة" }),
  },
  {
    id: "wardrobe-bed-apartment", slug: "sliding-wardrobe-and-bed", category: "storage",
    title: { uz: "Kupe shkaf va karavot", ru: "Шкаф-купе и кровать", en: "Sliding wardrobe and bed", ar: "خزانة بأبواب منزلقة وسرير" },
    description: {
      uz: "Ichki javonli kupe shkaf, yumshoq bosh qismli karavot va mehmonxona uchun burchak divan.",
      ru: "Шкаф-купе с внутренними полками, кровать с мягким изголовьем и угловой диван для гостиной.",
      en: "A sliding wardrobe with inner shelves, a bed with an upholstered headboard and a corner sofa for the living room.",
      ar: "خزانة بأبواب منزلقة ورفوف داخلية، وسرير بلوح رأس منجّد، وأريكة زاوية لغرفة المعيشة.",
    },
    photos: photos(["38844", "38845", "38846"], { uz: "Kupe shkaf, karavot va burchak divan", ru: "Шкаф-купе, кровать и угловой диван", en: "Sliding wardrobe, bed and corner sofa", ar: "خزانة بأبواب منزلقة وسرير وأريكة زاوية" }),
  },
  {
    id: "green-bookcases", slug: "green-bookcases-with-arch", category: "storage",
    title: { uz: "Ravoqli yashil kitob javonlari", ru: "Зелёные книжные шкафы с аркой", en: "Green bookcases with an arch", ar: "مكتبات خضراء مع قوس" },
    description: {
      uz: "Yashil rangli o‘rnatilgan kitob javonlari, o‘rtada naqshli ravoq va yoritilgan tokchalar.",
      ru: "Встроенные книжные шкафы зелёного цвета с резной аркой посередине и подсвеченными полками.",
      en: "Built-in green bookcases with a carved arch in the middle and lit shelves.",
      ar: "مكتبات مدمجة باللون الأخضر مع قوس منحوت في الوسط ورفوف مضاءة.",
    },
    photos: photos(["38872", "38871"], { uz: "Ravoqli yashil o‘rnatilgan kitob javonlari", ru: "Зелёные встроенные книжные шкафы с аркой", en: "Built-in green bookcases with an arch", ar: "مكتبات خضراء مدمجة مع قوس" }),
  },
  {
    id: "bedroom-wood-wardrobes", slug: "bedroom-wood-wardrobes", category: "bedrooms", featured: true,
    title: { uz: "Yog‘och shkafli yotoqxona", ru: "Спальня с деревянными шкафами", en: "Bedroom with wooden wardrobes", ar: "غرفة نوم بخزائن خشبية" },
    description: {
      uz: "Butun devor bo‘ylab yog‘och ohangli shkaflar, devor panellari va oltin rangli tutqichlar.",
      ru: "Шкафы в древесном тоне во всю стену, стеновые панели и золотистые ручки.",
      en: "Wall-to-wall wardrobes in a wood tone, wall panels and gold handles.",
      ar: "خزائن بلون الخشب على امتداد الجدار كله، وألواح جدارية، ومقابض ذهبية.",
    },
    photos: photos(["38869"], { uz: "Devor bo‘ylab yog‘och shkaflar o‘rnatilgan yotoqxona", ru: "Спальня со шкафами во всю стену", en: "Bedroom with wall-to-wall wooden wardrobes", ar: "غرفة نوم بخزائن خشبية على امتداد الجدار" }),
  },
  {
    id: "bedroom-wall-panels", slug: "bedroom-wall-panels", category: "bedrooms",
    title: { uz: "Devor panelli yotoqxona", ru: "Спальня со стеновыми панелями", en: "Bedroom with wall panels", ar: "غرفة نوم بألواح جدارية" },
    description: {
      uz: "Och kulrang devor panellari va yog‘och ohangli o‘rnatilgan shkaf.",
      ru: "Светло-серые стеновые панели и встроенный шкаф в древесном тоне.",
      en: "Light grey wall panels and a built-in wardrobe in a wood tone.",
      ar: "ألواح جدارية رمادية فاتحة وخزانة مدمجة بلون الخشب.",
    },
    photos: photos(["38880"], { uz: "Kulrang devor panellari va yog‘och shkafli yotoqxona", ru: "Спальня с серыми панелями и деревянным шкафом", en: "Bedroom with grey panels and a wooden wardrobe", ar: "غرفة نوم بألواح رمادية وخزانة خشبية" }),
  },
  {
    id: "green-room-wardrobe-desk", slug: "room-with-wardrobe-and-desk", category: "bedrooms",
    title: { uz: "Shkaf va ish stolli xona", ru: "Комната со шкафом и рабочим столом", en: "Room with wardrobe and desk", ar: "غرفة بخزانة ومكتب" },
    description: {
      uz: "Ochiq javonli shkaf, yashil devor panellari hamda osma tokchali ish stoli.",
      ru: "Шкаф с открытыми полками, зелёные стеновые панели и рабочий стол с навесными полками.",
      en: "A wardrobe with open shelves, green wall panels and a desk with wall-mounted shelves.",
      ar: "خزانة برفوف مفتوحة، وألواح جدارية خضراء، ومكتب مع رفوف معلّقة.",
    },
    photos: photos(["38879", "38881"], { uz: "Shkaf va ish stoli bor xona", ru: "Комната со шкафом и рабочим столом", en: "Room with a wardrobe and a desk", ar: "غرفة بخزانة ومكتب" }),
  },
  {
    id: "white-bedroom-wardrobe", slug: "white-bedroom-mirror-wardrobe", category: "bedrooms",
    title: { uz: "Oynali oq shkafli yotoqxona", ru: "Спальня с белым зеркальным шкафом", en: "Bedroom with white mirrored wardrobe", ar: "غرفة نوم بخزانة بيضاء بمرايا" },
    description: {
      uz: "Oynali eshikli oq shkaf, karavotlar va tumbalar bitta oq to‘plamda.",
      ru: "Белый шкаф с зеркальными дверцами, кровати и тумбы в одном белом гарнитуре.",
      en: "A white wardrobe with mirrored doors, beds and bedside tables in one white set.",
      ar: "خزانة بيضاء بأبواب مرايا، وأسرّة وطاولات جانبية في طقم أبيض واحد.",
    },
    photos: photos(["38849", "38848"], { uz: "Oynali oq shkaf va karavotli yotoqxona", ru: "Спальня с белым зеркальным шкафом и кроватями", en: "Bedroom with a white mirrored wardrobe and beds", ar: "غرفة نوم بخزانة بيضاء بمرايا وأسرّة" }),
  },
  {
    id: "classic-white-doors", slug: "classic-white-doors", category: "doors", featured: true,
    title: { uz: "Klassik oq eshiklar", ru: "Классические белые двери", en: "Classic white doors", ar: "أبواب بيضاء كلاسيكية" },
    description: {
      uz: "Panelli oq eshiklar: bir va ikki tavaqali, shishali variant, oltin rangli tutqichlar.",
      ru: "Белые филёнчатые двери: одностворчатые, двустворчатые и со стеклом, с золотистой фурнитурой.",
      en: "White panelled doors: single, double and glazed, with gold hardware.",
      ar: "أبواب بيضاء بحشوات: بمصراع واحد وبمصراعين وبزجاج، مع إكسسوارات ذهبية.",
    },
    photos: photos(["38853", "38851", "38852", "38854", "38855", "38856"], { uz: "Oltin tutqichli klassik oq eshiklar", ru: "Классические белые двери с золотистыми ручками", en: "Classic white doors with gold handles", ar: "أبواب بيضاء كلاسيكية بمقابض ذهبية" }),
  },
  {
    id: "double-white-doors", slug: "double-white-doors", category: "doors",
    title: { uz: "Ikki tavaqali oq eshiklar", ru: "Белые двустворчатые двери", en: "White double doors", ar: "أبواب بيضاء بمصراعين" },
    description: {
      uz: "Baland ikki tavaqali va bir tavaqali oq eshiklar, shu jumladan dekorativ shishali eshik.",
      ru: "Высокие двустворчатые и одностворчатые белые двери, в том числе дверь с декоративным стеклом.",
      en: "Tall double and single white doors, including a door with decorative glass.",
      ar: "أبواب بيضاء عالية بمصراعين وبمصراع واحد، منها باب بزجاج زخرفي.",
    },
    photos: photos(["38883", "38884", "38885", "38886", "38887", "38888"], { uz: "Ikki tavaqali va shishali oq eshiklar", ru: "Белые двустворчатые двери и дверь со стеклом", en: "White double doors and a glazed door", ar: "أبواب بيضاء بمصراعين وباب بزجاج" }),
  },
  {
    id: "staircase-gold-railing", slug: "staircase-gold-railing", category: "stairs",
    title: { uz: "Oltin rangli panjarali zinapoya", ru: "Лестница с золотистыми перилами", en: "Staircase with gold railing", ar: "درج بدرابزين ذهبي" },
    description: {
      uz: "To‘q va oq pog‘onali zinapoya, oltin rangli metall panjara bilan.",
      ru: "Лестница с тёмными и белыми ступенями и металлическим ограждением золотого цвета.",
      en: "A staircase with dark and white steps and a gold-coloured metal railing.",
      ar: "درج بدرجات داكنة وبيضاء ودرابزين معدني بلون ذهبي.",
    },
    photos: photos(["38850"], { uz: "Oltin rangli panjarali zinapoya", ru: "Лестница с золотистым ограждением", en: "Staircase with a gold railing", ar: "درج بدرابزين ذهبي" }),
  },
  {
    id: "white-staircase-door", slug: "white-staircase-and-door", category: "stairs",
    title: { uz: "Oq zinapoya va eshik", ru: "Белая лестница и дверь", en: "White staircase and door", ar: "درج أبيض وباب" },
    description: {
      uz: "Yog‘och pog‘onali oq zinapoya va klassik oq eshik.",
      ru: "Белая лестница с деревянными ступенями и классическая белая дверь.",
      en: "A white staircase with wooden steps and a classic white door.",
      ar: "درج أبيض بدرجات خشبية وباب أبيض كلاسيكي.",
    },
    photos: photos(["38842", "38841"], { uz: "Yog‘och pog‘onali oq zinapoya va eshik", ru: "Белая лестница с деревянными ступенями и дверь", en: "White staircase with wooden steps and a door", ar: "درج أبيض بدرجات خشبية وباب" }),
  },
  {
    id: "slatted-partition", slug: "slatted-partition", category: "stairs",
    title: { uz: "Reykali to‘siq", ru: "Реечная перегородка", en: "Slatted partition", ar: "فاصل من الشرائح الخشبية" },
    description: {
      uz: "Zinapoya yonidagi yog‘och reykali to‘siq: xonani ajratadi, lekin yorug‘likni o‘tkazadi.",
      ru: "Перегородка из деревянных реек у лестницы: разделяет пространство и пропускает свет.",
      en: "A wooden slatted partition by the staircase: it divides the space but lets the light through.",
      ar: "فاصل من شرائح خشبية بجانب الدرج: يقسم المساحة ويسمح بمرور الضوء.",
    },
    photos: photos(["38847"], { uz: "Zinapoya yonidagi yog‘och reykali to‘siq", ru: "Перегородка из деревянных реек у лестницы", en: "Wooden slatted partition by the staircase", ar: "فاصل من شرائح خشبية بجانب الدرج" }),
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
    formRequired: "Barcha maydonlarni to‘ldiring.",
    projectsTitle: "Loyihalar", projectsIntro: "Har bir makon uchun alohida o‘ylangan mebel yechimlari.",
    filterAll: "Barchasi", projectCount: "loyiha",
    details: "Loyiha haqida", category: "Yo‘nalish",
    related: "O‘xshash yo‘nalishlar", back: "Loyihalarga qaytish", backHome: "Bosh sahifaga qaytish", projectCta: "Shunga o‘xshash buyurtma",
    notFound: "Loyiha topilmadi", notFoundText: "Ushbu loyiha mavjud emas yoki manzil o‘zgargan.",
    footerLine: "O‘lchov bilan tayyorlangan. Uzoq yillar xizmat qilishga mo‘ljallangan.",
    footerLocation: "O‘zbekiston",
    menuOpen: "Menyuni ochish", menuClose: "Menyuni yopish", navLabel: "Asosiy navigatsiya", chooseLanguage: "Tilni tanlang",
    metaTitle: "Mebel ustaxonasi", metaDescription: "Oʻzbekistondagi individual mebel loyihalari va ustaxona portfoliosi.",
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
    formRequired: "Заполните все поля.",
    projectsTitle: "Проекты", projectsIntro: "Мебельные решения, продуманные для каждого пространства.",
    filterAll: "Все", projectCount: "проектов",
    details: "О проекте", category: "Направление",
    related: "Похожие направления", back: "Назад к проектам", backHome: "На главную", projectCta: "Обсудить похожий заказ",
    notFound: "Проект не найден", notFoundText: "Проекта нет или адрес изменился.",
    footerLine: "Создано по размерам. Сделано, чтобы служить долго.",
    footerLocation: "Узбекистан",
    menuOpen: "Открыть меню", menuClose: "Закрыть меню", navLabel: "Основная навигация", chooseLanguage: "Выберите язык",
    metaTitle: "Мебельная мастерская", metaDescription: "Индивидуальные мебельные проекты и портфолио мастерской в Узбекистане.",
  },
  en: {
    brand: "USTA",
    nav: { home: "Home", projects: "Projects", categories: "Categories", about: "About us", contact: "Contact" },
    heroEyebrow: "Furniture made to order · Uzbekistan",
    heroTitle: "We make furniture that inspires your space.",
    heroText: "Premium design. Flawless quality. Solutions made for your space.",
    viewProjects: "View projects", startProject: "Discuss a project",
    introLabel: "About the workshop", introTitle: "Good furniture is part of everyday life.",
    introText: "Every order starts with the size of the room, your habits and the materials you choose. The result is furniture that naturally becomes part of the space.",
    categoriesLabel: "What we make", categoriesTitle: "A solution for every room",
    featuredLabel: "Workshop picks", featuredTitle: "Recent projects", allProjects: "All projects",
    whyLabel: "Why Usta", whyTitle: "Craft shows in the details.",
    reasons: [
      { title: "Premium quality", text: "Careful finishing and reliable materials." },
      { title: "Custom design", text: "A project made for your measurements and space." },
      { title: "Work guarantee", text: "Care and responsibility for the finished furniture." },
      { title: "Always in touch", text: "We stay with you at every stage." },
    ],
    processLabel: "How we work", processTitle: "From idea to finished furniture",
    steps: ["Meeting and measuring", "Design and materials", "Made in our workshop", "Delivery and installation"],
    contactLabel: "Next step", contactTitle: "Let’s start with your room.",
    contactText: "Tell us briefly what you need — we will contact you and discuss the details of the project.",
    phone: "Phone", telegram: "Telegram", whatsapp: "WhatsApp",
    contactMissing: "Contact details are being added by the owner.",
    formName: "Your name", formPhone: "Your phone number", formMessage: "What furniture do you need?", formSend: "Prepare message",
    formHint: "The message opens in the app you choose; nothing is sent automatically.",
    formRequired: "Please fill in all fields.",
    projectsTitle: "Projects", projectsIntro: "Furniture solutions thought out for every space.",
    filterAll: "All", projectCount: "projects",
    details: "About the project", category: "Category",
    related: "Similar projects", back: "Back to projects", backHome: "Back to home", projectCta: "Order something similar",
    notFound: "Project not found", notFoundText: "This project does not exist or its address has changed.",
    footerLine: "Made to measure. Built to last for years.",
    footerLocation: "Uzbekistan",
    menuOpen: "Open menu", menuClose: "Close menu", navLabel: "Main navigation", chooseLanguage: "Choose language",
    metaTitle: "Furniture workshop", metaDescription: "Custom furniture projects and the portfolio of a furniture workshop in Uzbekistan.",
  },
  ar: {
    brand: "USTA",
    nav: { home: "الرئيسية", projects: "المشاريع", categories: "الفئات", about: "من نحن", contact: "تواصل معنا" },
    heroEyebrow: "أثاث حسب الطلب · أوزبكستان",
    heroTitle: "نصنع أثاثاً يمنح مساحتك الإلهام.",
    heroText: "تصميم راقٍ. جودة لا تشوبها شائبة. حلول مصمّمة لمساحتك.",
    viewProjects: "مشاهدة المشاريع", startProject: "ناقش مشروعك",
    introLabel: "عن الورشة", introTitle: "الأثاث الجيد جزء من الحياة اليومية.",
    introText: "يبدأ كل طلب بمقاسات الغرفة وعاداتك والمواد التي تختارها. والنتيجة أثاث يندمج في المكان بشكل طبيعي.",
    categoriesLabel: "مجالات عملنا", categoriesTitle: "حلّ لكل غرفة",
    featuredLabel: "مختارات الورشة", featuredTitle: "أحدث المشاريع", allProjects: "جميع المشاريع",
    whyLabel: "لماذا أوستا", whyTitle: "الإتقان يظهر في التفاصيل.",
    reasons: [
      { title: "جودة عالية", text: "تشطيب دقيق ومواد موثوقة." },
      { title: "تصميم خاص", text: "مشروع يناسب مقاساتك ومساحتك." },
      { title: "ضمان على العمل", text: "عناية ومسؤولية تجاه الأثاث الجاهز." },
      { title: "تواصل دائم", text: "نبقى معك في كل مرحلة." },
    ],
    processLabel: "طريقة عملنا", processTitle: "من الفكرة إلى الأثاث الجاهز",
    steps: ["اللقاء وأخذ المقاسات", "التصميم واختيار المواد", "التصنيع في ورشتنا", "التوصيل والتركيب"],
    contactLabel: "الخطوة التالية", contactTitle: "لنبدأ من غرفتك.",
    contactText: "أخبرنا باختصار بما تحتاجه — سنتواصل معك ونناقش تفاصيل المشروع.",
    phone: "الهاتف", telegram: "تيليغرام", whatsapp: "واتساب",
    contactMissing: "يقوم المالك بإضافة بيانات التواصل.",
    formName: "اسمك", formPhone: "رقم هاتفك", formMessage: "ما الأثاث الذي تحتاجه؟", formSend: "تجهيز الرسالة",
    formHint: "ستُفتح الرسالة في التطبيق الذي تختاره؛ لا يُرسل أي شيء تلقائياً.",
    formRequired: "يرجى ملء جميع الحقول.",
    projectsTitle: "المشاريع", projectsIntro: "حلول أثاث مدروسة لكل مساحة.",
    filterAll: "الكل", projectCount: "مشروع",
    details: "عن المشروع", category: "الفئة",
    related: "مشاريع مشابهة", back: "العودة إلى المشاريع", backHome: "العودة إلى الرئيسية", projectCta: "اطلب شيئاً مشابهاً",
    notFound: "المشروع غير موجود", notFoundText: "هذا المشروع غير موجود أو تغيّر عنوانه.",
    footerLine: "مصنوع حسب المقاس. ليخدم سنوات طويلة.",
    footerLocation: "أوزبكستان",
    menuOpen: "فتح القائمة", menuClose: "إغلاق القائمة", navLabel: "التنقل الرئيسي", chooseLanguage: "اختر اللغة",
    metaTitle: "ورشة أثاث", metaDescription: "مشاريع أثاث حسب الطلب ومعرض أعمال ورشة أثاث في أوزبكستان.",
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
