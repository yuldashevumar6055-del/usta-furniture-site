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
  // approval, recovery, closing the page, inquiries, reminders
  approve: string; pending: string; deleted: string; pendingNote: string;
  forgot: string; recoverTitle: string; recoverHint: string; codeLabel: string; recoverButton: string;
  codeTitle: string; codeText: string; codeSaved: string; account: string; newCode: string; newCodeHint: string;
  closeTitle: string; closeText: string; closeButton: string; closeConfirm: string;
  inquiries: (unseen: number) => string; inquiriesTitle: string; inquiriesEmpty: string; inquiriesHint: string; fresh: string;
  textsReminder: string; textsButton: string;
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
    mySite: "Saytimni ochish", categories: "Turlar (kategoriyalar)", password: "Hisob va parol", workshops: "Ustaxonalar",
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
    approve: "Tasdiqlash", pending: "Tekshiruvda", deleted: "Egasi o‘chirgan",
    pendingNote: "Sahifangiz tekshiruvda: sayt egasi tasdiqlagach, u saytda ko‘rinadi. Hozirdan ishlar va sozlamalarni to‘ldirishingiz mumkin.",
    forgot: "Parolni unutdingizmi?", recoverTitle: "Parolni tiklash", recoverHint: "Ro‘yxatdan o‘tishda berilgan tiklash kodini kiriting va yangi parol o‘ylang.",
    codeLabel: "Tiklash kodi", recoverButton: "Yangi parol o‘rnatish",
    codeTitle: "Tiklash kodingiz", codeText: "Bu kodni yozib qo‘ying yoki suratga oling. Parolni unutsangiz, faqat u bilan yangi parol o‘rnatasiz. Kod boshqa ko‘rsatilmaydi.",
    codeSaved: "Kodni yozib oldim", account: "Hisob va parol", newCode: "Yangi tiklash kodi olish", newCodeHint: "Eski kod ishlamay qoladi. Hozirgi parolni kiriting.",
    closeTitle: "Sahifani yopish", closeText: "Sahifangiz saytdan yo‘qoladi, ishlar 30 kundan keyin butunlay o‘chadi, kirish ham o‘chiriladi.", closeButton: "Sahifani yopish",
    closeConfirm: "Rostdan ham sahifani yopasizmi? Buni qaytarib bo‘lmaydi.",
    inquiries: (n) => (n ? `Mijozlar xabarlari (${n} yangi)` : "Mijozlar xabarlari"), inquiriesTitle: "Mijozlar xabarlari",
    inquiriesEmpty: "Hozircha xabarlar yo‘q.", inquiriesHint: "Saytingizdagi aloqa formasi orqali yuborilgan xabarlar.", fresh: "yangi",
    textsReminder: "Saytingizda hozircha standart matnlar turibdi. Ustaxonangiz haqida o‘z matningizni yozing.", textsButton: "Matnlarni yozish",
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
    mySite: "Открыть мой сайт", categories: "Виды работ (категории)", password: "Аккаунт и пароль", workshops: "Мастерские",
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
    approve: "Одобрить", pending: "На проверке", deleted: "Удалена владельцем",
    pendingNote: "Ваша страница на проверке: после одобрения владельцем сайта она появится на сайте. Работы и настройки можно заполнять уже сейчас.",
    forgot: "Забыли пароль?", recoverTitle: "Восстановление пароля", recoverHint: "Введите код восстановления, который вы получили при регистрации, и придумайте новый пароль.",
    codeLabel: "Код восстановления", recoverButton: "Установить новый пароль",
    codeTitle: "Ваш код восстановления", codeText: "Запишите этот код или сфотографируйте. Если забудете пароль, новый можно поставить только с ним. Код больше не покажется.",
    codeSaved: "Я записал(а) код", account: "Аккаунт и пароль", newCode: "Получить новый код восстановления", newCodeHint: "Старый код перестанет работать. Введите нынешний пароль.",
    closeTitle: "Закрыть страницу", closeText: "Страница пропадёт с сайта, работы удалятся навсегда через 30 дней, вход тоже удалится.", closeButton: "Закрыть страницу",
    closeConfirm: "Точно закрыть страницу? Это нельзя отменить.",
    inquiries: (n) => (n ? `Заявки клиентов (${n} новых)` : "Заявки клиентов"), inquiriesTitle: "Заявки клиентов",
    inquiriesEmpty: "Заявок пока нет.", inquiriesHint: "Сообщения, отправленные через форму связи на вашей странице.", fresh: "новая",
    textsReminder: "На вашей странице пока стандартные тексты. Напишите свои — о вашей мастерской.", textsButton: "Написать тексты",
  },
};
