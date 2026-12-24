// Каталог модулей Rezka-инструментов. Его читают content-скрипты, фон (service worker) и страницы UI.
// Новая функция = запись здесь + файл в rezka/content/modules (и/или rezka/bg/modules) + строка в manifest.json.
// Подробности — docs/architecture.md.
(function (g) {
  "use strict";

  const MODULES = [
    {
      id: "skip",
      name: "Пропуск заставок и титров",
      description:
        "Берёт таймкоды заставки, пересказа «Ранее в сериале», титров и анонса из открытых баз IntroDB и SkipDB " +
        "(по IMDb ID со страницы rezka) и показывает кнопку пропуска (Enter — нажать её). Сдвиг для озвучки — во всплывающем окне расширения.",
      defaultEnabled: true,
      settings: {
        autoIntro: { label: "Заставку пропускать сразу, без кнопки", type: "bool", default: false },
        autoRecap: { label: "Пересказ «Ранее в сериале» пропускать сразу", type: "bool", default: false },
        autoOutro: { label: "Титры пропускать сразу (сразу следующая серия)", type: "bool", default: false },
        nextEpisode: { label: "На титрах в конце серии предлагать следующую серию", type: "bool", default: true },
        autoNext: { label: "На титрах включать следующую серию сама, с обратным отсчётом", type: "bool", default: true },
        autoNextSec: { label: "Обратный отсчёт до следующей серии, секунд", type: "number", default: 10, min: 3, max: 30 },
        markers: { label: "Показывать отметки на полосе перемотки плеера", type: "bool", default: true },
        guess: { label: "Нет отметок у серии — брать заставку соседней серии (примерно, без автопропуска)", type: "bool", default: true },
        useIntroDB: { label: "Источник: IntroDB", type: "bool", default: true },
        useSkipDB: { label: "Источник: SkipDB", type: "bool", default: true },
      },
    },
    {
      id: "player",
      name: "Плеер: меню, таймер сна, клавиши",
      description:
        "Добавляет в меню шестерёнки плеера «Таймер сна», «Ровную громкость» (тихие диалоги громче, взрывы тише), " +
        "«Картинку» (яркость и контраст) и «Мои отметки» для серий без таймкодов. Клавиши: S — пропустить, N — следующая серия, " +
        "Shift+← / Shift+→ — прыжок, [ и ] — скорость. Скорость запоминается для каждого сериала.",
      defaultEnabled: true,
      settings: {
        menu: { label: "Пункты в меню шестерёнки плеера", type: "bool", default: true },
        hotkeys: { label: "Горячие клавиши", type: "bool", default: true },
        jumpSec: { label: "Прыжок Shift+← / Shift+→, секунд", type: "number", default: 85, min: 5, max: 300 },
        rememberSpeed: { label: "Запоминать скорость для каждого сериала", type: "bool", default: true },
        normalize: { label: "Ровная громкость (меняется и в меню плеера)", type: "bool", default: false },
      },
    },
    {
      id: "view",
      name: "Просмотр: качество, громкость, ускорение",
      description:
        "Показывает в меню шестерёнки настоящее качество видео: бывает, что выбрано 1080p, а идёт 1280×640. Запоминает громкость " +
        "для каждого сериала. Удерживайте пробел — видео ускорится, пока не отпустите. T — плеер на всю вкладку, Esc — обратно.",
      defaultEnabled: true,
      settings: {
        quality: { label: "Показывать настоящее качество", type: "bool", default: true },
        volume: { label: "Запоминать громкость для каждого сериала", type: "bool", default: true },
        hold: { label: "Ускорять, пока нажат пробел", type: "bool", default: true },
        holdSpeed: { label: "Скорость при удержании пробела", type: "number", default: 2, min: 1.25, max: 4 },
        fulltab: { label: "Плеер на всю вкладку (клавиша T)", type: "bool", default: true },
      },
    },
    {
      id: "ads",
      name: "Без рекламы",
      description:
        "Убирает рекламу на rezka: ролик перед серией и посреди неё, баннеры вокруг плеера и внизу экрана, рекламный фон сайта. " +
        "После переключения обновите страницу.",
      defaultEnabled: true,
      settings: {
        video: { label: "Ролики в плеере", type: "bool", default: true },
        banners: { label: "Баннеры и рекламный фон", type: "bool", default: true },
      },
    },
    {
      id: "progress",
      name: "Прогресс на кнопках серий",
      description:
        "На кнопках «Серия N» — полоска, сколько просмотрено, и галочка у досмотренных. Наведите курсор — " +
        "увидите, где остановились и сколько осталось. Что смотрели раньше, берётся из памяти плеера.",
      defaultEnabled: true,
      settings: {
        seasons: { label: "Показывать и на кнопках сезонов", type: "bool", default: true },
      },
    },
    {
      id: "catalog",
      name: "Каталог: рейтинги, страны, просмотренное",
      description:
        "На карточках фильмов и сериалов показывает рейтинги Кинопоиска и IMDb — их отдаёт сама rezka. Просмотренное приглушает, " +
        "у начатого пишет, где вы остановились. Может скрывать фильмы выбранных стран.",
      defaultEnabled: true,
      settings: {
        ratings: { label: "Рейтинги на карточках", type: "bool", default: true },
        seen: { label: "Приглушать просмотренное и показывать, где остановились", type: "bool", default: true },
        hide: { label: "Скрывать фильмы и сериалы по стране", type: "bool", default: true },
        hideCountries: { label: "Какие страны скрывать, через запятую", type: "text", default: "", hint: "Например: Турция, Индия" },
      },
    },
    {
      id: "follow",
      name: "Новые серии",
      description:
        "Кнопка «Сообщать о новых сериях» на странице сериала. Когда серия выйдет в выбранной озвучке, появится уведомление. " +
        "Работает, пока открыт браузер и вы вошли на rezka. Список сериалов — в окне расширения.",
      defaultEnabled: true,
      settings: {
        hours: { label: "Проверять раз в N часов", type: "number", default: 3, min: 1, max: 48 },
      },
    },
    {
      id: "share",
      name: "Свои отметки — всем",
      description:
        "Отправляет ваши отметки в открытые базы IntroDB и SkipDB, чтобы заставку могли пропустить и другие. " +
        "Только по кнопке «Отправить в базы» и только после подключения базы ниже. " +
        "Уходят IMDb ID, сезон, серия, время отрезка и длина видео — больше ничего.",
      defaultEnabled: true,
      settings: {},
    },
    {
      id: "sync",
      name: "Синхронизация между компьютерами",
      description:
        "Настройки, сдвиги озвучек, свои отметки и скорость сериалов хранятся в аккаунте Chrome " +
        "и появляются на других компьютерах, где вы вошли в тот же аккаунт с включённой синхронизацией.",
      defaultEnabled: true,
      settings: {},
    },
    {
      id: "netlog",
      name: "Журнал сети и плеера",
      description:
        "Пишет буферизации, скорость загрузки сегментов, ошибки запросов, пинг до интернета/CDN/сайта, " +
        "состояние плеера и память вкладки. Смотреть — «Журнал» в попапе.",
      defaultEnabled: true,
      settings: {
        sampleSec: { label: "Снимок состояния плеера, раз в N секунд", type: "number", default: 5, min: 1, max: 60 },
        probeSec: { label: "Пинг интернета, CDN и сайта, раз в N секунд", type: "number", default: 15, min: 5, max: 300 },
      },
    },
    {
      id: "hud",
      name: "Индикатор на странице",
      description:
        "Маленькая плашка в углу страницы: сколько секунд видео загружено вперёд, скорость CDN, пинг. " +
        "Краснеет во время буферизации. Клик — подробнее, Alt+L — показать/спрятать на этой вкладке.",
      defaultEnabled: true,
      settings: {
        visible: { label: "Показывать сразу (иначе — только по Alt+L)", type: "bool", default: false },
        expanded: { label: "Сразу показывать развёрнутым", type: "bool", default: false },
      },
    },
    {
      id: "prefetch",
      name: "Параллельная предзагрузка видео",
      description:
        "Плеер качает куски видео по одному, а сервер rezka отдаёт одно соединение медленно (~4 Мбит/с). " +
        "Модуль заранее качает следующие куски параллельно и отдаёт их плееру из памяти. " +
        "Помогает, если сервер ограничивает каждое соединение, а не весь канал, — это видно в журнале («Предзагрузка»).",
      defaultEnabled: true,
      settings: {
        ahead: { label: "Сколько кусков качать параллельно наперёд", type: "number", default: 3, min: 1, max: 8 },
      },
    },
    {
      id: "rescue",
      name: "Защита от сбоев CDN",
      description:
        "Если сервер видео сбоит, модуль сразу берёт тот же кусок с запасного. Когда не отвечают оба, плеер rezka " +
        "переходит на цельный mp4, где буфер всего несколько секунд: модуль ускоряет этот переход и возвращает загрузку " +
        "кусками, как только сервер ожил, — на той же секунде и без перезагрузки.",
      defaultEnabled: true,
      settings: {
        retry: { label: "При сбое брать видео с запасного сервера и не бросать загрузку", type: "bool", default: true },
        restore: { label: "Возвращать загрузку кусками, если плеер ушёл на mp4", type: "bool", default: true },
      },
    },
    {
      id: "updates",
      name: "Обновления",
      description:
        "Раз в 12 часов проверяет на GitHub, не вышла ли новая версия, и показывает, что в ней нового: " +
        "расширение, установленное из архива, Chrome сам не обновляет.",
      defaultEnabled: true,
      settings: {
        page: { label: "Показывать карточку на странице rezka (иначе — только в окне расширения)", type: "bool", default: true },
      },
    },
  ];

  const SETTINGS_KEY = "rz_settings";

  // Хранится как { modules: { netlog: { enabled: true, sampleSec: 5 }, ... } }; здесь подставляются значения по умолчанию.
  function resolveSettings(stored, extraDefs) {
    const saved = (stored && stored.modules) || {};
    const out = {};
    const defs = MODULES.slice();
    for (const d of extraDefs || []) if (!defs.some((m) => m.id === d.id)) defs.push(d);
    for (const m of defs) {
      const s = saved[m.id] || {};
      const vals = { enabled: s.enabled !== undefined ? !!s.enabled : m.defaultEnabled !== false };
      for (const [k, d] of Object.entries(m.settings || {})) vals[k] = s[k] !== undefined ? s[k] : d.default;
      out[m.id] = vals;
    }
    return out;
  }

  // HDrezka живёт на десятках зеркал: rezka.si, hdrezka.ag, rezka.ag, hdrezka.me ...
  function isRezkaHost(host) {
    return /(^|\.)(hd)?rezka[a-z0-9-]*\./i.test(host || "");
  }

  // Видео-трафик: HLS-плейлисты/сегменты и прямые mp4. У rezka сегмент выглядит как ".../1080.mp4:hls:seg-12-v1-a1.ts".
  const MEDIA_RE = /\.(m3u8|ts|m4s|m4v|mp4|m4a|aac|vtt|webm)(?=$|[?#:/])|:hls:|\/hls\//i;

  // Ключи chrome.storage.local, которые разделяют content, фон и UI.
  const KEYS = {
    offsets: "rz_offsets", // { "<translator_id>": мс } — сдвиг отметок баз для озвучки
    dubNames: "rz_dub_names", // { "<translator_id>": "Дубляж" }
    marks: "rz_marks", // свои отметки: { "<imdb>|<season>|<dub>": { t, eps: { "<ep>": { intro:{start,end}, recap, outro } } } }
    series: "rz_series", // { "<id сериала rezka>": { speed, t } }
    // прогресс: { "<id rezka>": { t, last: "2-8" (последняя вышедшая серия), e: { "<сезон>-<серия>" или "m" (фильм): [секунда, длина, время, досмотрено] } } }
    watch: "rz_watch",
    ratings: "rz_ratings", // рейтинги карточек: { "<id rezka>": { i: IMDb, k: Кинопоиск, t } }
    follow: "rz_follow", // за чем следим (bg/modules/follow.js)
    followMeta: "rz_follow_meta", // { origin: текущее зеркало, err, t }
    volume: "rz_volume", // громкость сериалов: { "<id сериала rezka>": { v: 0–1, t } }; не синхронизируется: у каждого компьютера свои колонки
    picture: "rz_picture", // { b, c } — яркость и контраст, %; не синхронизируется: у каждого монитора своё
    accounts: "rz_accounts", // { introdb: {key, t}, skipdb: {key, anon, t} } — ключи баз; не синхронизируются
    sent: "rz_sent", // что уже отправлено в базы: { "<ключ отметок>|<серия>": { "<отрезок>": { "<база>": {ok, s, e, state, t} } } }
    onboard: "rz_onboard", // { done, step } — приветствие
    update: "rz_update", // последний релиз на GitHub (bg/modules/updates.js)
    news: "rz_news", // { show: "1.4.0" } — показать «что нового» после обновления
  };
  // Что уходит в chrome.storage.sync (модуль sync).
  const SYNC_KEYS = [SETTINGS_KEY, KEYS.offsets, KEYS.dubNames, KEYS.marks, KEYS.series];

  // Ключ своих отметок: сериал + сезон + озвучка (у разных озвучек разная длина вступлений).
  const marksKey = (imdb, season, dub) => [imdb, season == null ? "m" : season, dub || "single"].join("|");

  // Последняя серия из списка [[сезон, серия], …] → "2-5" или null
  function lastEpisode(eps) {
    const ok = eps.filter((x) => x[0] >= 0 && x[1] >= 0).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return ok.length ? ok[ok.length - 1].join("-") : null;
  }

  // Итог отправки отметок одной строкой (подсказка в плеере и всплывающее окно). r — ответ фона "share-send".
  function shareSummary(r, T) {
    const items = (r && r.items) || [];
    if (!r || !items.length) return T("Не получилось отправить — попробуйте ещё раз");
    const ok = [...new Set(items.filter((x) => x.ok).map((x) => x.base))];
    const bad = items.filter((x) => !x.ok);
    const why = bad.length ? bad[0].base + ": " + T(bad[0].state === "rejected" ? "отметка не принята" : bad[0].error || "ошибка") : "";
    if (!ok.length) return T("Не отправлено. {why}", { why });
    return T("Отправлено в {bases} — спасибо!", { bases: ok.join(T(" и ")) }) + (why ? " " + why : "");
  }

  g.RZ_SHARED = { shareSummary, lastEpisode, MODULES, SETTINGS_KEY, KEYS, SYNC_KEYS, marksKey, resolveSettings, isRezkaHost, MEDIA_RE, VERSION: "1.4" };
})(globalThis);
