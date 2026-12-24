# Rezka Tools — устройство кода

**Русский** · [English](architecture.en.md)

Общее описание и установка — в [README](../README.md). Здесь — как устроены модули и как добавить новый.

## Устройство

```
rezka/
  shared/registry.js     каталог модулей + настройки по умолчанию (общий для всех частей)
  shared/i18n.js         язык интерфейса: T("русская строка", {vars}) и словарь EN (ключ — русская строка)
  shared/news.js         «что нового» текущей версии (карточка после обновления) — дополнять при каждом выпуске
  shared/db.js           IndexedDB журнала (фон пишет, страницы читают)
  content/kernel.js      ядро на странице rezka: модули, шина событий, журнал, слежение за <video>, API плеера
  content/playerdom.js   RZ_DOM: поиск рамки плеера, полосы перемотки, меню шестерёнки, подсказки (OSD), след. серии
  content/modules/*.js   модули страницы (skip — пропуск и отметки на полосе, player — меню/таймер сна/клавиши/звук,
                         netlog — журнал, hud — индикатор, prefetch — предзагрузка, rescue — защита от сбоев CDN, progress — прогресс на кнопках серий,
                         view — настоящее качество, громкость сериала, пробел 2×, плеер на всю вкладку,
                         catalog — рейтинги, страны и просмотренное на карточках, follow — кнопка «Сообщать о новых сериях»,
                         updates — карточка о новой версии)
  page/hook.js           код в мире страницы: перехват XHR/fetch плеера, память вкладки, API window.__rzPage
  page/prefetch.js       движок параллельной предзагрузки сегментов (мир страницы)
  page/rescue.js         запасной сервер, удержание hls.js и возврат с mp4 на куски (мир страницы)
  page/player.js         мост к API Playerjs (CDNPlayer.api) и к sof.tv.cancelNextEpisode (мир страницы)
  page/ads-banners.js    без рекламы: пустышка вместо загрузчика баннеров AMSP (мир страницы, document_start)
  page/ads-video.js      без рекламы: убирает preroll/midroll из настроек плеера (мир страницы, document_start)
  bg/sw.js               service worker: подключает фоновые модули
  bg/core.js             ядро фона: сообщения {rz:"тип"}, запись в БД, внедрение hook.js
  bg/modules/*.js        модули фона (skip — IntroDB/SkipDB + свои отметки + догадка по соседней серии + значок,
                         share — отправка своих отметок в базы, ads — регистрация page/ads-*.js, updates — проверка релизов на GitHub,
                         follow — проверка новых серий по chrome.alarms и уведомления,
                         sync — копия ключей SYNC_KEYS в chrome.storage.sync, netlog — пинг и chrome.webRequest)
  ui/log.html|js|css     страница «Журнал» / «Модули» / «Интернет на ПК»
  ui/popup.html|js|css   всплывающее окно: таймкоды серии, сдвиг озвучки, настройки пропуска
  ui/welcome.js          приветствие и обучение (4 шага) в окне расширения
  ui/accounts.js|css     подключение IntroDB и SkipDB (окно, обучение, «Модули»)
_locales/                название и описание расширения (ru, en)
tools/netwatch.ps1|cmd   лог интернета на самом ПК (роутер, 1.1.1.1, 8.8.8.8, CDN, Wi-Fi) в CSV
```

## Как добавить новый модуль

1. Запись в `shared/registry.js` → `MODULES`: `id`, `name`, `description`, `defaultEnabled`, `settings`.
   Галочка и поля настроек сами появятся во вкладке «Модули».
   Тексты интерфейса пишутся по-русски через `T("…")`, английский перевод — строкой в `shared/i18n.js` → `EN`.
2. Файл `content/modules/<id>.js`:

```js
RZ.define({
  id: "myfeature",
  setup(ctx) {
    // ctx.settings          — значения из «Модулей» (при изменении модуль перезапускается сам)
    // ctx.log(kind, data)   — запись в журнал
    // ctx.on(evt, fn)       — шина: "page:req", "page:mem", "netlog:sample", "netlog:stall-start", "netlog:stall-end", "netlog:probe", "netlog:error", "video"
    // ctx.emit(evt, data)   — своё событие на шину
    // ctx.onVideo(v => cleanup)  — вызывается для текущего <video> плеера и при его замене
    // ctx.listen / ctx.interval / ctx.timeout — снимаются автоматически при выключении модуля
    // ctx.bg(type, payload) — запрос в фон, обработчик: RZB.handle(type, (msg, sender) => ...)
    // ctx.pageInfo()        — {title, season, episode, translator}
    // ctx.playerApi(fn, arg) — CDNPlayer.api(fn, arg) в мире страницы → Promise (null, если плеер не ответил за 1,5 с)
    // ctx.shared            — общий объект модулей страницы: shared.skip (отрезки, skipNow, next), shared.sleep, shared.audio,
    //                         shared.rows (Map: id модуля → свои строки меню шестерёнки, рисует их player), shared.quality()
    return () => {}; // необязательная уборка
  },
});
```

   Если модулю нужен доступ к самой странице (переменные плеера, подмена запросов), добавьте файл
   `page/<id>.js` в `PAGE_FILES` в `bg/core.js` и пользуйтесь `window.__rzPage` (описан в начале `page/hook.js`);
   связь с content-модулем — `window.postMessage({__rz:"cmd", t, d})` туда и `__rzPage.post(t, d)` обратно
   (в content придёт событие `page:<t>`). Пример — пара `content/modules/prefetch.js` + `page/prefetch.js`.
3. Строка с файлом в `manifest.json` → второй блок `content_scripts`. Если нужен фон —
   `bg/modules/<id>.js` и строка в `importScripts` в `bg/sw.js`.
4. `chrome://extensions` → «Обновить» у расширения, затем перезагрузить вкладку rezka.

## Плеер rezka (Playerjs) — что важно знать

- Все элементы — `<pjsdiv>` без классов, только inline-стили. Ищем по устройству, см. `content/playerdom.js`.
- Полоса перемотки: обёртка из 3 слоёв `position:absolute; bottom:0; height:9px` (наведение, загружено,
  просмотрено). Отметки отрезков — четвёртый слой с `data-rz-marks`.
- Меню шестерёнки: `#cdnplayer_settings` → список строк. Подменю Playerjs рисует в том же списке (главные строки
  прячет `display:none`). Наши строки — клоны родной строки с `data-rz-row` / `data-rz-sub`. Playerjs ставит меню низом над полосой:
  `top = низ − высота всех видимых в этот момент строк` (наших тоже). Высоту меню Playerjs ограничивает двумя третями плеера (`max-height`); `player.js` на время открытия расширяет её до верха
  плеера, чтобы все строки были видны без прокрутки. `player.js` запоминает низ сразу, как
  Playerjs поставил `top` (до своих изменений), и держит его, когда показывает/прячет свои строки и подменю.
- Настоящее качество — `videoWidth × videoHeight`: подпись «1080p» на rezka часто означает 1280×N. Рекламный ролик идёт в
  отдельном `<video>`, поэтому размер и громкость видео серии он не трогает.
- Пробел Playerjs слушает, только если по плееру уже кликали; `view` соблюдает то же правило, иначе ломается прокрутка.
- Рейтинги: `POST /engine/ajax/quick_content.php` (`id`, `is_touch=1`), список серий: `POST /ajax/get_cdn_series/`
  (`action=get_episodes`, `id`, `translator_id`). Оба без входа на сайт отвечают 405.
- API: `CDNPlayer.api("speed"|"quality"|"volume"|"time"|"duration"|"pause", значение)`. Громкость и качество
  Playerjs сам хранит в localStorage (`pljsvolume`, `pljsquality`), скорость — нет (её запоминает `player`).
  **Целое число Playerjs понимает как номер пункта**: `api("speed", 1)` даёт 0,5×, а `api("speed", "1.00")` — 1×.
  Значения передаём строкой с дробной частью.
- Источники серии — строка `[360p]A or B or C or D,[480p]…` (из `initCDNSeriesEvents(…{"streams":…})` на странице
  и из ответа `/ajax/get_cdn_series/` → `url`). Варианты по порядку: HLS на CDN, HLS на запасном, mp4 на CDN, mp4 на
  запасном; куски на обоих серверах одинаковые, путь тоже. Фатальная ошибка hls.js (список не открылся, кусок не
  отдался за ~30 с повторов) → Playerjs уничтожает загрузчик, берёт следующий вариант и после HLS уходит на mp4 до
  конца серии. Экземпляр hls.js спрятан, но методы общие: `rescue` оборачивает `Hls.prototype.trigger` и `loadSource`. `CDNPlayer.api("play", вся строка)` возвращает плеер на HLS со всеми качествами (новый `<video>`, с нуля,
  запоминает выбранное качество), дальше `api("seek", секунда)` — так работает `rescue`. Метки в строке: `[skipads]` в начале — без
  рекламного ролика, `[seek:N]` в конце — с секунды N. С `api("play", один адрес)`
  в меню остаётся одно качество.
- Своя «следующая серия» у rezka появляется только после `ended` (`#play-next-episode`, ~10 с); таймер сна её
  отменяет через `sof.tv.cancelNextEpisode()`.
- Эта подсказка собирает плеер с автозапуском (`buildCDNPlayer('autoplay')`), а клик по кнопке серии — без него: видео
  загружается на паузе. Поэтому после нашего переключения `skip` ждёт новое видео и вызывает `CDNPlayer.api("play")`.
- Реклама. Баннеры показывает глобальный `AMSP.loadAsset()`, его загрузчик приходит со стороннего домена, а отступ под
  фон дают классы `active-brand`/`has-brand` на `body`. Ролики — поля `preroll`/`midroll` в последнем аргументе
  `sof.tv.initCDNSeriesEvents` / `initCDNMoviesEvents`; сайт хранит этот объект и при смене серии. Всё это надо
  перехватить до скриптов сайта, поэтому `page/ads-*.js` не внедряются через `inject-hook`, а регистрируются
  `chrome.scripting.registerContentScripts` (мир MAIN, `document_start`).

## Хранилище

| ключ | где | что |
|---|---|---|
| `rz_settings` | local + sync | настройки модулей `{modules:{id:{enabled,…}}}` |
| `rz_offsets`, `rz_dub_names` | local + sync | сдвиг озвучки (мс) и её название по id озвучки |
| `rz_marks` | local + sync | свои отметки: `"imdb|сезон|озвучка" → {t, eps:{серия:{intro,recap,outro}}}` |
| `rz_series` | local + sync | скорость сериала: `id страницы → {speed, t}` |
| `rz_watch` | local | прогресс серий: `id страницы → {t, e:{"сезон-серия": [секунда, длина, время, досмотрена]}, last}`; у фильма ключ `m`, `last` — последняя вышедшая серия |
| `rz_volume` | local | громкость сериала: `id страницы → {v, t}` |
| `rz_ratings` | local | кэш рейтингов карточек, 14 дней |
| `rz_follow`, `rz_follow_meta` | local | сериалы, о новых сериях которых сообщать; адрес зеркала и итог последней проверки |
| `rz_picture` | local | яркость и контраст `{b, c}`, % |
| `rz_accounts` | local | ключи IntroDB и SkipDB — **никогда не добавлять в `SYNC_KEYS`** |
| `rz_sent` | local | какие отметки уже отправлены и куда |
| `rz_update`, `rz_news`, `rz_onboard` | local | последний релиз, показ «что нового», шаг обучения |
| `rz_skip_tab_<id>` | session | что нашлось для серии во вкладке (для всплывающего окна) |

Синхронизация: последняя запись побеждает для настроек и сдвигов, для отметок и скорости — слияние по записям
(`t`); каждый ключ ужимается до 7,8 КБ (лимит `chrome.storage.sync` — 8 КБ на ключ), старые записи отбрасываются.

## Что пишет журнал

| событие | откуда | что значит |
|---|---|---|
| `stall` | плеер | буферизация: длительность, причина (`buffer`/`frozen`/`seek`/`start`), буфер и скорость перед ней |
| `req` | hook.js | каждый сегмент/плейлист/запрос сайта: HTTP-статус, время, первый байт, объём |
| `sample` | плеер | раз в N с: буфер впереди, качество, пропущенные кадры, память, скорость, видна ли вкладка |
| `probe` | фон | пинг до gstatic.com (интернет), CDN и сайта |
| `wr`, `wr-err`, `ip-change` | фон | ошибки сети `net::ERR_*`, HTTP ≥ 400, медленные ответы, смена IP сервера CDN |
| `page`, `online`/`offline`, `conn`, `vis` | страница | смена серии/озвучки, сеть браузера, вкладка свёрнута |
| `rescue` | защита от сбоев | `retry-ok`/`retry-fail` (повторы списка кусков), `mirror` (кусок с запасного сервера), `hold`/`hold-ok`/`hold-fail` (кусок не отдаётся: держим загрузчик / снова идёт / буфер кончился), `mp4` (плеер ушёл на mp4), `cdn-down`/`cdn-ok`, `switched` (`why`: pause/stall/seek/play; до 1.5.1 ещё timeout), `switch-fail`, `skip-unknown` (чужой mp4) |
| `pf-stat`, `pf` | предзагрузка | раз в 10 с: общая скорость, скорость одного соединения, ускорение, попадания в кэш; сбои и конец серии |

Хранится 14 дней / 150 последних сессий. В журнал попадает только хост и последний кусок пути — токены ссылок не сохраняются.
