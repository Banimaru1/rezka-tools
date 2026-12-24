// Фон модуля «Новые серии»: раз в несколько часов спрашивает у rezka список серий в выбранной озвучке — тем же запросом,
// что и сайт при смене озвучки, — и показывает системное уведомление, если вышла новая. Сайт отвечает только вошедшим,
// поэтому запрос идёт с куками браузера; если вход слетел, пишем об этом в окне расширения (rz_follow_meta.err).
// local "rz_follow" = { "<id>": { title, url, dub, dubName, last: "2-5", seen: "2-4", checked, t } }; last новее seen — есть непросмотренная новая.
(() => {
  "use strict";
  const S = globalThis.RZ_SHARED;
  const KEY = S.KEYS.follow, META = S.KEYS.followMeta;
  const ALARM = "rz-follow";
  const TICK_MIN = 30, GAP = 1500; // между сериалами — пауза, чтобы не дёргать сайт пачкой
  if (!chrome.alarms) return;

  const get = async (k) => (await chrome.storage.local.get([k]))[k] || {};
  const conf = async () => S.resolveSettings(await get(S.SETTINGS_KEY)).follow;
  const cmp = (a, b) => { const x = String(a || "0-0").split("-").map(Number), y = String(b || "0-0").split("-").map(Number); return x[0] - y[0] || x[1] - y[1]; };

  // Все изменения rz_follow — по очереди: проверка идёт долго, а кнопку на странице могут нажать в это время.
  let chain = Promise.resolve();
  const edit = (fn) => {
    const r = chain.then(async () => {
      const all = await get(KEY), res = fn(all);
      await chrome.storage.local.set({ [KEY]: all });
      return res;
    });
    chain = r.catch(() => {});
    return r;
  };

  const attr = (tag, name) => (new RegExp(name + '\\s*=\\s*["\']?(\\d+)').exec(tag) || [])[1];
  // В service worker нет DOMParser — список серий читаем по тегам.
  function lastFrom(html) {
    const eps = [];
    for (const [tag] of String(html || "").matchAll(/<li\b[^>]*b-simple_episode__item[^>]*>/g)) eps.push([+attr(tag, "data-season_id"), +attr(tag, "data-episode_id")]);
    return S.lastEpisode(eps);
  }

  // → "2-5" | null (серий не видно). Бросает ошибку, если сайт не ответил или просит войти.
  async function fetchLast(id, f, origin) {
    const r = await fetch(origin + "/ajax/get_cdn_series/?t=" + Date.now(), {
      method: "POST", credentials: "include", cache: "no-store",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
      body: new URLSearchParams({ id, translator_id: f.dub, action: "get_episodes" }).toString(),
    });
    if (r.status === 401 || r.status === 403 || r.status === 405) throw new Error("login");
    if (!r.ok) throw new Error("HTTP " + r.status);
    let j;
    try { j = JSON.parse(await r.text()); } catch { throw new Error("login"); } // вместо ответа — страница входа
    return j && j.success ? lastFrom(j.episodes) : null;
  }

  async function lang() {
    const raw = await get(S.SETTINGS_KEY);
    if (raw.lang === "ru" || raw.lang === "en") return raw.lang;
    return /^(ru|uk|be|kk)/i.test(chrome.i18n && chrome.i18n.getUILanguage ? chrome.i18n.getUILanguage() : "ru") ? "ru" : "en";
  }
  async function notify(id, f) {
    if (!chrome.notifications) return;
    const [s, e] = f.last.split("-"), en = (await lang()) === "en";
    await chrome.notifications.create("rz-follow-" + id, {
      type: "basic", iconUrl: chrome.runtime.getURL("icons/128.png"),
      title: f.title, message: (en ? `Season ${s}, episode ${e} is out` : `Вышла серия ${e}, сезон ${s}`) + (f.dubName ? " · " + f.dubName : ""),
    });
  }

  let running = null;
  function check(force) {
    if (!running) running = run(force).finally(() => (running = null));
    return running;
  }
  async function run(force) {
    const c = await conf();
    if (!c.enabled) return { n: 0 };
    const every = c.hours * 3600e3 - 60e3, all = await get(KEY), meta = await get(META);
    let news = 0, err = null, asked = 0;
    for (const [id, f] of Object.entries(all)) {
      if (!force && Date.now() - (f.checked || 0) < every) continue;
      if (asked++) await new Promise((r) => setTimeout(r, GAP));
      let last;
      try {
        last = await fetchLast(id, f, meta.origin || new URL(f.url).origin);
      } catch (e) {
        err = String((e && e.message) || e);
        break; // сайт недоступен или просит войти — остальные спрашивать незачем
      }
      const fresh = await edit((a) => {
        const x = a[id];
        if (!x || x.dub !== f.dub) return null; // за это время перестали следить
        x.checked = Date.now();
        if (!last || cmp(last, x.last) <= 0) return null;
        x.last = last;
        return Object.assign({}, x);
      });
      if (fresh) {
        news++;
        await notify(id, fresh).catch((e) => console.warn("[rz] follow", e));
      }
    }
    if (asked) await chrome.storage.local.set({ [META]: Object.assign(await get(META), { err, t: Date.now() }) });
    return { n: news, err };
  }

  const slim = (p) => ({ title: String(p.title || "").slice(0, 200), url: p.url, dub: String(p.dub), dubName: String(p.dubName || "").slice(0, 80), last: p.last });
  RZB.handle("follow-add", (m) => edit((a) => { a[m.p.id] = Object.assign(slim(m.p), { seen: m.p.last, checked: Date.now(), t: Date.now() }); return true; }));
  RZB.handle("follow-del", (m) => edit((a) => delete a[m.p.id]));
  RZB.handle("follow-seen", (m) => edit((a) => {
    const x = a[m.p.id];
    if (!x || x.dub !== String(m.p.dub)) return false;
    if (cmp(m.p.last, x.last) > 0) x.last = m.p.last;
    x.seen = x.last;
    x.url = m.p.url;
    if (chrome.notifications) chrome.notifications.clear("rz-follow-" + m.p.id);
    return true;
  }));
  RZB.handle("follow-origin", async (m) => {
    const meta = await get(META);
    if (!/^https?:\/\//.test(m.origin) || !S.isRezkaHost(new URL(m.origin).hostname) || meta.origin === m.origin) return false;
    await chrome.storage.local.set({ [META]: Object.assign(meta, { origin: m.origin }) });
    return true;
  });
  RZB.handle("follow-check", () => check(true));

  if (chrome.notifications) chrome.notifications.onClicked.addListener(async (nid) => {
    const id = (/^rz-follow-(\d+)$/.exec(nid) || [])[1], f = id && (await get(KEY))[id];
    chrome.notifications.clear(nid);
    if (!f) return;
    const meta = await get(META), u = new URL(f.url);
    chrome.tabs.create({ url: (meta.origin || u.origin) + u.pathname });
  });

  chrome.alarms.onAlarm.addListener((a) => a.name === ALARM && check(false));
  chrome.alarms.get(ALARM).then((a) => a || chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: TICK_MIN }));
})();
