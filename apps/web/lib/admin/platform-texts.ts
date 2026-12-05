// Wording of the platform parts of the admin panel (workshop login and registration, categories, own password, the
// developer's list of workshops), in Uzbek and Russian. Short, plain, no technical terms.
import type { AdminLang } from "./texts.ts";

interface PlatformTexts {
  // login and registration
  loginTab: string; registerTab: string; loginHint: string; loginLabel: string; loginPlaceholder: string;
  sharedHint: string; developerLogin: string;
  registerTitle: string; registerHint: string; nameLabel: string; namePlaceholder: string;
  handleLabel: string; handleHint: (address: string) => string; phoneLabel: string; passwordNew: string; passwordHint: string;
  registerButton: string; registering: string;
  // header and list
  mySite: string; categories: string; password: string; workshops: string;
  actingAs: (name: string) => string; stopActing: string;
  // categories
  categoriesTitle: string; categoriesHint: string; categoryUz: string; categoryRu: string; addCategory: string;
  rename: string; remove: string; save: string; cancel: string; up: string; down: string;
  worksIn: (n: number) => string; confirmRemove: string;
  // own password
  passwordTitle: string; currentPassword: string; newPassword: string; passwordChanged: string; change: string;
  // developer panel
  workshopsTitle: string; workshopsHint: string; status: Record<"active" | "blocked", string>;
  block: string; unblock: string; resetPassword: string; resetPrompt: (name: string) => string; resetDone: string;
  open: string; manage: string; worksCount: (all: number, published: number) => string; lastLogin: string; never: string;
  confirmBlock: (name: string) => string; done: string;
}

export const platformTexts: Record<AdminLang, PlatformTexts> = {
  uz: {
    loginTab: "Kirish", registerTab: "Sahifa ochish",
    loginHint: "Ustaxona sahifasining manzil nomi va parolini kiriting.",
    loginLabel: "Sahifa nomi", loginPlaceholder: "masalan: oq-mebel",
    sharedHint: "Sayt egasi: sahifa nomini bo‘sh qoldiring va umumiy parolni kiriting.",
    developerLogin: "Dasturchi sifatida kirish",
    registerTitle: "O‘z sahifangizni oching",
    registerHint: "Bepul. Ro‘yxatdan o‘tgach, ishlaringizni rasmlari bilan joylaysiz — ular sizning sahifangizda ko‘rinadi.",
    nameLabel: "Ustaxona nomi", namePlaceholder: "masalan: Oq Mebel",
    handleLabel: "Sahifa manzili", handleHint: (a) => `Sahifangiz: ${a}. Faqat lotin harflari, raqamlar va “-”, 3–30 ta belgi.`,
    phoneLabel: "Telefon", passwordNew: "Parol", passwordHint: "Kamida 8 ta belgi. Uni eslab qoling.",
    registerButton: "Sahifa ochish", registering: "Ochilmoqda…",
    mySite: "Saytimni ochish", categories: "Turlar (kategoriyalar)", password: "Parolni almashtirish", workshops: "Ustaxonalar",
    actingAs: (n) => `Siz “${n}” ustaxonasi nomidan ishlayapsiz.`, stopActing: "O‘z panelimga qaytish",
    categoriesTitle: "Ish turlari", categoriesHint: "Ishlaringiz saytda shu turlar bo‘yicha ajratiladi. Nomini o‘zgartiring, qo‘shing yoki tartibini almashtiring.",
    categoryUz: "Nomi (o‘zbekcha)", categoryRu: "Nomi (ruscha, ixtiyoriy)", addCategory: "+ Tur qo‘shish",
    rename: "Nomini o‘zgartirish", remove: "O‘chirish", save: "Saqlash", cancel: "Bekor qilish", up: "Yuqoriga", down: "Pastga",
    worksIn: (n) => `${n} ta ish`, confirmRemove: "Bu turni o‘chirasizmi?",
    passwordTitle: "Parolni almashtirish", currentPassword: "Hozirgi parol", newPassword: "Yangi parol (kamida 8 ta belgi)",
    passwordChanged: "Parol almashtirildi.", change: "Almashtirish",
    workshopsTitle: "Barcha ustaxonalar", workshopsHint: "Har bir ustaxonaning o‘z sahifasi va o‘z paneli bor. Bu yerda faqat siz ko‘rasiz.",
    status: { active: "Faol", blocked: "Bloklangan" },
    block: "Bloklash", unblock: "Blokdan chiqarish", resetPassword: "Yangi parol berish",
    resetPrompt: (n) => `“${n}” uchun yangi parol (kamida 8 ta belgi):`, resetDone: "Yangi parol o‘rnatildi. Uni egasiga ayting.",
    open: "Sahifani ochish", manage: "Uning panelida ishlash",
    worksCount: (a, p) => `${a} ta ish, saytda ${p}`, lastLogin: "Oxirgi kirish", never: "hali kirmagan",
    confirmBlock: (n) => `“${n}” bloklansinmi? Sahifasi saytdan yo‘qoladi va u kira olmaydi.`, done: "Bajarildi.",
  },
  ru: {
    loginTab: "Войти", registerTab: "Открыть страницу",
    loginHint: "Введите имя страницы мастерской и пароль.",
    loginLabel: "Имя страницы", loginPlaceholder: "например: oq-mebel",
    sharedHint: "Владелец сайта: оставьте имя страницы пустым и введите общий пароль.",
    developerLogin: "Войти как разработчик",
    registerTitle: "Откройте свою страницу",
    registerHint: "Бесплатно. После регистрации выкладывайте работы с фотографиями — они появятся на вашей странице.",
    nameLabel: "Название мастерской", namePlaceholder: "например: Ок Мебель",
    handleLabel: "Адрес страницы", handleHint: (a) => `Ваша страница: ${a}. Только латиница, цифры и «-», 3–30 символов.`,
    phoneLabel: "Телефон", passwordNew: "Пароль", passwordHint: "Не меньше 8 символов. Запомните его.",
    registerButton: "Открыть страницу", registering: "Открываем…",
    mySite: "Открыть мой сайт", categories: "Виды работ (категории)", password: "Сменить пароль", workshops: "Мастерские",
    actingAs: (n) => `Вы работаете от имени мастерской «${n}».`, stopActing: "Вернуться в свою панель",
    categoriesTitle: "Виды работ", categoriesHint: "По этим видам работы разделяются на сайте. Переименуйте, добавьте или поменяйте порядок.",
    categoryUz: "Название (по-узбекски)", categoryRu: "Название (по-русски, необязательно)", addCategory: "+ Добавить вид",
    rename: "Переименовать", remove: "Удалить", save: "Сохранить", cancel: "Отмена", up: "Выше", down: "Ниже",
    worksIn: (n) => `работ: ${n}`, confirmRemove: "Удалить этот вид?",
    passwordTitle: "Смена пароля", currentPassword: "Нынешний пароль", newPassword: "Новый пароль (не меньше 8 символов)",
    passwordChanged: "Пароль изменён.", change: "Сменить",
    workshopsTitle: "Все мастерские", workshopsHint: "У каждой мастерской своя страница и своя панель. Этот список видите только вы.",
    status: { active: "Работает", blocked: "Заблокирована" },
    block: "Заблокировать", unblock: "Разблокировать", resetPassword: "Дать новый пароль",
    resetPrompt: (n) => `Новый пароль для «${n}» (не меньше 8 символов):`, resetDone: "Новый пароль установлен. Сообщите его владельцу.",
    open: "Открыть страницу", manage: "Работать в его панели",
    worksCount: (a, p) => `работ: ${a}, на сайте: ${p}`, lastLogin: "Последний вход", never: "ещё не входил",
    confirmBlock: (n) => `Заблокировать «${n}»? Страница пропадёт с сайта, и владелец не сможет войти.`, done: "Готово.",
  },
};
