// Wording of the animated home page, in both site languages. Facts about the workshop (founded 1999, 2000+ projects)
// live here in one place. Words shared with the rest of the site (contact labels, form fields) come from lib/content.ts.
import type { Locale } from "@/lib/content";

export interface HomeTexts {
  meta: string;
  heroLine1: string;
  heroLine2: string;
  cue: string;
  rulerLabel: string;
  steps: { title: string; spec: string }[];
  finalCaption: string;
  finalTitle: string;
  finalTitleEm: string;
  seeWorks: string;
  discuss: string;
  mm: string;
  nav: { about: string; works: string; categories: string; craft: string; gallery: string };
  aboutLabel: string;
  aboutSide: string;
  stats: { since: string; sinceText: string; projects: string; projectsText: string; areasText: string };
  reasons: string[];
  worksLabel: string;
  worksTitle: string;
  worksTitleEm: string;
  categoriesLabel: string;
  categoriesTitle: string;
  categoriesTitleEm: string;
  categoriesText: string;
  craftLabel: string;
  craftTitle: string;
  craftTitleEm: string;
  craftSteps: string[];
  galleryLabel: string;
  galleryTitle: string;
  galleryTitleEm: string;
  contactLabel: string;
  contactTitleEm: string;
  formNote: string;
  formRequired: string;
  top: string;
  menu: string;
}

export const homeTexts: Record<Locale, HomeTexts> = {
  ru: {
    meta: "Мебельная мастерская · Узбекистан",
    heroLine1: "Мебель начинается",
    heroLine2: "с детали",
    cue: "Листайте, чтобы собрать",
    rulerLabel: "Сборка",
    steps: [
      { title: "Корпус", spec: "Панели сходятся в единый каркас: ровно, плотно, без лишних щелей." },
      { title: "Опоры", spec: "Точёные ножки с латунными башмаками. Корпус опускается на них." },
      { title: "Ящики", spec: "Короба из светлого дерева выдвигаются и входят в корпус ровно." },
      { title: "Фасады", spec: "Рифлёные двери. Одинаковый зазор по всему контуру." },
      { title: "Фурнитура", spec: "Латунные ручки. Последняя деталь перед сдачей." },
    ],
    finalCaption: "Комод «Орех» · демонстрационная модель",
    finalTitle: "Собрано",
    finalTitleEm: "для вашего дома",
    seeWorks: "Смотреть работы",
    discuss: "Обсудить проект",
    mm: "мм",
    nav: { about: "О нас", works: "Проекты", categories: "Направления", craft: "Как работаем", gallery: "Галерея" },
    aboutLabel: "Мастерская",
    aboutSide: "USTA — мебельная мастерская. Мы делаем мебель по индивидуальным размерам: от первого эскиза до установки. Без каталогов и типовых модулей.",
    stats: { since: "с 1999", sinceText: "года делаем мебель", projects: "2000+", projectsText: "выполненных проектов", areasText: "направлений работы" },
    reasons: ["Премиальное качество: тщательная отделка и надёжные материалы", "Индивидуальный дизайн: проект с учётом размеров и вашего пространства", "Поддержка на каждом этапе: остаёмся на связи на протяжении проекта"],
    worksLabel: "Выбор мастерской",
    worksTitle: "Снято на объектах,",
    worksTitleEm: "после установки",
    categoriesLabel: "Направления",
    categoriesTitle: "Решения для каждой",
    categoriesTitleEm: "комнаты",
    categoriesText: "В каждом направлении — индивидуальные размеры и материалы под ваш интерьер.",
    craftLabel: "Как работаем",
    craftTitle: "От идеи",
    craftTitleEm: "до готовой мебели",
    craftSteps: [
      "Приезжаем, измеряем помещение и обсуждаем, как вы им пользуетесь.",
      "Рисуем мебель в размерах, подбираем материалы и фурнитуру.",
      "Изготавливаем мебель в своей мастерской.",
      "Привозим, собираем и выставляем всё по уровню.",
    ],
    galleryLabel: "Галерея",
    galleryTitle: "Детали,",
    galleryTitleEm: "которые видно вблизи",
    contactLabel: "Следующий шаг",
    contactTitleEm: "пространства.",
    formNote: "Сообщение откроется в выбранном приложении; оно не отправляется автоматически.",
    formRequired: "Заполните все поля.",
    top: "Наверх",
    menu: "Основная навигация",
  },
  uz: {
    meta: "Buyurtma asosida mebel · O‘zbekiston",
    heroLine1: "Mebel",
    heroLine2: "detaldan boshlanadi",
    cue: "Yig‘ish uchun pastga suring",
    rulerLabel: "Yig‘ish",
    steps: [
      { title: "Korpus", spec: "Panellar yagona karkasga birlashadi: tekis, zich, ortiqcha tirqishlarsiz." },
      { title: "Tayanchlar", spec: "Yog‘ochdan yo‘nilgan oyoqlar va jez uchliklar. Korpus ularga o‘rnatiladi." },
      { title: "Tortmalar", spec: "Och rangli yog‘ochdan tortmalar korpusga tekis kirib joylashadi." },
      { title: "Fasadlar", spec: "Egatli eshiklar. Butun kontur bo‘ylab bir xil oraliq." },
      { title: "Furnitura", spec: "Jez tutqichlar. Topshirishdan oldingi oxirgi detal." },
    ],
    finalCaption: "«Yong‘oq» komodi · namunaviy model",
    finalTitle: "Sizning uyingiz",
    finalTitleEm: "uchun yig‘ildi",
    seeWorks: "Loyihalarni ko‘rish",
    discuss: "Loyihani muhokama qilish",
    mm: "mm",
    nav: { about: "Biz haqimizda", works: "Loyihalar", categories: "Yo‘nalishlar", craft: "Jarayon", gallery: "Galereya" },
    aboutLabel: "Ustaxona haqida",
    aboutSide: "USTA — mebel ustaxonasi. Biz mebelni individual o‘lchamlar bo‘yicha tayyorlaymiz: birinchi eskizdan o‘rnatishgacha. Katalog va tayyor modullarsiz.",
    stats: { since: "1999 yildan", sinceText: "mebel tayyorlaymiz", projects: "2000+", projectsText: "bajarilgan loyiha", areasText: "ish yo‘nalishi" },
    reasons: ["Premium sifat: puxta ishlov va ishonchli materiallar", "Individual dizayn: o‘lcham va makoningizga mos loyiha", "Har bir bosqichda yordam: loyiha davomida doim aloqadamiz"],
    worksLabel: "Ustaxona tanlovi",
    worksTitle: "Obyektlarda olingan,",
    worksTitleEm: "o‘rnatilgandan so‘ng",
    categoriesLabel: "Yo‘nalishlar",
    categoriesTitle: "Har bir xona uchun",
    categoriesTitleEm: "yechim",
    categoriesText: "Har bir yo‘nalishda — interyeringizga mos individual o‘lcham va materiallar.",
    craftLabel: "Jarayon",
    craftTitle: "G‘oyadan",
    craftTitleEm: "tayyor mebelgacha",
    craftSteps: [
      "Borib, xonani o‘lchaymiz va undan qanday foydalanishingizni muhokama qilamiz.",
      "Mebelni o‘lchamlari bilan chizamiz, material va furnitura tanlaymiz.",
      "Mebelni o‘z ustaxonamizda tayyorlaymiz.",
      "Olib kelamiz, yig‘amiz va hamma narsani sathga to‘g‘rilaymiz.",
    ],
    galleryLabel: "Galereya",
    galleryTitle: "Yaqindan ko‘rinadigan",
    galleryTitleEm: "detallar",
    contactLabel: "Keyingi qadam",
    contactTitleEm: "makoningizdan.",
    formNote: "Xabar tanlangan aloqa ilovasida ochiladi; hech narsa avtomatik yuborilmaydi.",
    formRequired: "Barcha maydonlarni to‘ldiring.",
    top: "Yuqoriga",
    menu: "Asosiy navigatsiya",
  },
};
