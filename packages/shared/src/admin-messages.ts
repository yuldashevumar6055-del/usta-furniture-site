// Admin dashboard + error-code texts in Uzbek (Latin, with oʻ gʻ and the tutuq ʼ) and Russian.
// Backend code returns CODES only; every code must have both texts (enforced by tests/unit/i18n.test.ts).
export type Lang = "uz" | "ru";
type Dict = Record<string, string>;

const uz: Dict = {
  "login.title": "Boshqaruv paneli", "nav.projects": "Loyihalar", "nav.inquiries": "Soʻrovlar", "nav.trash": "Savat", "nav.backups": "Zaxira nusxalar", "nav.settings": "Sozlamalar", "nav.audit": "Harakatlar tarixi",
  "action.add_project": "Loyiha qoʻshish", "action.save": "Saqlash", "action.publish": "Eʼlon qilish", "action.unpublish": "Eʼlondan olish", "action.delete": "Oʻchirish", "action.restore": "Qayta tiklash",
  "action.verify_now": "Hozir tekshirish", "action.retry": "Qayta urinish", "action.cancel": "Bekor qilish", "action.finish_upload": "Yuklashni tugatish", "action.download_backup": "Zaxira nusxani yuklab olish",
  "upload.pending": "Kutilmoqda", "upload.uploading": "Yuklanmoqda", "upload.stored": "Yuklandi", "upload.failed": "Xatolik",
  "integrity.unverified": "Tekshirilmagan", "integrity.transport_checked": "Uzatish tekshirildi, toʻliq tekshiruv kutilmoqda", "integrity.verified": "Tekshirildi", "integrity.failed": "Nomuvofiqlik topildi",
  "backup.none": "Nusxa yoʻq", "backup.copied": "Nusxa olindi", "backup.verified": "Nusxa tekshirildi", "backup.failed": "Nusxada xatolik",
  "project.fully_backed_up": "Toʻliq zaxiralangan", "project.originals_pending": "Kutilayotgan asl nusxalar: {n}", "upload.keep_open": "Barcha asl nusxalar saqlanmaguncha sahifani yopmang",
  "confirm.delete": "Loyiha savatga olinadi va 30 kundan keyin ochiq rasmlari oʻchiriladi. Asl nusxalar saqlanib qoladi. Davom etasizmi?",
  "error.translations_incomplete": "Eʼlon qilish uchun ikkala tildagi nom va tavsifni toʻldiring", "error.no_images": "Kamida bitta rasm qoʻshing", "error.variants_not_verified": "Rasm versiyalari hali tayyor emas", "error.database_guard": "Loyihani hozir eʼlon qilib boʻlmaydi",
  "error.not_found": "Topilmadi", "error.already_done": "Bu amal allaqachon bajarilgan yoki bajarilmoqda", "error.wrong_kind": "Yuklash turi mos kelmadi", "error.not_stored": "Asl nusxa hali yuklanmagan", "error.already_queued": "Tekshiruv allaqachon navbatda",
  "error.size_mismatch": "Fayl hajmi mos kelmadi", "error.transfer_corrupt": "Fayl uzatishda buzilgan, qayta yuklang", "error.gps_present": "Rasmda joylashuv maʼlumoti bor", "error.metadata_present": "Ochiq versiyada qoʻshimcha maʼlumotlar (EXIF) bor",
  "error.unsupported_format": "Rasm formati qoʻllab-quvvatlanmaydi", "error.too_large": "Fayl juda katta", "error.empty": "Fayl boʻsh", "error.upload_failed": "Yuklash bajarilmadi, qayta urinib koʻring", "error.session_expired": "Yuklash seansi tugagan, qaytadan boshlang", "error.session_invalid": "Yuklash seansi yaroqsiz",
  "error.unsupported_media_type": "Soʻrov formati qoʻllab-quvvatlanmaydi", "error.rate_limited": "Juda koʻp soʻrov yuborildi, keyinroq urinib koʻring", "error.temporarily_unavailable": "Xizmat vaqtincha ishlamayapti, keyinroq urinib koʻring",
  "error.verify_failed": "Tekshiruv bajarilmadi", "error.verify_mismatch": "Asl nusxa oʻzgargan yoki yoʻqolgan", "error.backup_failed": "Zaxira nusxa olinmadi yoki mos kelmadi", "error.integrity_required": "Avval asl nusxa tekshirilishi kerak",
  "error.auth_denied": "Kirish rad etildi", "error.auth_expired": "Seans tugadi, qaytadan kiring", "error.not_allowed": "Bu elektron pochta manziliga ruxsat berilmagan", "error.bad_password": "Parol notoʻgʻri",
  "error.request_invalid": "Xatolik yuz berdi, sahifani yangilang", "error.name_required": "Ismingizni kiriting", "error.name_too_long": "Ism juda uzun", "error.phone_invalid": "Telefon raqamini toʻliq kiriting", "error.message_required": "Qisqacha yozing", "error.message_too_long": "Xabar juda uzun",
  "error.restore_refused": "Qayta tiklash rad etildi", "error.generic": "Xatolik yuz berdi",
  "error.slug_taken": "Bu manzil (slug) band, boshqasini tanlang", "error.category_not_found": "Kategoriya topilmadi", "error.in_trash": "Loyiha savatda. Avval uni qayta tiklang",
  "error.handle_invalid": "Manzil 3–30 ta lotin harfi, raqam yoki chiziqchadan iborat boʻlsin", "error.handle_reserved": "Bu manzilni olib boʻlmaydi, boshqasini tanlang", "error.handle_taken": "Bu manzil band, boshqasini tanlang",
  "error.workshop_name_invalid": "Ustaxona nomini kiriting (40 belgigacha)", "error.password_short": "Parol kamida 8 belgidan iborat boʻlsin", "error.account_blocked": "Profil bloklangan. Sayt egasiga murojaat qiling",
  "error.category_in_use": "Bu kategoriyada ishlar bor. Avval ularni boshqa kategoriyaga oʻtkazing", "error.too_many_categories": "Kategoriyalar juda koʻp (30 tagacha)", "error.main_workshop": "Asosiy ustaxonani bloklab boʻlmaydi",
  "error.forbidden": "Bu boʻlim faqat sayt egasi uchun", "error.category_name_invalid": "Kategoriya nomini kiriting (40 belgigacha)",
  "error.bad_recovery_code": "Sahifa nomi yoki tiklash kodi notoʻgʻri", "error.too_many_works": "Ishlar soni chegarasiga yetdi (100 tagacha). Eskilarini oʻchiring", "error.too_many_photos": "Bitta ishga 30 tagacha rasm qoʻshish mumkin",
};
const ru: Dict = {
  "login.title": "Панель управления", "nav.projects": "Проекты", "nav.inquiries": "Заявки", "nav.trash": "Корзина", "nav.backups": "Резервные копии", "nav.settings": "Настройки", "nav.audit": "История действий",
  "action.add_project": "Добавить проект", "action.save": "Сохранить", "action.publish": "Опубликовать", "action.unpublish": "Снять с публикации", "action.delete": "Удалить", "action.restore": "Восстановить",
  "action.verify_now": "Проверить сейчас", "action.retry": "Повторить", "action.cancel": "Отмена", "action.finish_upload": "Завершить загрузку", "action.download_backup": "Скачать резервную копию",
  "upload.pending": "Ожидает", "upload.uploading": "Загружается", "upload.stored": "Загружено", "upload.failed": "Ошибка",
  "integrity.unverified": "Не проверено", "integrity.transport_checked": "Передача проверена, ожидается полная проверка", "integrity.verified": "Проверено", "integrity.failed": "Обнаружено несоответствие",
  "backup.none": "Копии нет", "backup.copied": "Копия создана", "backup.verified": "Копия проверена", "backup.failed": "Ошибка копии",
  "project.fully_backed_up": "Полностью сохранено", "project.originals_pending": "Ожидают оригиналов: {n}", "upload.keep_open": "Не закрывайте страницу, пока все оригиналы не сохранены",
  "confirm.delete": "Проект попадёт в корзину, а через 30 дней его публичные фото будут удалены. Оригиналы сохранятся. Продолжить?",
  "error.translations_incomplete": "Для публикации заполните название и описание на обоих языках", "error.no_images": "Добавьте хотя бы одно фото", "error.variants_not_verified": "Версии фото ещё не готовы", "error.database_guard": "Сейчас проект нельзя опубликовать",
  "error.not_found": "Не найдено", "error.already_done": "Это действие уже выполнено или выполняется", "error.wrong_kind": "Не подходит тип загрузки", "error.not_stored": "Оригинал ещё не загружен", "error.already_queued": "Проверка уже в очереди",
  "error.size_mismatch": "Размер файла не совпал", "error.transfer_corrupt": "Файл повредился при передаче, загрузите ещё раз", "error.gps_present": "В фото есть данные о местоположении", "error.metadata_present": "В публичной версии есть метаданные (EXIF)",
  "error.unsupported_format": "Формат изображения не поддерживается", "error.too_large": "Файл слишком большой", "error.empty": "Файл пустой", "error.upload_failed": "Загрузка не удалась, попробуйте ещё раз", "error.session_expired": "Сеанс загрузки истёк, начните заново", "error.session_invalid": "Сеанс загрузки недействителен",
  "error.unsupported_media_type": "Формат запроса не поддерживается", "error.rate_limited": "Слишком много запросов, попробуйте позже", "error.temporarily_unavailable": "Сервис временно недоступен, попробуйте позже",
  "error.verify_failed": "Проверка не выполнена", "error.verify_mismatch": "Оригинал изменился или потерян", "error.backup_failed": "Резервная копия не создана или не совпала", "error.integrity_required": "Сначала нужно проверить оригинал",
  "error.auth_denied": "Доступ запрещён", "error.auth_expired": "Сеанс истёк, войдите снова", "error.not_allowed": "Этому адресу почты доступ не разрешён", "error.bad_password": "Неверный пароль",
  "error.request_invalid": "Произошла ошибка, обновите страницу", "error.name_required": "Введите имя", "error.name_too_long": "Имя слишком длинное", "error.phone_invalid": "Введите номер телефона полностью", "error.message_required": "Напишите коротко", "error.message_too_long": "Сообщение слишком длинное",
  "error.restore_refused": "Восстановление отклонено", "error.generic": "Произошла ошибка",
  "error.slug_taken": "Такой адрес (slug) уже занят, выберите другой", "error.category_not_found": "Категория не найдена", "error.in_trash": "Проект в корзине. Сначала восстановите его",
  "error.handle_invalid": "Адрес: от 3 до 30 латинских букв, цифр или дефисов", "error.handle_reserved": "Этот адрес занять нельзя, выберите другой", "error.handle_taken": "Этот адрес уже занят, выберите другой",
  "error.workshop_name_invalid": "Введите название мастерской (до 40 знаков)", "error.password_short": "Пароль должен быть не короче 8 знаков", "error.account_blocked": "Профиль заблокирован. Обратитесь к владельцу сайта",
  "error.category_in_use": "В этой категории есть работы. Сначала перенесите их в другую категорию", "error.too_many_categories": "Слишком много категорий (до 30)", "error.main_workshop": "Основную мастерскую заблокировать нельзя",
  "error.forbidden": "Этот раздел только для владельца сайта", "error.category_name_invalid": "Введите название категории (до 40 знаков)",
  "error.bad_recovery_code": "Неверное имя страницы или код восстановления", "error.too_many_works": "Достигнут предел работ (до 100). Удалите старые", "error.too_many_photos": "К одной работе можно добавить до 30 фото",
};
export const adminMessages: Record<Lang, Dict> = { uz, ru };

/** Maps every backend code to a message key. Unknown codes fall back to error.generic (and a test fails so we notice). */
const CODE_TO_KEY: Record<string, string> = {
  translations_incomplete: "translations_incomplete", no_images: "no_images", variants_not_verified: "variants_not_verified", database_guard: "database_guard", not_found: "not_found", no_session: "session_invalid", no_job: "not_found",
  wrong_kind: "wrong_kind", not_stored: "not_stored", already_queued: "already_queued", already_done: "already_done", size_mismatch: "size_mismatch",
  checksum_mismatch: "transfer_corrupt", checksum_missing: "transfer_corrupt", storage_rejected_checksum: "transfer_corrupt", composite_etag_mismatch: "transfer_corrupt", part_md5_mismatch: "transfer_corrupt", part_count_mismatch: "transfer_corrupt", post_store_check_failed: "transfer_corrupt",
  gps_present: "gps_present", metadata_present: "metadata_present", unsupported_format: "unsupported_format", too_large: "too_large", empty: "empty",
  unsupported_media_type: "unsupported_media_type", rate_limited: "rate_limited", temporarily_unavailable: "temporarily_unavailable",
  missing_after_put: "upload_failed", storage_rejected_complete: "upload_failed", part_size_too_small: "upload_failed", too_many_parts: "upload_failed", bad_part_size: "upload_failed", bad_part_number: "upload_failed", parts_missing: "upload_failed",
  file_too_large: "too_large", part_size_too_large: "too_large", part_too_large: "too_large",
  session_expired: "session_expired", session_invalid: "session_invalid", job_invalid: "verify_failed", claimed_elsewhere: "already_done", no_original: "verify_mismatch", missing: "verify_mismatch",
  integrity_required: "integrity_required", original_missing: "verify_mismatch", copy_rejected: "backup_failed", backup_missing: "backup_failed",
  auth_denied: "auth_denied", missing_token: "auth_denied", bad_token: "auth_denied", malformed_token: "auth_denied", bad_algorithm: "auth_denied", unknown_key: "auth_denied", bad_signature: "auth_denied", bad_issuer: "auth_denied", bad_audience: "auth_denied", no_email: "auth_denied", not_yet_valid: "auth_denied", expired: "auth_denied", not_allowed: "auth_denied", bad_password: "bad_password",
  request_id_invalid: "request_invalid", lang_invalid: "request_invalid", name_required: "name_required", name_too_long: "name_too_long", phone_invalid: "phone_invalid", message_required: "message_required", message_too_long: "message_too_long",
  target_not_empty: "restore_refused", bad_format: "restore_refused", not_json: "restore_refused",
  checksum_invalid: "transfer_corrupt", slug_taken: "slug_taken", category_not_found: "category_not_found", in_trash: "in_trash", origin_denied: "auth_denied", order_invalid: "request_invalid",
  handle_invalid: "handle_invalid", handle_reserved: "handle_reserved", handle_taken: "handle_taken", name_invalid: "workshop_name_invalid", password_short: "password_short",
  account_blocked: "account_blocked", category_in_use: "category_in_use", too_many_categories: "too_many_categories", main_workshop: "main_workshop", forbidden: "forbidden",
  category_name_invalid: "category_name_invalid", bad_recovery_code: "bad_recovery_code", too_many_works: "too_many_works", too_many_photos: "too_many_photos",
};
export function normalizeCode(code: string): string {
  if (/^part_\d+_md5_mismatch$/.test(code)) return "part_md5_mismatch";
  if (/^already_(?!queued|done)/.test(code)) return "already_done";
  if (/^session_(?!expired|invalid)/.test(code)) return "session_invalid";
  if (/^job_/.test(code)) return "job_invalid";
  if (/^(missing_table|count_mismatch)_/.test(code)) return "target_not_empty" in CODE_TO_KEY ? "bad_format" : code;
  return code;
}
export const isKnownCode = (code: string) => normalizeCode(code) in CODE_TO_KEY;
export function messageForCode(lang: Lang, code: string): string {
  const key = CODE_TO_KEY[normalizeCode(code)] ?? "generic";
  return adminMessages[lang][`error.${key}`] ?? adminMessages[lang]["error.generic"];
}
export const t = (lang: Lang, key: string, vars: Record<string, string | number> = {}) =>
  (adminMessages[lang][key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
