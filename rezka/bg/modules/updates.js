// Фон модуля «Обновления»: раз в 12 часов смотрит последний релиз на GitHub. Расширение, установленное из архива,
// Chrome сам не обновляет — поэтому показываем, что вышла новая версия, и ключевые изменения из описания релиза.
// local "rz_update" = { checked, latest, url, zip, notes: {ru, en}, dismissed } ; "rz_news" = { show: "1.4.0" } — показать
// «что нового» после обновления; "rz_onboard" = { done, step } — приветствие при первом запуске.
(() => {
  "use strict";
  const S = globalThis.RZ_SHARED;
  const K = S.KEYS;
  const API = "https://api.github.com/repos/Banimaru1/rezka-tools/releases/latest";
  const HOME = "https://github.com/Banimaru1/rezka-tools/";
  const EVERY = 12 * 3600e3, RETRY = 3600e3;

  const get = async (k) => (await chrome.storage.local.get([k]))[k] || {};
  const cur = () => chrome.runtime.getManifest().version;

  function newer(a, b) {
    const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  }

  // Пункты «- **Главное.** подробности» из раздела с нужным заголовком → [{ t, d }], простой текст без разметки.
  function notes(body, head) {
    const lines = String(body || "").split(/\r?\n/);
    const i = lines.findIndex((l) => /^#+\s/.test(l) && head.test(l));
    if (i < 0) return [];
    const items = [];
    for (const l of lines.slice(i + 1)) {
      if (/^(#+\s|---)/.test(l)) break;
      if (/^[-*]\s+/.test(l)) items.push(l.replace(/^[-*]\s+/, ""));
      else if (l.trim() && items.length) items[items.length - 1] += " " + l.trim();
    }
    const plain = (s) => s.replace(/<[^>]*>/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*`]/g, "").trim();
    return items.slice(0, 6).map((s) => {
      const m = /^\*\*(.+?)\*\*\s*(.*)$/.exec(s);
      return m ? { t: plain(m[1]).replace(/[.:]$/, ""), d: plain(m[2]).slice(0, 220) } : { t: plain(s).slice(0, 220), d: "" };
    });
  }

  const ours = (u) => (String(u || "").startsWith(HOME) ? u : null);
  let running = null;
  // force — по кнопке «Проверить обновление»: сразу, даже если недавно проверяли или модуль выключен
  async function check(force) {
    if (force && running) await running;
    return (running = running || doCheck(force).finally(() => (running = null)));
  }
  async function doCheck(force) {
    const u = await get(K.update);
    if (!force && !S.resolveSettings(await get(S.SETTINGS_KEY)).updates.enabled) return u;
    if (!force && Date.now() - (u.checked || 0) < (u.failed ? RETRY : EVERY)) return u;
    const next = Object.assign({}, u, { checked: Date.now() });
    const ctl = new AbortController(), h = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(API, { headers: { Accept: "application/vnd.github+json" }, credentials: "omit", signal: ctl.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      const v = /^v?(\d+(?:\.\d+){1,3})$/.exec(j.tag_name || "");
      if (!v) throw new Error("bad tag");
      const zip = (j.assets || []).find((a) => /\.zip$/.test(a.name || ""));
      Object.assign(next, {
        failed: false, latest: v[1], url: ours(j.html_url) || HOME + "releases/latest", zip: ours(zip && zip.browser_download_url),
        notes: { ru: notes(j.body, /Что нового/i), en: notes(j.body, /What.?s new/i) },
      });
    } catch {
      next.failed = true;
    } finally {
      clearTimeout(h);
    }
    // «Позже» могли нажать, пока шёл запрос
    next.dismissed = (await get(K.update)).dismissed;
    await chrome.storage.local.set({ [K.update]: next });
    return next;
  }

  // Для карточки на странице и всплывающего окна: { cur, failed, news, update: {v, url, zip, notes, dismissed} | null }
  async function state(force) {
    const u = await check(force), n = await get(K.news);
    const on = force || S.resolveSettings(await get(S.SETTINGS_KEY)).updates.enabled;
    return {
      cur: cur(),
      failed: !!u.failed,
      news: n.show === cur() ? n.show : null,
      update: on && u.latest && newer(u.latest, cur()) ? { v: u.latest, url: u.url, zip: u.zip, notes: u.notes || {}, dismissed: u.dismissed === u.latest } : null,
    };
  }
  RZB.handle("update-state", () => state(false));
  RZB.handle("update-check", () => state(true));
  RZB.handle("update-dismiss", async (m) => {
    const u = await get(K.update);
    u.dismissed = String(m.v);
    await chrome.storage.local.set({ [K.update]: u });
    return true;
  });
  RZB.handle("news-seen", async () => (await chrome.storage.local.set({ [K.news]: { show: null, seen: cur() } }), true));

  if (chrome.runtime.onInstalled) {
    chrome.runtime.onInstalled.addListener(async (d) => {
      const ob = (await chrome.storage.local.get([K.onboard]))[K.onboard];
      if (d.reason === "install" && !ob) await chrome.storage.local.set({ [K.onboard]: { done: false, step: 0 } });
      if (d.reason === "update" && d.previousVersion !== cur()) {
        // обновившимся обучение не навязываем (его можно открыть из окна расширения), показываем «что нового»
        const set = { [K.news]: { show: cur(), from: d.previousVersion } };
        if (!ob) set[K.onboard] = { done: true };
        await chrome.storage.local.set(set);
      }
    });
  }
})();
