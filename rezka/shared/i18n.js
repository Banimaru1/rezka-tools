// Язык интерфейса Rezka Tools. Исходные строки — русские; ключ словаря = русская строка целиком.
//   T("Скорость {n}×", { n: 1.25 })  →  «Скорость 1.25×» или «Speed 1.25×»
// Выбор: rz_settings.lang = "auto" | "ru" | "en" (переключатель RU / EN в шапке журнала). "auto" — русский, если язык браузера
// ru/uk/be/kk, иначе английский. Без chrome.i18n (тестовые страницы) "auto" = русский.
// Новая строка в интерфейсе: обернуть в T("…") и добавить перевод в EN ниже (строку без перевода T вернёт как есть).
(function (g) {
  "use strict";
  if (g.RZ_I18N) return;

  const EN = {
    // ---------- общее ----------
    "{n} с": "{n} s",
    "{s} с": "{s} s",
    "{n} мс": "{n} ms",
    "{n} мин": "{n} min",
    "{n} МБ": "{n} MB",
    "{n} Мбит/с": "{n} Mbps",
    "с": "s",
    "мс": "ms",
    "МБ": "MB",
    "Мбит/с": "Mbps",
    "{h} ч {m} мин": "{h} h {m} min",
    "{m} мин {s} с": "{m} min {s} s",
    "Вкл": "On",
    "Выкл": "Off",
    "Включена": "On",
    "есть": "set",
    "Ошибка": "Error",
    "Сбросить": "Reset",
    "Предзагрузка": "Prefetch",
    "Буферизаций": "Stalls",
    "Память вкладки": "Tab memory",
    "Качество": "Quality",
    "Журнал": "Log",
    "Модули": "Modules",
    "по соседству": "a nearby one",

    // ---------- каталог модулей (registry.js) ----------
    "Пропуск заставок и титров": "Skip intros and credits",
    ["Берёт таймкоды заставки, пересказа «Ранее в сериале», титров и анонса из открытых баз IntroDB и SkipDB " +
      "(по IMDb ID со страницы rezka) и показывает кнопку пропуска (Enter — нажать её). Сдвиг для озвучки — во всплывающем окне расширения."]:
      "Gets intro, “Previously on” recap, credits and preview timestamps from the open IntroDB and SkipDB databases " +
      "(by the IMDb ID on the rezka page) and shows a skip button (Enter presses it). Per-dub offset is in the extension popup.",
    "Заставку пропускать сразу, без кнопки": "Skip the intro right away, without the button",
    "Пересказ «Ранее в сериале» пропускать сразу": "Skip the “Previously on” recap right away",
    "Титры пропускать сразу (сразу следующая серия)": "Skip the credits right away (straight to the next episode)",
    "На титрах в конце серии предлагать следующую серию": "Offer the next episode during the end credits",
    "На титрах включать следующую серию сама, с обратным отсчётом": "Play the next episode at the credits automatically, with a countdown",
    "Обратный отсчёт до следующей серии, секунд": "Countdown to the next episode, seconds",
    "Показывать отметки на полосе перемотки плеера": "Show marks on the player's seek bar",
    "Нет отметок у серии — брать заставку соседней серии (примерно, без автопропуска)":
      "No marks for the episode — borrow the intro from a nearby episode (approximate, no auto-skip)",
    "Источник: IntroDB": "Source: IntroDB",
    "Источник: SkipDB": "Source: SkipDB",
    "Плеер: меню, таймер сна, клавиши": "Player: menu, sleep timer, hotkeys",
    ["Добавляет в меню шестерёнки плеера «Таймер сна», «Ровную громкость» (тихие диалоги громче, взрывы тише), " +
      "«Картинку» (яркость и контраст) и «Мои отметки» для серий без таймкодов. Клавиши: S — пропустить, N — следующая серия, " +
      "Shift+← / Shift+→ — прыжок, [ и ] — скорость. Скорость запоминается для каждого сериала."]:
      "Adds “Sleep timer”, “Volume leveling” (quiet dialogue louder, explosions quieter), “Picture” (brightness and contrast) and “My marks” for episodes " +
      "without timestamps to the player's gear menu. Keys: S — skip, N — next episode, Shift+← / Shift+→ — jump, " +
      "[ and ] — speed. Speed is remembered for each series.",
    "Пункты в меню шестерёнки плеера": "Items in the player's gear menu",
    "Горячие клавиши": "Hotkeys",
    "Прыжок Shift+← / Shift+→, секунд": "Shift+← / Shift+→ jump, seconds",
    "Запоминать скорость для каждого сериала": "Remember speed for each series",
    "Каталог: рейтинги, страны, просмотренное": "Catalog: ratings, countries, watched titles",
    ["На карточках фильмов и сериалов показывает рейтинги Кинопоиска и IMDb — их отдаёт сама rezka. Просмотренное приглушает, " +
      "у начатого пишет, где вы остановились. Может скрывать фильмы выбранных стран."]:
      "Shows Kinopoisk and IMDb ratings on movie and series cards (rezka itself provides them). Dims what you have watched and " +
      "shows where you stopped. Can hide titles from chosen countries.",
    "Рейтинги на карточках": "Ratings on cards",
    "Приглушать просмотренное и показывать, где остановились": "Dim watched titles and show where you stopped",
    "Скрывать фильмы и сериалы по стране": "Hide movies and series by country",
    "Какие страны скрывать, через запятую": "Countries to hide, comma-separated (in Russian, as on the site)",
    "Например: Турция, Индия": "For example: Турция, Индия",
    "КП": "KP",
    "Просмотрено {n}%": "Watched {n}%",
    "{s} сезон, {e} серия": "S{s} E{e}",
    "Скрыто по стране: {n}": "Hidden by country: {n}",
    "Скрыть снова": "Hide again",
    "Показать": "Show",
    "Новые серии": "New episodes",
    ["Кнопка «Сообщать о новых сериях» на странице сериала. Когда серия выйдет в выбранной озвучке, появится уведомление. " +
      "Работает, пока открыт браузер и вы вошли на rezka. Список сериалов — в окне расширения."]:
      "A “Notify me about new episodes” button on the series page. You get a notification when an episode comes out in the selected dub. " +
      "Works while the browser is open and you are signed in to rezka. The list of series is in the extension popup.",
    "Проверять раз в N часов": "Check every N hours",
    "Сообщать о новых сериях": "Notify me about new episodes",
    "Сообщим о новой серии": "You will be notified",
    "Озвучка: {d}. Нажмите, чтобы не следить": "Dub: {d}. Click to stop following",
    "Уведомление, когда серия выйдет в озвучке «{d}»": "A notification when an episode comes out in the “{d}” dub",
    "Проверить сейчас": "Check now",
    "Новых серий пока нет": "No new episodes yet",
    "Не следить": "Stop following",
    "новая": "new",
    "вся вкладка": "fill tab",
    "rezka просит войти на сайт — проверить серии не получилось": "rezka asks you to sign in, so new episodes could not be checked",
    "rezka не ответила — попробую позже": "rezka did not respond, will try again later",
    "Просмотр: качество, громкость, ускорение": "Viewing: quality, volume, speed-up",
    ["Показывает в меню шестерёнки настоящее качество видео: бывает, что выбрано 1080p, а идёт 1280×640. Запоминает громкость " +
      "для каждого сериала. Удерживайте пробел — видео ускорится, пока не отпустите. T — плеер на всю вкладку, Esc — обратно."]:
      "Shows the real video quality in the gear menu: sometimes 1080p is selected but the video is 1280×640. Remembers the volume " +
      "for each series. Hold Space to speed up until you let go. T fills the tab with the player, Esc goes back.",
    "Показывать настоящее качество": "Show the real quality",
    "Запоминать громкость для каждого сериала": "Remember volume for each series",
    "Ускорять, пока нажат пробел": "Speed up while Space is held",
    "Скорость при удержании пробела": "Speed while Space is held",
    "Плеер на всю вкладку (клавиша T)": "Player fills the tab (T key)",
    "на деле {q}": "actually {q}",
    "Выбрано {a}, на самом деле {b} ({w}×{h})": "Selected {a}, actually {b} ({w}×{h})",
    "Громкость для сериала: {n}%": "Volume for this series: {n}%",
    "Ускорение {n}×": "Speeding up {n}×",
    "На всю вкладку": "Fill the tab",
    "Плеер на всю вкладку. Esc — выйти": "Player fills the tab. Esc to exit",
    "Ровная громкость (меняется и в меню плеера)": "Volume leveling (also in the player menu)",
    "Синхронизация между компьютерами": "Sync between computers",
    ["Настройки, сдвиги озвучек, свои отметки и скорость сериалов хранятся в аккаунте Chrome " +
      "и появляются на других компьютерах, где вы вошли в тот же аккаунт с включённой синхронизацией."]:
      "Settings, dub offsets, your own marks and per-series speed are stored in your Chrome account " +
      "and show up on other computers signed in to the same account with sync turned on.",
    "Журнал сети и плеера": "Network and player log",
    ["Пишет буферизации, скорость загрузки сегментов, ошибки запросов, пинг до интернета/CDN/сайта, " +
      "состояние плеера и память вкладки. Смотреть — «Журнал» в попапе."]:
      "Records stalls, segment download speed, request errors, ping to the internet/CDN/site, " +
      "player state and tab memory. To view it — “Log” in the popup.",
    "Снимок состояния плеера, раз в N секунд": "Player state snapshot, every N seconds",
    "Пинг интернета, CDN и сайта, раз в N секунд": "Ping the internet, CDN and site, every N seconds",
    "Индикатор на странице": "On-page indicator",
    ["Маленькая плашка в углу страницы: сколько секунд видео загружено вперёд, скорость CDN, пинг. " +
      "Краснеет во время буферизации. Клик — подробнее, Alt+L — показать/спрятать на этой вкладке."]:
      "A small badge in the page corner: seconds of video buffered ahead, CDN speed, ping. " +
      "Turns red while buffering. Click — details, Alt+L — show/hide on this tab.",
    "Показывать сразу (иначе — только по Alt+L)": "Show right away (otherwise only with Alt+L)",
    "Сразу показывать развёрнутым": "Show expanded right away",
    "Параллельная предзагрузка видео": "Parallel video prefetch",
    ["Плеер качает куски видео по одному, а сервер rezka отдаёт одно соединение медленно (~4 Мбит/с). " +
      "Модуль заранее качает следующие куски параллельно и отдаёт их плееру из памяти. " +
      "Помогает, если сервер ограничивает каждое соединение, а не весь канал, — это видно в журнале («Предзагрузка»)."]:
      "The player downloads video segments one at a time, and the rezka server is slow on a single connection (~4 Mbps). " +
      "This module fetches the next segments in parallel ahead of time and hands them to the player from memory. " +
      "It helps when the server limits each connection rather than the whole line — the log shows it (“Prefetch”).",
    "Сколько кусков качать параллельно наперёд": "How many segments to fetch ahead in parallel",
    "Без рекламы": "No ads",
    ["Убирает рекламу на rezka: ролик перед серией и посреди неё, баннеры вокруг плеера и внизу экрана, рекламный фон сайта. " +
      "После переключения обновите страницу."]:
      "Removes ads on rezka: the video before and in the middle of an episode, banners around the player and at the bottom " +
      "of the screen, and the site's ad background. Reload the page after switching.",
    "Ролики в плеере": "Video ads in the player",
    "Баннеры и рекламный фон": "Banners and ad background",
    "Защита от сбоев CDN": "CDN failure protection",
    "Кнопка пропуска при смене серии": "Skip button on episode change",
    "Больше не мелькает по отметкам прошлой серии, пока новая загружается.": "It no longer flashes from the previous episode's marks while the new one loads.",
    "Плеер на всю вкладку": "Player on the whole tab",
    "После T или Esc страница остаётся на плеере, а не прыгает наверх.": "After T or Esc the page stays at the player instead of jumping to the top.",
    "Каталог и HDrezka Improvement": "The catalog and HDrezka Improvement",
    "Со скриптом HDrezka Improvement снова три карточки в ряд, а горячие обновления — справа.": "With the HDrezka Improvement script you get three cards per row again and hot updates on the right.",
    "Рейтинги не дублируются": "No duplicate ratings",
    "Если этот скрипт уже показал IMDb под карточкой, на обложке его нет.": "If that script already shows IMDb under a card, the cover doesn't repeat it.",
    "Уведомления о новых сериях": "New episode notifications",
    "Кнопка на странице сериала. Сообщим, когда серия выйдет в вашей озвучке.": "A button on the series page. You'll know when an episode is out in your dub.",
    "Настоящее качество видео": "Actual video quality",
    "Выбрано 1080p, а идёт 720p? Теперь это видно в меню шестерёнки.": "Picked 1080p but getting 720p? The gear menu now tells you.",
    "Рейтинги и просмотренное в каталоге": "Ratings and watched titles in the catalog",
    "Кинопоиск и IMDb на карточках. Ненужные страны можно скрыть в «Модулях».": "Kinopoisk and IMDb on the cards. You can hide countries in Modules.",
    "Пробел и клавиша T": "Space and the T key",
    "Удерживайте пробел — ускорение 2×. T — плеер на всю вкладку.": "Hold Space for 2× speed. T expands the player to the whole tab.",
    "Ровная громкость и для mp4": "Volume leveling for mp4 too",
    "Работает, даже когда серия идёт одним файлом, а не кусками.": "It works even when an episode plays as a single file, not in segments.",
    "Сбой сервера почти не заметен": "Server failures barely show",
    "Видео сразу берётся с запасного сервера, без остановки.": "Video comes from the backup server right away, without stopping.",
    "Быстрый возврат": "Quick return",
    "Если плеер ушёл на mp4, обратно — за полсекунды, а не через минуту.": "If the player fell back to mp4, it returns in half a second instead of a minute.",
    ["Если сервер видео сбоит, модуль сразу берёт тот же кусок с запасного. Когда не отвечают оба, плеер rezka " +
      "переходит на цельный mp4, где буфер всего несколько секунд: модуль ускоряет этот переход и возвращает загрузку " +
      "кусками, как только сервер ожил, — на той же секунде и без перезагрузки."]:
      "When the video server fails, this module takes the same segment from the backup server right away. If neither " +
      "responds, the rezka player falls back to a whole mp4 with a buffer of only a few seconds: the module speeds up " +
      "that switch and restores segmented loading as soon as the server is back, at the same second, without reloading.",
    "При сбое брать видео с запасного сервера и не бросать загрузку": "On failure, use the backup server and keep loading",
    "Возвращать загрузку кусками, если плеер ушёл на mp4": "Restore segmented loading if the player fell back to mp4",

    // ---------- кнопка пропуска (content/modules/skip.js) ----------
    "Пропустить пересказ": "Skip recap",
    "Пропустить заставку": "Skip intro",
    "Пропустить титры": "Skip credits",
    "Пропустить анонс": "Skip preview",
    "Отмена": "Cancel",
    "Следующая серия через {n}": "Next episode in {n}",
    "Следующая серия": "Next episode",
    "Примерно: отметка взята у серии {ep}": "Approximate: mark borrowed from episode {ep}",

    // ---------- плеер (content/modules/player.js) ----------
    "Ровная громкость недоступна для этого видео": "Volume leveling isn't available for this video",
    "Ровная громкость: вкл": "Volume leveling: on",
    "Ровная громкость: выкл": "Volume leveling: off",
    "Ровная громкость": "Volume leveling",
    "конец серии": "end of episode",
    "{n} серии": "{n} episodes",
    "Таймер сна": "Sleep timer",
    "Таймер сна выключен": "Sleep timer off",
    "Таймер сна: {v}": "Sleep timer: {v}",
    "Таймер сна: спокойной ночи": "Sleep timer: good night",
    "Скорость для сериала: {n}×": "Speed for this series: {n}×",
    "Нет данных о серии (IMDb) — отметку не к чему привязать": "No episode data (IMDb) — nothing to attach the mark to",
    "Сначала отметьте начало заставки": "Mark the start of the intro first",
    "Конец пересказа": "Recap end",
    "Начало титров": "Credits start",
    "Мои отметки серии стёрты": "My marks for this episode cleared",
    "Начало заставки": "Intro start",
    "Конец заставки": "Intro end",
    "{what}: {t} — сохранено": "{what}: {t} — saved",
    "Пропущено": "Skipped",
    "Сейчас нечего пропускать": "Nothing to skip right now",
    "Это последняя серия": "This is the last episode",
    "Скорость {n}×": "Speed {n}×",
    "Мои отметки": "My marks",
    "{n} минут": "{n} minutes",
    "1 час": "1 hour",
    "1,5 часа": "1.5 hours",
    "До конца серии": "Until the end of the episode",
    "Ещё 2 серии": "2 more episodes",
    "Ещё 3 серии": "3 more episodes",
    "Осталось {v}": "{v} left",
    "Заставка началась — сейчас": "Intro started — now",
    "Заставка кончилась — сейчас": "Intro ended — now",
    "Пересказ кончился — сейчас": "Recap ended — now",
    "Титры начались — сейчас": "Credits started — now",
    "Стереть отметки этой серии": "Clear marks for this episode",

    // ---------- защита от сбоев CDN ----------
    "CDN снова отвечает — видео опять грузится кусками": "CDN is back — video loads in segments again",

    // ---------- индикатор (content/modules/hud.js) ----------
    "Rezka: журнал сети. Клик — подробнее, Alt+L — спрятать/показать": "Rezka: network log. Click — details, Alt+L — hide/show",
    "нет связи": "no connection",
    "{n} с назад": "{n} s ago",
    "{n} мин назад": "{n} min ago",
    "● rezka-лог: жду плеер…": "● rezka log: waiting for the player…",
    "буферизация…": "buffering…",
    "буфер {n} с": "buffer {n} s",
    "пинг {n}": "ping {n}",
    "Интернет (Google)": "Internet (Google)",
    "Сайт": "Site",
    "{n}, всего {s} с": "{n}, {s} s in total",
    "Последняя": "Last",
    "{agg} Мбит/с всего, {per} на запрос, одиночный {solo}": "{agg} Mbps total, {per} per request, single {solo}",
    "ускорение ×{n}": "speed-up ×{n}",
    "нет данных": "no data",
    "Пропущено кадров": "Dropped frames",
    "{n} из {of}": "{n} of {of}",
    "Сеть браузера": "Browser network",
    "онлайн": "online",
    "ОФЛАЙН": "OFFLINE",

    // ---------- всплывающее окно (ui/popup.*) ----------
    "Пересказ": "Recap",
    "Заставка": "Intro",
    "Титры": "Credits",
    "Анонс": "Preview",
    "Мои": "Mine",
    "фон": "background",
    "есть: {n}": "found: {n}",
    "ошибка: {e}": "error: {e}",
    "выключен": "off",
    "нет ответа": "no response",
    "нет отметок": "no marks",
    "версия {v}": "version {v}",
    "не rezka": "not rezka",
    "Откройте серию на rezka": "Open an episode on rezka",
    "Здесь появятся таймкоды заставки и титров.": "Intro and credits timestamps will appear here.",
    "ждёт видео": "waiting for video",
    "Запустите серию": "Start the episode",
    "Таймкоды найдутся, когда плеер загрузит видео.": "Timestamps will be found once the player loads the video.",
    "Без названия": "Untitled",
    "Сезон {s} · серия {e}": "Season {s} · episode {e}",
    "нет IMDb": "no IMDb",
    "На странице нет ссылки на IMDb — не по чему искать таймкоды.": "The page has no IMDb link — nothing to look timestamps up by.",
    "активно": "active",
    "Примерно: отметка серии {ep}, без автопропуска": "Approximate: mark from episode {ep}, no auto-skip",
    "Для этой серии в базах пока нет отметок.": "The databases have no marks for this episode yet.",
    "эта озвучка": "this dub",
    "Сбросить сдвиг": "Reset offset",
    "Последний просмотр {n} мин": "Last session {n} min",
    "подвисаний {n}": "{n} stalls",
    "без подвисаний": "no stalls",
    "Сдвиг озвучки": "Dub offset",
    "Студия добавила свою заставку и кнопка появляется не вовремя — сдвиньте все отметки для этой озвучки. Клик по числу — сброс.":
      "The studio added its own intro and the button shows up at the wrong time — shift all marks for this dub. Click the number to reset.",
    "0 с": "0 s",
    "Пропускать заставку сразу": "Skip the intro automatically",
    "Пропускать пересказ сразу": "Skip the recap automatically",
    "На титрах включать следующую серию": "Play the next episode at the credits",
    "Клавиши работают на странице серии, когда курсор не в поле ввода": "Keys work on an episode page when the cursor isn't in a text field",
    "пропуск": "skip",
    "далее": "next",
    "прыжок": "jump",
    "скорость": "speed",
    "Сеть ПК": "PC network",
    "Таймкоды:": "Timestamps:",

    // ---------- журнал: страница (ui/log.html) ----------
    "Rezka Tools — журнал и настройки": "Rezka Tools — log and settings",
    "журнал и настройки": "log and settings",
    "Интернет на ПК": "PC internet",
    "показывать страницы без видео": "show pages without video",
    "обновлять каждые 5 с": "refresh every 5 s",
    "CSV из tools\\netwatch.ps1 — наложить на график": "CSV from tools\\netwatch.ps1 — overlay it on the chart",
    "Наложить лог ПК…": "Overlay PC log…",
    "Экспорт JSON": "Export JSON",
    "Удалить сессию": "Delete session",
    "Пока пусто. Перезагрузите вкладку с rezka и включите серию — журнал начнёт писаться сам.":
      "Nothing here yet. Reload the rezka tab and play an episode — the log will start recording by itself.",
    "Красные полосы — буферизации, серые — перемотка. Красные метки сверху — ошибки запросов, синие пунктиры — смена серии/озвучки.":
      "Red bands — stalls, grey — seeking. Red ticks on top — request errors, blue dashed lines — episode/dub change.",
    "Важное": "Key events",
    "Только буферизации": "Stalls only",
    "Только ошибки": "Errors only",
    "Все события": "All events",
    "Время": "Time",
    "От начала": "Since start",
    "Событие": "Event",
    "Подробности": "Details",
    "Модули включаются и настраиваются здесь — на открытых страницах rezka изменения применяются сразу.":
      "Turn modules on and set them up here — changes apply to open rezka pages right away.",
    "Стереть весь журнал": "Clear the whole log",
    "Лог интернета на самом компьютере": "Internet log on the computer itself",
    ["Браузер не умеет пинговать роутер, поэтому для этого есть отдельный скрипт. Он раз в 2 секунды пингует " +
      "роутер, 1.1.1.1, 8.8.8.8 и (если указать) сервер CDN rezka, пишет уровень Wi-Fi и сохраняет всё в CSV. " +
      "Потом этот CSV можно наложить на график во вкладке «Журнал» — будет видно, совпадают ли буферизации с потерями на ПК."]:
      "A browser can't ping your router, so there is a separate script for that. Every 2 seconds it pings the router, " +
      "1.1.1.1, 8.8.8.8 and (if given) the rezka CDN server, records the Wi-Fi signal and saves everything to a CSV. " +
      "You can then overlay that CSV on the chart in the “Log” tab to see whether stalls line up with losses on the PC.",
    "Запустите": "Run",
    "из папки расширения (двойной клик) перед просмотром.": "from the extension folder (double-click) before watching.",
    "Или с CDN из последней сессии — команда для PowerShell:": "Or with the CDN from the last session — a PowerShell command:",
    "Скопировать команду": "Copy command",
    "Логи складываются в": "Logs are saved to",
    ". Остановить — Ctrl+C или закрыть окно.": ". To stop — Ctrl+C or close the window.",

    // ---------- журнал: анализ и карточки (ui/log.js) ----------
    "сбой": "failure",
    "ошибка видео {code}": "video error {code}",
    "Первичная загрузка видео": "Initial video loading",
    "Сеть самого ПК: в логе ПК {n} потерь/скачков пинга (роутер или провайдер)": "The PC's own network: {n} losses/ping spikes in the PC log (router or ISP)",
    "Интернет в целом: в этот момент тормозил и пинг до Google": "The internet as a whole: ping to Google was slow at that moment too",
    "Браузер видел, что сеть пропала (offline)": "The browser saw the network go down (offline)",
    "CDN ответил HTTP {st} ({h}) — ссылка на поток могла устареть или сервер отказал": "CDN answered HTTP {st} ({h}) — the stream link may have expired or the server refused",
    "Обрыв связи с сервером видео: {err} ({h})": "Connection to the video server dropped: {err} ({h})",
    "Сервер видео (CDN) не отвечал, а интернет работал": "The video server (CDN) wasn't responding while the internet worked",
    "Медленный CDN rezka: {tp} Мбит/с при обычных {med}, пинг CDN {ping} мс — интернет при этом в норме": "Slow rezka CDN: {tp} Mbps vs the usual {med}, CDN ping {ping} ms — the internet was fine",
    "Видео встало при заполненном буфере — браузер/плеер, а не сеть": "The video froze with a full buffer — the browser/player, not the network",
    "Вкладка была свёрнута — браузер мог придержать загрузку": "The tab was minimized — the browser may have throttled loading",
    "За минуту до буферизации не пришло ни одного сегмента — сервер видео молчал": "Not a single segment arrived in the minute before the stall — the video server was silent",
    "Явной причины в данных не видно": "No obvious cause in the data",
    "{name}: первые 30 мин {a} {unit} → после часа {b} {unit}": "{name}: first 30 min {a} {unit} → after an hour {b} {unit}",
    "Скорость CDN": "CDN speed",
    "Ожидание первого байта сегмента": "Segment time to first byte",
    "Пинг CDN": "CDN ping",
    "Пинг интернета": "Internet ping",
    "Со временем деградирует именно сервер видео (CDN), интернет стабилен.": "Over time it is the video server (CDN) that degrades; the internet is stable.",
    "Со временем растёт пинг интернета в целом — смотрите лог ПК (роутер/провайдер).": "Over time the overall internet ping grows — check the PC log (router/ISP).",
    "Растёт память вкладки — возможно, тормозит сам браузер; попробуйте перезагрузить вкладку при проблеме.": "Tab memory keeps growing — the browser itself may be slowing down; try reloading the tab when it happens.",
    "буф. {n}": "stalls {n}",
    "Длительность сессии": "Session length",
    "всего ждали {d}": "{d} of waiting in total",
    "Скорость CDN (медиана)": "CDN speed (median)",
    "{n} сегментов": "{n} segments",
    "сбоев: {n}": "failures: {n}",
    "Ошибки запросов": "Request errors",
    "смен IP CDN: {n}": "CDN IP changes: {n}",
    "ещё хостов: {n}": "other hosts: {n}",
    "Смотрели (≈)": "Watched (≈)",
    "перемоток: {n}": "seeks: {n}",
    "всего {agg} Мбит/с, одно соединение {solo}; из кэша {hit}%": "{agg} Mbps total, single connection {solo}; from cache {hit}%",
    "Буферизаций в этой сессии не было.": "No stalls in this session.",
    "Буферизаций: {n}. По причинам:": "Stalls: {n}. By cause:",
    "Первая буферизация через {d} после начала.": "First stall {d} after the start.",
    "Пока мало данных: нужна хотя бы одна загрузка без соседей, чтобы сравнить.": "Not enough data yet: at least one download with no parallel neighbours is needed to compare.",
    "Работает: параллельно сервер отдаёт {agg} Мбит/с против {solo} у одного соединения (×{gain}).": "It works: in parallel the server delivers {agg} Mbps vs {solo} on a single connection (×{gain}).",
    "Почти не помогает (×{gain}): сервер, похоже, ограничивает весь адрес, а не каждое соединение. Модуль можно выключить во вкладке «Модули».":
      "Barely helps (×{gain}): the server seems to limit the whole address, not each connection. You can turn the module off in the “Modules” tab.",
    "Предзагрузка:": "Prefetch:",
    "Из кэша отдано {n}% кусков": "{n}% of segments were served from cache",
    "сбоев предзагрузки: {n}": "prefetch failures: {n}",
    "Начало vs после часа:": "Start vs after an hour:",
    "Сравнение «начало vs после часа» появится, когда сессия будет длиннее 50 минут.": "The “start vs after an hour” comparison appears once the session is longer than 50 minutes.",
    "Совет: запустите tools\\netwatch.cmd во время просмотра и наложите его CSV — диагноз станет точнее.": "Tip: run tools\\netwatch.cmd while watching and overlay its CSV — the diagnosis gets more accurate.",

    // ---------- журнал: график ----------
    "Буфер впереди, с": "Buffer ahead, s",
    "буфер": "buffer",
    "Скорость загрузки сегментов, Мбит/с": "Segment download speed, Mbps",
    "сегмент": "segment",
    "среднее (10 сегм.)": "average (10 seg.)",
    "всего с предзагрузкой": "total with prefetch",
    "Пинг, мс (✕ — нет ответа)": "Ping, ms (✕ — no response)",
    "интернет": "internet",
    "сайт": "site",
    "Память вкладки, МБ": "Tab memory, MB",
    "память": "memory",
    "Лог ПК: пинг, мс (✕ — потеря)": "PC log: ping, ms (✕ — loss)",
    "роутер": "router",
    "CDN (ПК)": "CDN (PC)",
    "Лог ПК: сигнал Wi-Fi, %": "PC log: Wi-Fi signal, %",
    "Буферизация {n} с": "Stall {n} s",

    // ---------- журнал: таблица событий ----------
    "Буферизация": "Stall",
    "Начало ожидания": "Waiting started",
    "Запрос": "Request",
    "Пинг": "Ping",
    "Снимок": "Snapshot",
    "Сеть (браузер)": "Network (browser)",
    "Ошибка сети": "Network error",
    "Смена сервера CDN": "CDN server change",
    "Предзагрузка: итог 10 с": "Prefetch: 10 s summary",
    "Серия / озвучка": "Episode / dub",
    "Видео": "Video",
    "Ошибка видео": "Video error",
    "Нет данных (stalled)": "No data (stalled)",
    "Пауза": "Pause",
    "Воспроизведение": "Play",
    "Сеть вернулась": "Network back",
    "Сеть пропала": "Network down",
    "Сеть изменилась": "Network changed",
    "Вкладка": "Tab",
    "Плеер сброшен": "Player reset",
    "кончился буфер": "buffer ran out",
    "картинка встала": "picture froze",
    "старт": "start",
    "перемотка": "seek",
    "{dur} с · {reason} · буфер перед этим {ahead} с · скорость перед этим {tp}": "{dur} s · {reason} · buffer before {ahead} s · speed before {tp}",
    "{reason} на {t} с видео": "{reason} at {t} s of video",
    "плейлист": "playlist",
    "субтитры": "subtitles",
    "запрос сайта": "site request",
    "(обновление ссылок на поток)": "(stream link refresh)",
    "за {n} мс": "in {n} ms",
    "{what} отдан плееру из предзагрузки · плеер ждал {n} мс": "{what} served to the player from prefetch · player waited {n} ms",
    "{what} предзагружен {h} · {mb} за {n} мс ({speed})": "{what} prefetched {h} · {mb} in {n} ms ({speed})",
    "первый байт {n} мс": "first byte {n} ms",
    "интернет {a} · CDN {b} · сайт {c}": "internet {a} · CDN {b} · site {c}",
    "t={ct} с · буфер {ah} с · {state} · {h}p · скорость {tp} Мбит/с · кадров пропущено {df} · память {heap} МБ · rs {rs}":
      "t={ct} s · buffer {ah} s · {state} · {h}p · speed {tp} Mbps · dropped frames {df} · memory {heap} MB · rs {rs}",
    "пауза": "paused",
    "идёт": "playing",
    "вкладка скрыта": "tab hidden",
    "из кэша": "from cache",
    "через {n} мс": "after {n} ms",
    "не скачался кусок {n}": "segment {n} failed to download",
    "конец серии: куска {n} на сервере нет": "end of episode: segment {n} isn't on the server",
    "включена, {n} наперёд": "on, {n} ahead",
    "выключена": "off",
    "на паузе": "while paused",
    "во время подвисания": "during a stall",
    "при перемотке": "on seek",
    "CDN жив уже минуту": "the CDN has been up for a minute",
    "без остановки": "during playback",
    "кусок {n} взяли с запасного сервера {h} за {ms} мс (основной: {fails})": "segment {n} taken from the backup server {h} in {ms} ms (main: {fails})",
    "<b>кусок не отдаётся</b> ({err}) — держим загрузку, в буфере {a} с": "<b>a segment isn't loading</b> ({err}) — keeping the loader alive, {a} s in buffer",
    "куски снова идут, плеер остался на загрузке кусками (сбой длился {n} с)": "segments are loading again, the player stayed on segmented loading (the failure lasted {n} s)",
    "<b>буфер кончился, оба сервера молчат</b> {n} с — отпускаем плеер на mp4": "<b>buffer ran out, no server responded</b> for {n} s — letting the player fall back to mp4",
    "список кусков получен с {n}-й попытки за {ms} мс (сбои: {fails}) — плеер остался на загрузке кусками":
      "segment list received on attempt {n} in {ms} ms (failures: {fails}) — the player stayed on segmented loading",
    "<b>список кусков не получен</b> за {n} попыток ({fails}) — плеер переходит к следующему варианту":
      "<b>segment list not received</b> after {n} attempts ({fails}) — the player moves on to the next option",
    "<b>плеер ушёл на цельный mp4</b> на {t} — проверим CDN через {n} с":
      "<b>player fell back to a whole mp4</b> at {t} — will check the CDN in {n} s",
    "CDN пока не отвечает (проверка {n}{extra})": "CDN still not responding (check {n}{extra})",
    "CDN снова отвечает, куски скачаны за {ms} мс — возвращаем загрузку кусками": "CDN is responding again, segments fetched in {ms} ms — restoring segmented loading",
    "<b>вернули загрузку кусками</b> {why}, на {t} (было {ct}), за {ms} мс": "<b>segmented loading restored</b> {why}, at {t} (was {ct}), in {ms} ms",
    "<b>не удалось вернуть загрузку кусками</b>: {err}": "<b>couldn't restore segmented loading</b>: {err}",
    "играет mp4 не из ссылок серии (реклама/трейлер) — не трогаем": "the mp4 playing isn't one of the episode's links (ad/trailer) — leaving it alone",
    "плеер больше не на mp4": "the player is no longer on mp4",
    "{n} кусков, {mb} МБ · всего {agg} Мбит/с · на запрос {per} · одиночный {solo}": "{n} segments, {mb} MB · {agg} Mbps total · {per} per request · single {solo}",
    "параллельно до {peak} · из кэша {hits} (ждали {waited}, ~{ms} мс), мимо {misses}": "up to {peak} in parallel · {hits} from cache ({waited} waited, ~{ms} ms), {misses} missed",
    "сезон {n}": "season {n}",
    "серия {n}": "episode {n}",
    "код {n}": "code {n}",
    "открыта": "visible",
    "свёрнута / в фоне": "minimized / in background",
    "на {t} с · буфер {a} с": "at {t} s · buffer {a} s",
    "показаны последние {n} из {total}": "showing the last {n} of {total}",
    "{n} событий": "{n} events",

    // ---------- журнал: лог ПК, кнопки, модули ----------
    "это не CSV из netwatch.ps1 (нет колонки time)": "this isn't a CSV from netwatch.ps1 (no time column)",
    "Лог ПК загружен, но по времени не пересекается с выбранной сессией.": "The PC log is loaded, but its time range doesn't overlap the selected session.",
    "Лог ПК: {name}": "PC log: {name}",
    "Не получилось прочитать CSV: {e}": "Couldn't read the CSV: {e}",
    "папка расширения": "extension folder",
    "Удалить эту сессию из журнала?": "Delete this session from the log?",
    "Стереть весь журнал? Это нельзя отменить.": "Clear the whole log? This can't be undone.",
    "Сдвиги озвучек (меняются в окне расширения на странице серии)": "Dub offsets (changed in the extension popup on an episode page)",
    "озвучка #{id}": "dub #{id}",
    "Пока нет — все озвучки без сдвига.": "None yet — no dub has an offset.",

    // ---------- версия 1.4.1 ----------
    "Проверить обновление": "Check for updates",
    "Проверяю…": "Checking…",
    "Не удалось проверить": "Couldn't check",
    "Нужен перезапуск": "Restart needed",
    "Перезапустить": "Restart",
    "Перезапустите расширение": "Restart the extension",
    "Файлы уже обновлены, но браузер ещё держит прежнюю версию. После перезапуска эта страница закроется, а вкладки с rezka нужно обновить.": "The files are already updated, but the browser is still running the previous version. This page will close after the restart, and you'll need to refresh your rezka tabs.",
    "Последняя версия — {v}": "Up to date — {v}",
    "Есть версия {v}": "Version {v} is out",
    "Серия начинается сразу, а баннеры и рекламный фон сайта исчезли.": "Episodes start right away, and the site's banners and ad background are gone.",
    "Выключается в настройках": "Can be turned off in settings",
    "Модуль «Без рекламы»: ролики и баннеры — отдельно.": "The “No ads” module: video ads and banners separately.",
    "Кнопки пропуска выше": "Skip buttons sit higher",
    "Больше не закрывают кнопки плеера.": "They no longer cover the player's own buttons.",
    "Кнопка «Проверить обновление»": "“Check for updates” button",
    "В журнале и настройках, рядом с RU / EN.": "On the log and settings page, next to RU / EN.",
    "Следующая серия запускается сама": "The next episode starts by itself",
    "Раньше после переключения приходилось нажимать пробел.": "You used to have to press Space after the switch.",

    // ---------- версия 1.4: прогресс, картинка, отправка отметок, обновления, приветствие ----------
    // каталог модулей
    "Прогресс на кнопках серий": "Progress on episode buttons",
    "На кнопках «Серия N» — полоска, сколько просмотрено, и галочка у досмотренных. Наведите курсор — увидите, где остановились и сколько осталось. Что смотрели раньше, берётся из памяти плеера.": "Episode buttons get a bar showing how much you've watched, and a check mark once finished. Hover to see where you stopped and how much is left. What you watched earlier is taken from the player's own memory.",
    "Показывать и на кнопках сезонов": "Show on season buttons too",
    "Свои отметки — всем": "Share my marks",
    "Отправляет ваши отметки в открытые базы IntroDB и SkipDB, чтобы заставку могли пропустить и другие. Только по кнопке «Отправить в базы» и только после подключения базы ниже. Уходят IMDb ID, сезон, серия, время отрезка и длина видео — больше ничего.": "Sends your marks to the open IntroDB and SkipDB databases so others can skip the intro too. Only when you press “Send to the databases”, and only after you connect a database below. It sends the IMDb ID, season, episode, segment times and video length, and nothing else.",
    "Обновления": "Updates",
    "Раз в 12 часов проверяет на GitHub, не вышла ли новая версия, и показывает, что в ней нового: расширение, установленное из архива, Chrome сам не обновляет.": "Checks GitHub every 12 hours for a new version and shows what's new in it: Chrome doesn't update an extension installed from an archive.",
    "Показывать карточку на странице rezka (иначе — только в окне расширения)": "Show a card on the rezka page (otherwise only in the extension popup)",
    // прогресс серий
    "Остановились на {a} из {b} · осталось {n} мин": "Stopped at {a} of {b} · {n} min left",
    "Просмотрено": "Watched",
    "Сезон просмотрен": "Season watched",
    "Просмотрено серий: {a} из {b}": "Episodes watched: {a} of {b}",
    // картинка
    "Картинка": "Picture",
    "Яркость": "Brightness",
    "Контраст": "Contrast",
    "Для тёмных сцен": "For dark scenes",
    "Тёмные сцены": "Dark scenes",
    "Обычная": "Normal",
    "Своя": "Custom",
    // отправка отметок
    "Отправить в базы — помочь другим": "Send to the databases to help others",
    "нужен аккаунт": "connect first",
    "отправлено": "sent",
    "Отправляю…": "Sending…",
    "Подключите базу: значок расширения → «Помочь другим»": "Connect a database: extension icon → “Help others”",
    "Эти отметки уже отправлены — спасибо!": "These marks are already sent. Thank you!",
    "Не получилось отправить — попробуйте ещё раз": "Couldn't send. Please try again",
    "Не отправлено. {why}": "Not sent. {why}",
    "Отправлено в {bases} — спасибо!": "Sent to {bases}. Thank you!",
    " и ": " and ",
    "отметка не принята": "the mark was not accepted",
    "ошибка": "error",
    "отметка не закончена": "the mark isn't finished",
    "начало взято из другой базы — отметьте его сами": "the start came from another database, so mark it yourself",
    "короче 5 секунд": "shorter than 5 seconds",
    "слишком длинный отрезок для этой базы": "the segment is too long for this database",
    "пересекается с вашей прошлой отметкой": "overlaps your earlier mark",
    "база не приняла ключ": "the database rejected the key",
    "слишком много отправок, попробуйте позже": "too many submissions, try again later",
    "слишком много запросов, попробуйте через час": "too many requests, try again in an hour",
    // подключение баз
    "подключено": "connected",
    "не подключено": "not connected",
    "Ключ без регистрации": "Key without an account",
    "Ключ {k}…": "Key {k}…",
    "Ключ {b}": "{b} key",
    "Отключить": "Disconnect",
    "Точно отключить?": "Really disconnect?",
    "Этот ключ нельзя будет восстановить, но отправленные отметки останутся в базе.": "This key can't be recovered, but the marks you sent stay in the database.",
    "Подключить без регистрации": "Connect without an account",
    "Получаю ключ…": "Getting a key…",
    "Не получилось: {e}": "It didn't work: {e}",
    "или войти в аккаунт и взять ключ ↗": "or sign in and get a key ↗",
    "1. Войти или зарегистрироваться и создать ключ ↗": "1. Sign in or sign up and create a key ↗",
    "ключ {p}…": "{p}… key",
    "2. Вставьте ключ {p}…": "2. Paste the {p}… key",
    "Сохранить": "Save",
    "Это не похоже на ключ {b}: он начинается с {p}": "This doesn't look like a {b} key: it starts with {p}",
    // окно: свои отметки
    "Свои отметки: {n}": "My marks: {n}",
    "Отправьте их в базу — поможете другим": "Send them to a database to help others",
    "Ещё не отправлены в базы": "Not sent to the databases yet",
    "Отправлены в базы — спасибо!": "Sent to the databases. Thank you!",
    "Отправить": "Send",
    "Подключить": "Connect",
    "Скрыть": "Hide",
    "Помочь другим": "Help others",
    "Отправляйте свои отметки в открытые базы": "Send your marks to the open databases",
    "Помочь другим — подключить базы": "Help others: connect databases",
    "Обучение": "Tutorial",
    // обновления
    "Rezka Tools обновлён до {v}": "Rezka Tools updated to {v}",
    "Вышла новая версия — {v}": "New version available: {v}",
    "Обновлено до {v} — что нового": "Updated to {v}: what's new",
    "Понятно": "Got it",
    "Скачать": "Download",
    "Позже": "Later",
    "Подробнее": "Details",
    "Расширения": "Extensions",
    "Распакуйте архив в папку расширения поверх старых файлов и нажмите «Обновить» на странице расширений. Настройки сохранятся.": "Unzip the archive into the extension folder over the old files, then click Reload on the extensions page. Your settings are kept.",
    // что нового (news.js)
    "Полоска — сколько просмотрено, галочка — серия досмотрена.": "The bar shows how much you've watched, the check mark means finished.",
    "Яркость и контраст": "Brightness and contrast",
    "В меню шестерёнки плеера → «Картинка». Помогает в тёмных сценах.": "In the player's gear menu → “Picture”. Helps in dark scenes.",
    "Отправьте их в IntroDB и SkipDB, и заставку смогут пропустить другие.": "Send them to IntroDB and SkipDB so others can skip the intro too.",
    "Уведомления о новых версиях": "New version notices",
    "С коротким списком изменений, без лишних вкладок.": "With a short list of changes and no extra tabs.",
    // приветствие
    "Привет! Это Rezka Tools": "Hi! This is Rezka Tools",
    "Смотреть сериалы на rezka станет удобнее. Настраивать ничего не нужно.": "A better way to watch series on rezka. There's nothing to set up.",
    "Пропуск лишнего": "Skip the extras",
    "Заставки, пересказы и титры — одной кнопкой.": "Intros, recaps and credits, with one button.",
    "Прогресс серий": "Episode progress",
    "На кнопках серий видно, что досмотрено и где вы остановились.": "Episode buttons show what you've finished and where you stopped.",
    "Удобства в плеере": "Player extras",
    "Таймер сна, ровная громкость, яркость и контраст.": "Sleep timer, volume leveling, brightness and contrast.",
    "Как пользоваться": "How it works",
    "Клавиши": "Keys",
    "{e} или {s} — пропустить, {n} — следующая серия, {b} — скорость.": "{e} or {s} skips, {n} plays the next episode, {b} changes speed.",
    "Шестерёнка плеера": "Player gear menu",
    "Таймер сна, громкость, картинка и свои отметки — внизу меню.": "Sleep timer, volume, picture and your own marks are at the bottom of the menu.",
    "Нет кнопки пропуска?": "No skip button?",
    "Отметьте начало и конец заставки сами: шестерёнка → «Мои отметки».": "Mark where the intro starts and ends yourself: gear → “My marks”.",
    "Помогите другим пропускать заставки": "Help others skip intros",
    "Таймкоды в IntroDB и SkipDB собирают сами зрители. Подключите базу, и ваши отметки помогут всем, кто смотрит ту же серию.": "Viewers themselves collect the timestamps in IntroDB and SkipDB. Connect a database and your marks will help everyone watching the same episode.",
    "Отправка — только по вашей кнопке. Уходят IMDb ID, серия, время отрезка и длина видео, больше ничего. Это можно пропустить и сделать позже.": "Nothing is sent until you press the button. It sends the IMDb ID, episode, segment times and video length, nothing else. You can skip this and do it later.",
    "Готово — приятного просмотра!": "All set. Enjoy!",
    "Откройте серию на rezka и запустите видео: кнопка пропуска появится сама.": "Open an episode on rezka and start the video: the skip button appears by itself.",
    "Это окно": "This popup",
    "Таймкоды текущей серии, сдвиг для озвучки и быстрые настройки.": "Timestamps for the current episode, the dub offset and quick settings.",
    "Всё остальное": "Everything else",
    "Кнопка «Модули» внизу окна: там включается и выключается каждая функция.": "The “Modules” button at the bottom: turn each feature on or off there.",
    "Шаг {a} из {b}": "Step {a} of {b}",
    "Начать": "Start",
    "Показать, как это работает": "Show me how it works",
    "Дальше": "Next",
    "Пропустить": "Skip",
    "Назад": "Back",
    "Пока пропустить": "Skip for now",
  };

  // ---------- выбор языка ----------
  function uiLang() {
    try {
      return (g.chrome && chrome.i18n && chrome.i18n.getUILanguage && chrome.i18n.getUILanguage()) || "";
    } catch {
      return "";
    }
  }
  // "auto" | "ru" | "en" | undefined → "ru" | "en"
  function pick(pref) {
    if (pref === "ru" || pref === "en") return pref;
    const ui = uiLang();
    if (!ui) return "ru";
    return /^(ru|uk|be|kk)\b/i.test(ui) ? "ru" : "en";
  }
  let cur = pick();
  const set = (pref) => (cur = pick(pref));

  function t(s, vars) {
    let out = cur === "en" && EN[s] != null ? EN[s] : s;
    if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
    return out;
  }

  // Статичная разметка (popup.html, log.html): текстовые узлы и подсказки переводятся по тексту целиком.
  const SKIP = new Set(["SCRIPT", "STYLE", "CODE", "PRE", "KBD"]);
  function localize(root) {
    const doc = root.ownerDocument || root;
    if (doc.documentElement) doc.documentElement.lang = cur;
    if (cur === "ru") return;
    const top = root.documentElement || root;
    const walk = doc.createTreeWalker(top, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.nodeType === 1 && SKIP.has(n.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = walk.currentNode; n; n = walk.nextNode()) {
      if (n.nodeType === 3) {
        const k = n.nodeValue.replace(/\s+/g, " ").trim();
        if (k && EN[k] != null) {
          const lead = /^\s/.test(n.nodeValue) ? " " : "", trail = /\s$/.test(n.nodeValue) ? " " : "";
          n.nodeValue = lead + EN[k] + trail;
        }
      } else {
        for (const a of ["title", "placeholder", "aria-label"]) {
          const v = n.getAttribute(a);
          if (v && EN[v.trim()] != null) n.setAttribute(a, EN[v.trim()]);
        }
      }
    }
  }

  // Страницы расширения дожидаются языка из настроек перед первой отрисовкой.
  const ready = (async () => {
    try {
      if (g.chrome && chrome.storage && chrome.storage.local) {
        const raw = (await chrome.storage.local.get(["rz_settings"])).rz_settings || {};
        set(raw.lang);
      }
    } catch {}
    return cur;
  })();

  g.RZ_I18N = {
    t,
    set,
    pick,
    lang: () => cur,
    locale: () => (cur === "en" ? "en-US" : "ru-RU"),
    localize,
    ready,
    has: (s) => EN[s] != null,
  };
})(globalThis);
