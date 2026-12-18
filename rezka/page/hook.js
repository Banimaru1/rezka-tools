// Выполняется в мире страницы (фон внедряет через chrome.scripting, world: "MAIN").
// Оборачивает XMLHttpRequest и fetch, чтобы мерить каждый запрос плеера: статус, время до первого байта,
// полное время и объём. Результат уходит в content-скрипт через window.postMessage({__rz:"hook"}).
//
// Для страничных модулей (rezka/page/*.js, внедряются следом) есть window.__rzPage:
//   post(t, d)            — событие в content-скрипт (там оно станет "page:<t>")
//   onCmd(t, fn)          — команда из content-модуля: window.postMessage({__rz:"cmd", t, d})
//   intercept(fn)         — перехват XHR перед отправкой: fn(xhr, info) → null или Promise<url|null>;
//                           если промис вернул url, запрос уйдёт на этот url (например, blob: из кэша)
//   classify(url), origFetch
//   media.load(url, {signal}) — скачать кусок видео: {ok, st, ttfb, ms, buf, h}; rescue.js подменяет его загрузчиком,
//                           который при сбое берёт тот же кусок с запасного сервера. media.has(url) — кусок уже скачан заранее
(function () {
  "use strict";
  if (window.__rzPage) return;

  const MEDIA = /\.(m3u8|ts|m4s|m4v|mp4|m4a|aac|vtt|webm)(?=$|[?#:/])|:hls:|\/hls\//i;
  const post = (t, d) => window.postMessage({ __rz: "hook", t, d }, location.origin);

  function classify(u) {
    let x;
    try {
      x = new URL(u, location.href);
    } catch {
      return null;
    }
    if (x.protocol === "blob:") return null;
    const p = x.pathname;
    let k = null;
    if (/\.m3u8/i.test(p)) k = "pl";
    else if (/\.vtt/i.test(p)) k = "sub";
    else if (MEDIA.test(p)) k = "seg";
    else if (x.origin === location.origin && /\/ajax\//.test(p)) k = "api";
    if (!k) return null;
    // Хост и последний кусок пути: токены из ссылки в журнал не попадают.
    return { k, h: x.host, p: (p.split("/").pop() || p).slice(-70) };
  }

  // ---- команды от content-модулей ----
  const cmds = {};
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.__rz !== "cmd") return;
    const fn = cmds[e.data.t];
    if (fn) {
      try {
        fn(e.data.d);
      } catch (err) {
        console.warn("[rz] cmd", e.data.t, err);
      }
    }
  });

  // ---- XMLHttpRequest (им грузит hls.js в Playerjs) ----
  const interceptors = [];
  const XP = XMLHttpRequest.prototype;
  const origOpen = XP.open;
  const origSend = XP.send;
  const origSetHeader = XP.setRequestHeader;
  const origAbort = XP.abort;

  XP.open = function (m, u) {
    try {
      this.__rzM = m;
      this.__rzU = String(u);
      this.__rzHdr = [];
      this.__rzAborted = false;
      this.__rzPf = 0;
    } catch {}
    return origOpen.apply(this, arguments);
  };
  XP.setRequestHeader = function (k, v) {
    if (this.__rzHdr) this.__rzHdr.push([k, v]);
    return origSetHeader.apply(this, arguments);
  };
  XP.abort = function () {
    this.__rzAborted = true;
    return origAbort.apply(this, arguments);
  };

  XP.send = function (body) {
    const xhr = this;
    const c = xhr.__rzU && classify(xhr.__rzU);
    if (c) {
      const t0 = performance.now();
      let ttfb = null;
      let fail = null;
      xhr.addEventListener("readystatechange", () => {
        if (xhr.readyState >= 2 && ttfb == null) ttfb = performance.now() - t0;
      });
      for (const t of ["error", "timeout", "abort"]) xhr.addEventListener(t, () => (fail = t));
      xhr.addEventListener("loadend", (e) => {
        post("req", Object.assign({}, c, {
          st: xhr.status,
          ok: !fail && xhr.status >= 200 && xhr.status < 400,
          ms: Math.round(performance.now() - t0),
          ttfb: ttfb == null ? null : Math.round(ttfb),
          b: e.loaded || 0,
          err: fail,
          via: "xhr",
          pf: xhr.__rzPf ? 1 : undefined, // отдан из кэша предзагрузки: время = сколько плеер ждал
        }));
      });

      for (const ic of interceptors) {
        let r = null;
        try {
          r = ic(xhr, c);
        } catch (e) {
          console.warn("[rz] intercept", e);
        }
        if (!r) continue;
        Promise.resolve(r)
          .catch(() => null)
          .then((url) => {
            if (xhr.__rzAborted) return; // плеер успел отменить запрос, пока мы ждали
            if (url) {
              // Повторный open сбрасывает заголовки — переносим их (кроме Range: у кэша весь файл).
              const hdr = xhr.__rzHdr || [];
              const m = xhr.__rzM || "GET";
              origOpen.call(xhr, m, url, true);
              for (const [k, v] of hdr) if (!/^range$/i.test(k)) origSetHeader.call(xhr, k, v);
            }
            origSend.call(xhr, body);
          });
        return;
      }
    }
    return origSend.apply(this, arguments);
  };

  // ---- fetch ----
  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    const u = typeof input === "string" ? input : input && input.url;
    const c = u && classify(String(u));
    const p = origFetch.apply(this, arguments);
    if (!c) return p;
    const t0 = performance.now();
    p.then(
      (r) => {
        const ttfb = Math.round(performance.now() - t0);
        const base = Object.assign(c, { st: r.status, ok: r.ok, ttfb, via: "fetch" });
        if (c.k !== "seg" || !r.body) {
          post("req", Object.assign(base, { ms: ttfb, b: +r.headers.get("content-length") || 0, partial: 1 }));
          return;
        }
        // Дочитываем копию тела, чтобы узнать настоящее время загрузки сегмента.
        let b = 0;
        const rd = r.clone().body.getReader();
        const pump = () =>
          rd.read().then(({ done, value }) => {
            if (done) return post("req", Object.assign(base, { ms: Math.round(performance.now() - t0), b }));
            b += value.byteLength;
            return pump();
          });
        pump().catch((e) => post("req", Object.assign(base, { ok: false, ms: Math.round(performance.now() - t0), b, err: (e && e.name) || "error" })));
      },
      (e) => post("req", Object.assign(c, { st: 0, ok: false, ms: Math.round(performance.now() - t0), b: 0, err: (e && e.name) || "error", via: "fetch" }))
    );
    return p;
  };

  // ---- память вкладки (только Chrome) ----
  setInterval(() => {
    const m = performance.memory;
    if (m) post("mem", { used: Math.round(m.usedJSHeapSize / 1048576), total: Math.round(m.totalJSHeapSize / 1048576) });
  }, 10000);

  const media = {
    has: () => false,
    async load(url, o) {
      const t0 = performance.now();
      const r = await origFetch.call(window, url, { signal: o && o.signal, credentials: "same-origin" });
      const ttfb = Math.round(performance.now() - t0);
      if (!r.ok) return { ok: false, st: r.status };
      const buf = await r.arrayBuffer();
      return { ok: true, st: r.status, ttfb, ms: Math.round(performance.now() - t0), buf };
    },
  };

  Object.defineProperty(window, "__rzPage", {
    value: Object.freeze({
      post,
      classify,
      media,
      origFetch: origFetch.bind(window),
      onCmd: (t, fn) => (cmds[t] = fn),
      intercept: (fn) => interceptors.push(fn),
    }),
  });
  // Страничные модули внедряются тем же вызовом сразу после этого файла; "ready" уходит после них.
  setTimeout(() => post("ready", {}), 0);
})();
