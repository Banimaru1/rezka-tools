// Модуль «Без рекламы», фон. Страничные части должны сработать раньше скриптов сайта, поэтому их не внедряет
// content-скрипт (он ждёт настройки и опаздывает), а регистрирует здесь chrome.scripting — по настройкам модуля.
// Смена настройки действует после обновления страницы.
(() => {
  "use strict";
  const S = RZ_SHARED;
  const PARTS = { banners: "rezka/page/ads-banners.js", video: "rezka/page/ads-video.js" };
  const idOf = (k) => "rz-ads-" + k;

  async function apply() {
    const raw = (await chrome.storage.local.get([S.SETTINGS_KEY]))[S.SETTINGS_KEY];
    const set = S.resolveSettings(raw).ads;
    const have = new Set((await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id));
    const off = [], on = [];
    for (const [k, file] of Object.entries(PARTS)) {
      const want = !!(set.enabled && set[k]), id = idOf(k);
      if (!want && have.has(id)) off.push(id);
      if (want && !have.has(id)) on.push({ id, js: [file], matches: ["http://*/*", "https://*/*"], runAt: "document_start", world: "MAIN", allFrames: false });
    }
    if (off.length) await chrome.scripting.unregisterContentScripts({ ids: off });
    if (on.length) await chrome.scripting.registerContentScripts(on);
  }

  let chain = Promise.resolve();
  const sync = () => (chain = chain.then(apply).catch((e) => console.warn("[rz] ads", e)));
  chrome.storage.onChanged.addListener((ch, area) => area === "local" && ch[S.SETTINGS_KEY] && sync());
  sync();
})();
