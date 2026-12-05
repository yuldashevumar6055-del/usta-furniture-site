// Wording of "Site settings" in the admin panel, in Uzbek and Russian.
import type { FontChoice, HeroChoice, PaletteId, SettingsLocale, TextGroup } from "../site-settings.ts";
import type { AdminLang } from "./texts.ts";

interface SettingsTexts {
  open: string; title: string; hint: string;
  main: string; logo: string; logoHint: string; year: string; projects: string;
  contacts: string; contactsHint: string; phone: string; telegram: string; whatsapp: string; whatsappHint: string;
  colors: string; standard: string; palettes: Record<PaletteId, string>;
  font: string; fonts: Record<FontChoice, string>; hero: string; heroes: Record<HeroChoice, string>; heroHint: string;
  texts: string; textsHint: string; optional: string;
  languages: Record<SettingsLocale, string>;
  groups: Record<TextGroup, string>;
  fields: Record<string, string>;
  saved: string; check: string; wrong: string; bothLanguages: string; unsaved: string;
}

export const settingsTexts: Record<AdminLang, SettingsTexts> = {
  uz: {
    open: "Sayt sozlamalari", title: "Sayt sozlamalari",
    hint: "Faqat o‘zgartirmoqchi bo‘lgan joyni to‘ldiring. Bo‘sh maydonda standart qiymat qoladi.",
    main: "Asosiy", logo: "Ustaxona nomi", logoHint: "Saytning yuqorisida ko‘rinadi, 20 ta belgigacha.", year: "Qaysi yildan ishlaysiz", projects: "Nechta loyiha bajarilgan",
    contacts: "Aloqa", contactsHint: "Bo‘sh qolsa, hozirgi aloqa ma’lumoti o‘zgarmaydi.", phone: "Telefon", telegram: "Telegram", whatsapp: "WhatsApp", whatsappHint: "Raqamni +998 bilan yozing.",
    colors: "Sayt ranglari", standard: "Standart", palettes: { forest: "Yashil", navy: "Ko‘k", graphite: "Kulrang", terracotta: "Terrakota", olive: "Zaytun", ocean: "Dengiz", burgundy: "Bordo", plum: "Olxo‘ri", amber: "Qahrabo", charcoal: "Ko‘mir", slate: "Shifer", cedar: "Kedr" },
    font: "Shrift", fonts: { classic: "Klassik", elegant: "Nafis", modern: "Zamonaviy", warm: "Iliq", strict: "Qat’iy" },
    hero: "Birinchi ekran", heroes: { "3d": "3D mebel namoyishi", photo: "Eng yaxshi ishingiz surati" }, heroHint: "Surat — bosh sahifada belgilangan ish (yoki eng yangisi).",
    texts: "Matnlar", textsHint: "Kulrang yozuv — saytdagi standart matn. O‘z matningizni yozsangiz, o‘zbekcha va ruschasini birga to‘ldiring.", optional: "Bu til ixtiyoriy.",
    languages: { uz: "O‘zbekcha", ru: "Ruscha", en: "Inglizcha", ar: "Arabcha" },
    groups: { hero: "Birinchi ekran", about: "Ustaxona haqida", reasons: "Afzalliklar", steps: "Ish bosqichlari", contact: "Aloqa bo‘limi", search: "Google uchun" },
    fields: {
      heroLine1: "Sarlavha, 1-qator", heroLine2: "Sarlavha, 2-qator", aboutIntro: "Katta matn", aboutText: "Qisqacha ustaxona haqida",
      reason1: "1-afzallik", reason2: "2-afzallik", reason3: "3-afzallik",
      step1Title: "1-bosqich", step1Text: "1-bosqich tavsifi", step2Title: "2-bosqich", step2Text: "2-bosqich tavsifi",
      step3Title: "3-bosqich", step3Text: "3-bosqich tavsifi", step4Title: "4-bosqich", step4Text: "4-bosqich tavsifi",
      contactText: "Aloqa formasi ustidagi matn", location: "Shahar yoki manzil (sayt pastida)", siteTitle: "Sahifa sarlavhasi", siteDescription: "Sahifa tavsifi",
    },
    saved: "Saqlandi. Sayt taxminan bir daqiqada yangilanadi.", check: "Qizil bilan belgilangan maydonlarni tekshiring.",
    wrong: "Noto‘g‘ri yozilgan", bothLanguages: "O‘zbekcha va ruschasi birga to‘ldiriladi", unsaved: "O‘zgarishlar saqlanmagan. Chiqasizmi?",
  },
  ru: {
    open: "Настройки сайта", title: "Настройки сайта",
    hint: "Заполняйте только то, что хотите изменить. Где пусто, останется стандартное значение.",
    main: "Основное", logo: "Название мастерской", logoHint: "Видно вверху сайта, до 20 символов.", year: "С какого года работаете", projects: "Сколько проектов сделано",
    contacts: "Контакты", contactsHint: "Если оставить пустым, нынешний контакт не изменится.", phone: "Телефон", telegram: "Telegram", whatsapp: "WhatsApp", whatsappHint: "Напишите номер с +998.",
    colors: "Цвета сайта", standard: "Стандартные", palettes: { forest: "Зелёные", navy: "Синие", graphite: "Серые", terracotta: "Терракота", olive: "Оливковые", ocean: "Морские", burgundy: "Бордовые", plum: "Сливовые", amber: "Янтарные", charcoal: "Угольные", slate: "Сланцевые", cedar: "Кедровые" },
    font: "Шрифт", fonts: { classic: "Классический", elegant: "Изящный", modern: "Современный", warm: "Тёплый", strict: "Строгий" },
    hero: "Первый экран", heroes: { "3d": "3D-показ мебели", photo: "Фото лучшей работы" }, heroHint: "Фото — работа, отмеченная для главной страницы (или самая новая).",
    texts: "Тексты", textsHint: "Серым показан стандартный текст сайта. Если пишете свой, заполните его и по-узбекски, и по-русски.", optional: "Этот язык можно не заполнять.",
    languages: { uz: "Узбекский", ru: "Русский", en: "Английский", ar: "Арабский" },
    groups: { hero: "Первый экран", about: "О мастерской", reasons: "Преимущества", steps: "Этапы работы", contact: "Раздел «Контакты»", search: "Для Google" },
    fields: {
      heroLine1: "Заголовок, строка 1", heroLine2: "Заголовок, строка 2", aboutIntro: "Крупный текст", aboutText: "Коротко о мастерской",
      reason1: "Преимущество 1", reason2: "Преимущество 2", reason3: "Преимущество 3",
      step1Title: "Этап 1", step1Text: "Описание этапа 1", step2Title: "Этап 2", step2Text: "Описание этапа 2",
      step3Title: "Этап 3", step3Text: "Описание этапа 3", step4Title: "Этап 4", step4Text: "Описание этапа 4",
      contactText: "Текст над формой связи", location: "Город или адрес (внизу сайта)", siteTitle: "Заголовок страницы", siteDescription: "Описание страницы",
    },
    saved: "Сохранено. Сайт обновится примерно через минуту.", check: "Проверьте поля, отмеченные красным.",
    wrong: "Написано неправильно", bothLanguages: "Заполняется сразу на узбекском и русском", unsaved: "Изменения не сохранены. Выйти?",
  },
};
