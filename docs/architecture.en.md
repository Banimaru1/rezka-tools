# Rezka Tools: how the code is organized

[Русский](architecture.md) · **English**

For an overview and installation steps, see the [README](../README.en.md). This page explains how the modules work and how to add a new one.

## Layout

```
rezka/
  shared/registry.js     module catalog + default settings (shared by every part of the extension)
  shared/i18n.js         UI language: T("Russian string", {vars}) and the EN dictionary (keyed by the Russian string)
  shared/news.js         "what's new" for the current version (card after an update); extend it with every release
  shared/db.js           log IndexedDB (the background writes, the UI pages read)
  content/kernel.js      core on the rezka page: modules, event bus, log, <video> tracking, player API
  content/playerdom.js   RZ_DOM: finds the player frame, seek bar, gear menu, toasts (OSD), next episode
  content/modules/*.js   page modules (skip: skipping and timeline marks; player: menu, sleep timer,
                         hotkeys, audio; netlog: log; hud: indicator; prefetch: preloading;
                         rescue: CDN failure recovery; progress: progress on episode buttons;
                         view: actual quality, series volume, hold Space for 2×, player on the whole tab;
                         catalog: ratings, countries and watched titles on cards; follow: new episode button;
                         updates: new version card)
  page/hook.js           runs in the page world: wraps the player's XHR/fetch, tab memory, window.__rzPage API
  page/prefetch.js       parallel segment prefetch engine (page world)
  page/rescue.js         backup server, keeping hls.js alive, and the switch from mp4 back to HLS (page world)
  page/player.js         bridge to the Playerjs API (CDNPlayer.api) and sof.tv.cancelNextEpisode (page world)
  page/ads-banners.js    no ads: an empty stand-in for the AMSP banner loader (page world, document_start)
  page/ads-video.js      no ads: removes preroll/midroll from the player settings (page world, document_start)
  bg/sw.js               service worker: loads the background modules
  bg/core.js             background core: {rz:"type"} messages, DB writes, injects hook.js
  bg/modules/*.js        background modules (skip: IntroDB/SkipDB, own marks, neighbour-episode guess, badge;
                         share: sends own marks to the databases; ads: registers page/ads-*.js; updates: checks GitHub releases;
                         follow: checks for new episodes with chrome.alarms and notifies;
                         sync: copies SYNC_KEYS to chrome.storage.sync; netlog: pings and chrome.webRequest)
  ui/log.html|js|css     the "Log" / "Modules" / "PC network" page
  ui/popup.html|js|css   popup: episode timestamps, dub offset, skip settings
  ui/welcome.js          welcome tutorial (4 steps) in the popup
  ui/accounts.js|css     connecting IntroDB and SkipDB (popup, tutorial, "Modules")
_locales/                extension name and description (ru, en)
tools/netwatch.ps1|cmd   logs your PC's connection (router, 1.1.1.1, 8.8.8.8, CDN, Wi-Fi) to CSV
```

## Adding a module

1. Add an entry to `MODULES` in `shared/registry.js`: `id`, `name`, `description`, `defaultEnabled`, `settings`.
   The toggle and the settings fields then show up on the "Modules" tab automatically.
   UI text is written in Russian through `T("…")`; add the English translation to `EN` in `shared/i18n.js`.
2. Create `content/modules/<id>.js`:

```js
RZ.define({
  id: "myfeature",
  setup(ctx) {
    // ctx.settings          values from "Modules" (the module restarts by itself when they change)
    // ctx.log(kind, data)   write to the log
    // ctx.on(evt, fn)       event bus: "page:req", "page:mem", "netlog:sample", "netlog:stall-start",
    //                       "netlog:stall-end", "netlog:probe", "netlog:error", "video"
    // ctx.emit(evt, data)   emit your own event on the bus
    // ctx.onVideo(v => cleanup)  called for the current player <video> and whenever it is replaced
    // ctx.listen / ctx.interval / ctx.timeout  removed automatically when the module is turned off
    // ctx.bg(type, payload) request to the background; handler: RZB.handle(type, (msg, sender) => ...)
    // ctx.pageInfo()        {title, season, episode, translator}
    // ctx.playerApi(fn, arg) CDNPlayer.api(fn, arg) in the page world → Promise (null if no answer in 1.5 s)
    // ctx.shared            object shared by page modules: shared.skip (segments, skipNow, next),
    //                       shared.sleep, shared.audio, shared.quality(), shared.rows (Map: module id → its own
    //                       gear menu rows, drawn by player)
    return () => {}; // optional cleanup
  },
});
```

   If the module needs the page itself (player variables, request interception), add `page/<id>.js` to
   `PAGE_FILES` in `bg/core.js` and use `window.__rzPage` (documented at the top of `page/hook.js`).
   To talk to the content module, send `window.postMessage({__rz:"cmd", t, d})` one way and
   `__rzPage.post(t, d)` the other way (the content side receives a `page:<t>` event). See
   `content/modules/rescue.js` + `page/rescue.js` for an example pair.
3. Add the file to the second `content_scripts` block in `manifest.json`. If you need background code, add
   `bg/modules/<id>.js` and a line to `importScripts` in `bg/sw.js`.
4. Click "Reload" for the extension in `chrome://extensions`, then reload the rezka tab.

## The rezka player (Playerjs): what to know

- Every element is a class-less `<pjsdiv>` with inline styles only, so we find things by structure.
  See `content/playerdom.js`.
- Seek bar: a wrapper with 3 layers `position:absolute; bottom:0; height:9px` (hover, buffered, played).
  Segment marks are a fourth layer with `data-rz-marks`.
- Gear menu: `#cdnplayer_settings` → a list of rows. Playerjs draws submenus in the same list and hides the
  main rows with `display:none`. Our rows are clones of a native row, tagged `data-rz-row` / `data-rz-sub`.
  Playerjs positions the menu by its bottom edge above the bar: `top = bottom − height of all rows visible at
  that moment` (ours included). `player.js` captures that bottom edge as soon as Playerjs sets `top` (before
  its own changes) and keeps it while showing or hiding its rows and submenus.
- Playerjs caps the menu at two thirds of the player (`max-height`). While it is open, `player.js` extends it to the top of the
  player so that every row is visible without scrolling.
- Actual quality is `videoWidth × videoHeight`: "1080p" on rezka often means 1280×N. The ad plays in a separate `<video>`, so
  its size and volume don't affect the episode's video.
- Playerjs listens to Space only after the player has been clicked; `view` follows the same rule, otherwise page scrolling breaks.
- Ratings: `POST /engine/ajax/quick_content.php` (`id`, `is_touch=1`); episode list: `POST /ajax/get_cdn_series/`
  (`action=get_episodes`, `id`, `translator_id`). Both answer 405 when signed out.
- API: `CDNPlayer.api("speed"|"quality"|"volume"|"time"|"duration"|"pause", value)`. Playerjs stores volume and
  quality in localStorage itself (`pljsvolume`, `pljsquality`). It doesn't store speed, so the `player` module
  remembers it. **Playerjs treats an integer as a menu index**: `api("speed", 1)` gives 0.5×, while
  `api("speed", "1.00")` gives 1×. Always pass values as strings with a decimal part.
- Episode sources are a string like `[360p]A or B or C or D,[480p]…`. It comes from
  `initCDNSeriesEvents(…{"streams":…})` on the page and from the `/ajax/get_cdn_series/` response (`url`).
  The alternatives are, in order: HLS on the CDN, HLS on the backup host, mp4 on the CDN, mp4 on the backup host.
  Both hosts serve identical segments under the same path. On a fatal hls.js error (the playlist didn't open, or a
  segment failed for ~30 s of retries) Playerjs destroys the loader and moves to the next alternative, and once it runs
  out of HLS options it stays on mp4 until the episode ends. The hls.js instance is hidden but its methods are shared, so
  `rescue` wraps `Hls.prototype.trigger` and `loadSource`. `CDNPlayer.api("play", whole string)` puts the player back
  on HLS with every quality available: it creates a new `<video>`, starts from zero and keeps the chosen
  quality. Then `api("seek", second)` restores the position. This is how `rescue` works.
  Tags inside the string: a leading `[skipads]` skips the video ad, a trailing `[seek:N]` starts at second N.
  `api("play", single url)` leaves only one quality in the menu.
- rezka's own "next episode" prompt appears only after `ended` (`#play-next-episode`, about 10 s). The sleep
  timer cancels it with `sof.tv.cancelNextEpisode()`.
- That prompt builds the player with autoplay (`buildCDNPlayer('autoplay')`), but a click on an episode button doesn't:
  the video loads paused. So after our own switch, `skip` waits for the new video and calls `CDNPlayer.api("play")`.
- Ads. Banners are shown by the global `AMSP.loadAsset()`, whose loader comes from a third-party domain; the padding for
  the ad background comes from the `active-brand`/`has-brand` classes on `body`. Video ads are the `preroll`/`midroll`
  fields in the last argument of `sof.tv.initCDNSeriesEvents` / `initCDNMoviesEvents`, and the site keeps that object
  when the episode changes. All of this has to be caught before the site's scripts run, so `page/ads-*.js` are not
  injected through `inject-hook` but registered with `chrome.scripting.registerContentScripts` (MAIN world, `document_start`).

## Storage

| key | area | contents |
|---|---|---|
| `rz_settings` | local + sync | module settings `{modules:{id:{enabled,…}}}` |
| `rz_offsets`, `rz_dub_names` | local + sync | dub offset (ms) and dub name, by dub id |
| `rz_marks` | local + sync | own marks: `"imdb|season|dub" → {t, eps:{episode:{intro,recap,outro}}}` |
| `rz_series` | local + sync | series speed: `page id → {speed, t}` |
| `rz_volume` | local | series volume: `page id → {v, t}` |
| `rz_ratings` | local | cached card ratings, 14 days |
| `rz_follow`, `rz_follow_meta` | local | series to notify about; mirror address and the result of the last check |
| `rz_watch` | local | episode progress: `page id → {t, e:{"season-episode": [second, length, time, finished]}, last}`; a film uses the key `m`, `last` is the latest released episode |
| `rz_picture` | local | brightness and contrast `{b, c}`, % |
| `rz_accounts` | local | IntroDB and SkipDB keys; **never add this to `SYNC_KEYS`** |
| `rz_sent` | local | which marks were already sent, and where |
| `rz_update`, `rz_news`, `rz_onboard` | local | latest release, "what's new" state, tutorial step |
| `rz_skip_tab_<id>` | session | what was found for the episode in a tab (for the popup) |

Sync rules: for settings and offsets the last write wins; marks and speed are merged per entry (`t`). Each key
is trimmed to 7.8 KB (`chrome.storage.sync` allows 8 KB per key) by dropping the oldest entries.

## What the log records

| event | source | meaning |
|---|---|---|
| `stall` | player | buffering: duration, cause (`buffer`/`frozen`/`seek`/`start`), buffer and speed right before it |
| `req` | hook.js | every segment, playlist and site request: HTTP status, time, first byte, size |
| `sample` | player | every N s: buffer ahead, quality, dropped frames, memory, speed, tab visibility |
| `probe` | background | ping to gstatic.com (internet), the CDN and the site |
| `wr`, `wr-err`, `ip-change` | background | `net::ERR_*` errors, HTTP ≥ 400, slow responses, CDN server IP changes |
| `page`, `online`/`offline`, `conn`, `vis` | page | episode/dub change, browser network state, tab hidden |
| `rescue` | CDN failure recovery | `retry-ok`/`retry-fail` (playlist retries), `mirror` (segment from the backup server), `hold`/`hold-ok`/`hold-fail` (a segment fails: loader kept alive / loading again / buffer ran out), `mp4` (player fell back to mp4), `cdn-down`/`cdn-ok`, `switched` (`why`: pause/stall/seek/play; also timeout before 1.5.1), `switch-fail`, `skip-unknown` (an unrelated mp4) |
| `pf-stat`, `pf` | prefetch | every 10 s: total speed, per-connection speed, gain, cache hits; failures and end of episode |

The log keeps 14 days, up to the last 150 sessions. Only the host and the last part of each URL path are
stored, so link tokens are never saved.
