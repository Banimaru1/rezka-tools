// Ядро Rezka-инструментов на странице сайта (изолированный мир content-скрипта).
// Даёт модулям: включение/выключение из настроек, шину событий, журнал, слежение за <video>,
// связь с фоном и мост к скрипту в мире страницы (rezka/page/hook.js). Модули — rezka/content/modules/*.js.
(function () {
  "use strict";
  if (globalThis.RZ) return;
  const S = globalThis.RZ_SHARED;
  const I18N = globalThis.RZ_I18N; // язык интерфейса: rz_settings.lang ("auto" | "ru" | "en")

  // ---------- шина событий ----------
  const listeners = new Map();
  function on(evt, fn) {
    let set = listeners.get(evt);
    if (!set) listeners.set(evt, (set = new Set()));
    set.add(fn);
    return () => set.delete(fn);
  }
  function emit(evt, data) {
    const set = listeners.get(evt);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(data);
      } catch (e) {
        console.warn("[rz] обработчик", evt, e);
      }
    }
  }

  // ---------- связь с фоном и журнал ----------
  const sid = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  let dead = false;
  let sessionSent = false;
  let lastMetaKey = "";
  const queue = [];

  function shutdown() {
    if (dead) return;
    dead = true; // расширение перезагрузили — старый скрипт на странице больше ничего не может
    for (const r of running.values()) r.stop();
    running.clear();
  }

  function bg(type, payload) {
    if (dead) return Promise.resolve(null);
    try {
      return chrome.runtime.sendMessage(Object.assign({ rz: type, sid }, payload)).then(
        (r) => (r && r.ok ? r.r : null),
        (e) => {
          if (/context invalidated/i.test(String(e && e.message))) shutdown();
          return null;
        }
      );
    } catch (e) {
      shutdown();
      return Promise.resolve(null);
    }
  }

  function pageInfo() {
    const q = (s) => document.querySelector(s);
    const ep = q(".b-simple_episode__item.active");
    const tr = q(".b-translator__item.active");
    const h1 = q(".b-post__title h1") || q(".b-post__title");
    return {
      title: (h1 && h1.textContent.trim()) || document.title,
      season: ep ? ep.dataset.season_id : null,
      episode: ep ? ep.dataset.episode_id : null,
      translator: tr ? (tr.textContent.trim() || tr.title || tr.dataset.translator_id) : null,
    };
  }

  function sessionMeta() {
    const i = pageInfo();
    return { url: location.href, host: location.hostname, title: i.title, season: i.season, episode: i.episode, translator: i.translator, ua: navigator.userAgent };
  }

  function log(mod, kind, data) {
    if (dead) return;
    queue.push({ ts: Date.now(), mod, kind, d: data });
    if (queue.length > 300) flush();
  }

  async function flush() {
    if (dead || !queue.length) return;
    const meta = sessionMeta();
    const key = meta.title + "|" + meta.season + "|" + meta.episode + "|" + meta.translator;
    if (!sessionSent || key !== lastMetaKey) {
      sessionSent = true;
      lastMetaKey = key;
      await bg("session", { meta });
    }
    bg("log", { events: queue.splice(0) });
  }

  // ---------- <video> ----------
  let curVideo = null;
  const videoSubs = new Set();
  function pickVideo() {
    const vs = [...document.querySelectorAll("video")];
    if (!vs.length) return null;
    return vs.find((v) => v.closest("#cdnplayer")) || vs.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  }
  function attachSub(s) {
    if (s.cleanup) {
      try {
        s.cleanup();
      } catch {}
      s.cleanup = null;
    }
    if (!curVideo) return;
    try {
      const r = s.fn(curVideo);
      if (typeof r === "function") s.cleanup = r;
    } catch (e) {
      console.warn("[rz] onVideo", e);
    }
  }
  function checkVideo() {
    const v = pickVideo();
    if (v === curVideo) return;
    curVideo = v;
    for (const s of videoSubs) attachSub(s);
    emit("video", v);
  }
  function onVideo(fn) {
    const s = { fn, cleanup: null };
    videoSubs.add(s);
    attachSub(s);
    return () => {
      videoSubs.delete(s);
      if (s.cleanup) s.cleanup();
    };
  }

  // ---------- API плеера (через rezka/page/player.js в мире страницы) ----------
  let callSeq = 0;
  const calls = new Map();
  on("page:player-res", (d) => {
    const c = d && calls.get(d.id);
    if (!c) return;
    calls.delete(d.id);
    clearTimeout(c.h);
    c.res(d.err ? null : d.r);
  });
  // playerApi("speed") → Promise<значение>; playerApi("speed", "1.25"); playerApi("cancel-next"). null — нет ответа.
  // Осторожно: целое число Playerjs часто понимает как номер пункта меню (speed 1 → 0.5×); значения — строкой "1.00".
  function playerApi(fn, args) {
    const id = "c" + ++callSeq;
    return new Promise((res) => {
      const h = setTimeout(() => (calls.delete(id), res(null)), 1500);
      calls.set(id, { res, h });
      window.postMessage({ __rz: "cmd", t: "player", d: { id, fn, args } }, location.origin);
    });
  }

  // Общее состояние модулей на странице (например, skip публикует сюда текущие отметки, player — таймер сна).
  // Живёт дольше модулей: переживает их перезапуск при смене настроек.
  const shared = {};

  // ---------- модули ----------
  const defs = new Map();
  const running = new Map();
  let raw = {}; // как лежит в chrome.storage
  let settings = {}; // с подставленными значениями по умолчанию
  let booted = false;

  function define(def) {
    if (!def || !def.id || typeof def.setup !== "function") throw new Error("RZ.define: нужен {id, setup}");
    defs.set(def.id, def);
    if (booted) sync();
  }

  function startModule(id) {
    const def = defs.get(id);
    const cleanups = [];
    const add = (f) => (cleanups.push(f), f);
    const ctx = {
      id,
      sid,
      settings: Object.assign({}, settings[id]),
      log: (kind, data) => log(id, kind, data),
      emit,
      on: (e, fn) => add(on(e, fn)),
      listen: (target, type, fn, opts) => {
        target.addEventListener(type, fn, opts);
        return add(() => target.removeEventListener(type, fn, opts));
      },
      interval: (fn, ms) => {
        const h = setInterval(fn, ms);
        return add(() => clearInterval(h));
      },
      timeout: (fn, ms) => {
        const h = setTimeout(fn, ms);
        return add(() => clearTimeout(h));
      },
      onVideo: (fn) => add(onVideo(fn)),
      video: () => curVideo,
      bg,
      pageInfo,
      playerApi,
      shared,
      cleanup: add,
    };
    try {
      const r = def.setup(ctx);
      if (typeof r === "function") cleanups.push(r);
    } catch (e) {
      console.error("[rz] модуль", id, "упал при запуске", e);
    }
    running.set(id, {
      key: JSON.stringify(settings[id]) + (I18N ? I18N.lang() : ""),
      stop() {
        for (const c of cleanups.reverse()) {
          try {
            c();
          } catch {}
        }
      },
    });
  }

  function sync() {
    if (dead) return;
    const extra = [...defs.values()].map((d) => ({ id: d.id, defaultEnabled: d.defaultEnabled, settings: d.settings }));
    settings = S.resolveSettings(raw, extra);
    if (I18N) I18N.set(raw.lang);
    const lang = I18N ? I18N.lang() : "";
    for (const id of defs.keys()) {
      const want = settings[id] && settings[id].enabled;
      const cur = running.get(id);
      const key = JSON.stringify(settings[id]) + lang; // смена языка перезапускает все модули — тексты перерисуются
      if (cur && (!want || cur.key !== key)) {
        cur.stop();
        running.delete(id);
      }
      if (want && !running.has(id)) startModule(id);
    }
  }

  async function loadSettings() {
    try {
      raw = (await chrome.storage.local.get([S.SETTINGS_KEY]))[S.SETTINGS_KEY] || {};
    } catch {}
  }

  // ---------- запуск ----------
  function isRezkaPage() {
    return S.isRezkaHost(location.hostname) || !!(document.querySelector("#cdnplayer") && document.querySelector(".b-post__title"));
  }

  async function boot() {
    if (booted) return;
    await loadSettings();
    booted = true;

    // Мост: rezka/page/hook.js (мир страницы) шлёт postMessage({__rz:"hook", t, d}) → событие "page:<t>".
    window.addEventListener("message", (e) => {
      if (e.source !== window || !e.data || e.data.__rz !== "hook") return;
      emit("page:" + e.data.t, e.data.d);
    });
    bg("inject-hook");

    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local" || !ch[S.SETTINGS_KEY]) return;
      raw = ch[S.SETTINGS_KEY].newValue || {};
      sync();
    });

    let pending = false;
    new MutationObserver(() => {
      if (pending) return;
      pending = true;
      setTimeout(() => ((pending = false), checkVideo()), 500);
    }).observe(document.documentElement, { childList: true, subtree: true });
    setInterval(checkVideo, 3000);
    setInterval(flush, 2000);
    window.addEventListener("pagehide", flush);

    sync();
    checkVideo();
  }

  globalThis.RZ = { define, on, emit, sid, pageInfo, playerApi, shared, video: () => curVideo, version: S.VERSION };

  if (S.isRezkaHost(location.hostname)) boot();
  else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => isRezkaPage() && boot(), { once: true });
  else if (isRezkaPage()) boot();
})();
