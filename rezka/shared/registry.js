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
        "Добавляет в меню шестерёнки плеера «Таймер сна», «Ровную громкость» (тихие диалоги громче, взрывы тише) " +
        "и «Мои отметки» для серий без таймкодов. Клавиши: S — пропустить, N — следующая серия, " +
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
        "Плеер rezka при первом же сбое CDN переходит с загрузки кусками на один цельный mp4: буфер падает до " +
        "нескольких секунд и видео подвисает до конца серии. Модуль повторяет неудачный запрос, а если плеер всё-таки " +
        "ушёл на mp4 — проверяет CDN и, как только он ожил, возвращает загрузку кусками на той же секунде, без перезагрузки.",
      defaultEnabled: true,
      settings: {
        retry: { label: "Повторять неудачный запрос списка кусков (до 8 секунд)", type: "bool", default: true },
        restore: { label: "Возвращать загрузку кусками, если плеер ушёл на mp4", type: "bool", default: true },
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
  };
  // Что уходит в chrome.storage.sync (модуль sync).
  const SYNC_KEYS = [SETTINGS_KEY, KEYS.offsets, KEYS.dubNames, KEYS.marks, KEYS.series];

  // Ключ своих отметок: сериал + сезон + озвучка (у разных озвучек разная длина вступлений).
  const marksKey = (imdb, season, dub) => [imdb, season == null ? "m" : season, dub || "single"].join("|");

  g.RZ_SHARED = { MODULES, SETTINGS_KEY, KEYS, SYNC_KEYS, marksKey, resolveSettings, isRezkaHost, MEDIA_RE, VERSION: "1.3" };
})(globalThis);
