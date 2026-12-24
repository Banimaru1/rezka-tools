// Защита от сбоев CDN (мир страницы). Пара к content/modules/rescue.js.
//
// Плеер rezka (Playerjs) получает для каждого качества строку «HLS на CDN or HLS на запасном or mp4 на CDN or mp4
// на запасном». Если кусок не отдаётся, hls.js просит его у того же сервера ещё ~30 с (даже когда буфер уже пуст и
// картинка стоит), потом Playerjs уничтожает загрузчик — даже если в буфере ещё минуты видео — и перебирает варианты дальше. Серия
// доигрывает цельным mp4: буфер 2–10 с, предзагрузка не работает.
//
// 1) Запасной сервер: один и тот же файл лежит на обоих серверах. Не отдал один — тот же список или кусок сразу
//    берём с другого (P.media.load; им же качает prefetch.js).
// 2) Удержание: пока в буфере есть видео, фатальную ошибку куска не показываем Playerjs, а запускаем загрузку снова.
//    Буфер кончился, а куска всё нет — наоборот, не ждём hls.js и сразу отправляем плеер на mp4.
// 3) Возврат: если плеер всё-таки играет mp4, content-модуль просит проверить CDN ("rescue-check"). Проверка заодно
//    скачивает список и куски вокруг текущей секунды, поэтому переключение ("rescue-switch") не ждёт сеть:
//    CDNPlayer.api("play", "[skipads]полная строка серии[seek:N]"), загрузка сразу с нужной секунды, поверх — застывший кадр.
//    Полную строку серии берём со страницы (initCDN…Events(…{"streams":…})) и из ответов /ajax/get_cdn_series/.
(function () {
  "use strict";
  const P = window.__rzPage;
  if (!P || window.__rzRescue) return;
  window.__rzRescue = 1;

  const cfg = { retry: false };
  const state = { streams: null, subtitle: null, from: null };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const now = () => performance.now();
  const LIST_WINDOW = 5000; // столько добиваемся списка кусков, потом пусть плеер идёт к mp4
  const LIST_GAPS = [300, 700, 1200, 1500];
  const LIST_HEDGE = 1500; // основной сервер молчит дольше — параллельно спрашиваем запасной
  const SEG_HEDGE = 4000;
  const IDLE = 8000; // кусок перестал идти — считаем попытку сбойной
  const BAD_FOR = 15000; // после сбоя столько времени спрашиваем оба сервера сразу
  const HOLD_GAPS = [50, 300, 800, 1500, 2500];
  const DRY = 4000; // буфер пуст столько — уходим на mp4
  const DRY_LONG = 300; // то же, если оба сервера не отвечают уже 10 с
  const WARM_TTL = 60000;

  // ---------- полная строка источников серии ----------
  function unjson(s) {
    try {
      return JSON.parse('"' + s + '"');
    } catch {
      return null;
    }
  }
  function fromPage() {
    for (const sc of document.scripts) {
      if (sc.src) continue;
      const t = sc.textContent;
      if (t.indexOf("initCDN") < 0) continue;
      const m = /"streams":"((?:[^"\\]|\\.)*)"/.exec(t);
      if (!m) continue;
      const s = unjson(m[1]);
      if (!s) continue;
      const sub = /"subtitle":"((?:[^"\\]|\\.)*)"/.exec(t);
      state.streams = s;
      state.subtitle = sub ? unjson(sub[1]) : null;
      state.from = "page";
      return;
    }
  }
  fromPage();
  if (!state.streams) document.addEventListener("DOMContentLoaded", fromPage, { once: true });

  // ---------- один файл на разных серверах ----------
  const bad = new Map(); // сервер → до какого времени считаем его сбойным
  const hostOf = (u) => {
    try {
      return new URL(u, location.href).host;
    } catch {
      return "";
    }
  };
  const isBad = (u) => (bad.get(hostOf(u)) || 0) > now();
  const markBad = (u) => bad.set(hostOf(u), now() + BAD_FOR);
  const fileOf = (u) => (/([^/?#]+?\.mp4)(?=:hls:|[?#]|$)/i.exec(String(u || "")) || [])[1] || "";

  const links = () => (state.streams && state.streams[0] !== "#" && state.streams.match(/https?:\/\/[^\s,\[\]"]+/g)) || []; // "#h…" — строка зашифрована (некоторые зеркала)

  // Адреса того же файла на других серверах из строки серии (хвост ":hls:…" сохраняем).
  function mirrors(url) {
    const tail = /:hls:.*$/.exec(url);
    const f = fileOf(url);
    if (!tail || !f) return [];
    const seen = new Set([hostOf(url)]);
    const out = [];
    for (const u of links()) {
      if (fileOf(u) !== f || seen.has(hostOf(u))) continue;
      seen.add(hostOf(u));
      out.push(u.replace(/:hls:.*$/, "") + tail[0]);
    }
    return out;
  }

  // Одна попытка. Ответ: {ok, st, url, ttfb, ms, buf} или {ok:false, st, err}. total — предел на всё.
  async function get(url, o) {
    const ctrl = new AbortController();
    const stop = () => ctrl.abort();
    if (o.signal) o.signal.aborted ? stop() : o.signal.addEventListener("abort", stop, { once: true });
    const t0 = now();
    let slow = false;
    const cut = () => ((slow = true), stop());
    const whole = o.total ? setTimeout(cut, o.total) : 0;
    let idle = 0;
    const tick = () => (clearTimeout(idle), (idle = setTimeout(cut, IDLE)));
    try {
      tick();
      const r = await P.origFetch(url, { signal: ctrl.signal, credentials: "omit", cache: o.cache || "default" });
      const ttfb = Math.round(now() - t0);
      if (!r.ok) return { ok: false, st: r.status };
      if (o.onHead) o.onHead();
      const parts = [];
      if (r.body) {
        const rd = r.body.getReader();
        for (;;) {
          tick();
          const { done, value } = await rd.read();
          if (done) break;
          parts.push(value);
        }
      }
      const buf = await new Blob(parts).arrayBuffer();
      return { ok: true, st: r.status, url: r.url || url, ttfb, ms: Math.round(now() - t0), buf };
    } catch (e) {
      return { ok: false, st: 0, err: slow ? "timeout" : (e && e.name) || "error" };
    } finally {
      clearTimeout(whole);
      clearTimeout(idle);
      if (o.signal) o.signal.removeEventListener("abort", stop);
    }
  }

  // Первый сервер; при сбое, долгом молчании или если он недавно сбоил — сразу следующий. Побеждает первый ответ.
  function race(urls, o) {
    return new Promise((res) => {
      const runs = [];
      const fails = [];
      let i = 0, busy = 0, over = false, timer = 0;
      const finish = (r) => {
        if (over) return;
        over = true;
        clearTimeout(timer);
        if (o.signal) o.signal.removeEventListener("abort", aborted);
        for (const c of runs) if (c !== r.ctrl) c.abort();
        res(Object.assign(r, { fails }));
      };
      const aborted = () => finish({ ok: false, st: 0, err: "AbortError" });
      const next = () => {
        clearTimeout(timer);
        if (over || i >= urls.length) return;
        const u = urls[i++];
        const ctrl = new AbortController();
        runs.push(ctrl);
        busy++;
        const quick = isBad(u);
        const onHead = () => clearTimeout(timer);
        get(u, { signal: ctrl.signal, total: o.total, cache: o.cache, onHead }).then((r) => {
          busy--;
          if (over) return;
          if (r.ok && (!o.good || o.good(r))) {
            bad.delete(hostOf(u));
            return finish(Object.assign(r, { from: u, ctrl }));
          }
          r.ok = false;
          fails.push(r.st || r.err);
          markBad(u);
          if (i < urls.length) next();
          else if (!busy) finish(Object.assign(r, { from: u }));
        });
        if (i < urls.length)
          timer = setTimeout(() => {
            if (!quick) markBad(u); // молчал слишком долго
            next();
          }, quick ? 0 : o.hedge);
      };
      if (o.signal) {
        if (o.signal.aborted) return aborted();
        o.signal.addEventListener("abort", aborted, { once: true });
      }
      next();
    });
  }

  // ---------- куски ----------
  const SEG = /([/:]seg-)(\d+)(?=[-.])/i;
  const counts = new Map(); // файл → сколько в нём кусков (из списка)
  const warm = new Map(); // адрес куска → blob:, скачан заранее для возврата
  const flight = new Map(); // адрес → загрузка с запасного, общая для повторов hls.js (он ждёт первый байт лишь 10 с)

  async function loadSeg(url, o) {
    const idx = +(SEG.exec(url) || [])[2] || 0;
    const n = counts.get(fileOf(url)) || 0;
    if (n && idx > n) return { ok: false, st: 404 }; // за концом серии — не сбой
    const r = await race([url].concat(cfg.retry ? mirrors(url) : []), { signal: o && o.signal, hedge: SEG_HEDGE });
    if (r.ok) {
      r.h = hostOf(r.from);
      if (r.fails.length) P.post("rescue", { ev: "mirror", idx, h: r.h, ms: r.ms, fails: r.fails });
    } else if (n) r.hole = true; // кусок в серии есть, но не отдался
    return r;
  }
  P.media.load = loadSeg;
  P.media.has = (url) => warm.has(url);

  const toBlob = (data, type) => URL.createObjectURL(new Blob([data], { type: type || "video/mp2t" }));
  const later = (blob, ms) => setTimeout(() => URL.revokeObjectURL(blob), ms);

  // ---------- перехват запросов плеера ----------
  const absOf = (u) => {
    try {
      return new URL(u, location.href).href;
    } catch {
      return null;
    }
  };
  P.intercept((xhr, c) => {
    // ответы сайта со ссылками на серию/фильм (смена серии, озвучки)
    if (c.k === "api" && /\/ajax\/get_cdn_series\/|\/ajax\/get_movie\//.test(xhr.__rzU || "")) {
      xhr.addEventListener("load", () => {
        try {
          const j = JSON.parse(xhr.responseText);
          if (j && j.success && typeof j.url === "string" && j.url) {
            state.streams = j.url;
            state.subtitle = typeof j.subtitle === "string" && j.subtitle ? j.subtitle : null;
            state.from = "ajax";
          }
        } catch {}
      });
      return null;
    }
    if (c.k !== "pl" && c.k !== "seg") return null;
    patchHls();
    if ((xhr.__rzHdr || []).some(([k]) => /^range$/i.test(k))) return null;
    const abs = absOf(xhr.__rzU);
    if (!abs) return null;
    if (c.k === "pl") {
      const ready = warmList(abs);
      return ready ? Promise.resolve(ready) : cfg.retry ? loadList(abs, c) : null;
    }
    if (!SEG.test(abs)) return null;
    const ready = warm.get(abs);
    if (ready) {
      xhr.__rzPf = 1;
      return Promise.resolve(ready);
    }
    // обычно кусок, которого нет в предзагрузке, плеер качает сам; вмешиваемся, только если сервер недавно сбоил
    if (!cfg.retry || !isBad(abs) || !mirrors(abs).length) return null;
    let p = flight.get(abs);
    if (!p) {
      p = loadSeg(abs).then((r) => {
        setTimeout(() => flight.delete(abs), r.ok ? 20000 : 0);
        if (!r.ok) return null;
        P.post("req", { k: "seg", h: r.h, p: c.p, st: r.st, ok: true, ms: r.ms, ttfb: r.ttfb, b: r.buf.byteLength, via: "rescue" });
        const b = toBlob(r.buf);
        later(b, 60000);
        return b;
      });
      flight.set(abs, p);
    }
    return p.then((b) => {
      if (b) xhr.__rzPf = 1;
      return b;
    });
  });

  // ---------- список кусков ----------
  // Полные адреса вместо относительных: строки без # и URI="…" в тегах (blob: не годится как база).
  function absolutize(text, base) {
    const abs = (u) => {
      try {
        return new URL(u, base).href;
      } catch {
        return u;
      }
    };
    return text
      .split(/\r?\n/)
      .map((line) => {
        const l = line.trim();
        if (!l) return line;
        if (l[0] !== "#") return abs(l);
        return line.replace(/URI="([^"]+)"/g, (_, u) => 'URI="' + abs(u) + '"');
      })
      .join("\n");
  }

  // Куски списка: [{url, end}], end — секунда, на которой кусок кончается.
  function parse(text) {
    const out = [];
    let d = 0, t = 0;
    for (const line of text.split("\n")) {
      const l = line.trim();
      const m = /^#EXTINF:([\d.]+)/.exec(l);
      if (m) d = +m[1];
      else if (l && l[0] !== "#") out.push({ url: l, end: (t += d) });
    }
    return out;
  }

  const decoder = new TextDecoder();
  // Один круг по серверам. Ответ: {ok, text, segs} или {ok:false}.
  async function askList(url, total) {
    const isList = (r) => /^\s*#EXTM3U/.test((r.text = decoder.decode(r.buf)));
    const r = await race([url].concat(mirrors(url)), { hedge: LIST_HEDGE, total, cache: "no-store", good: isList });
    if (r.ok) {
      // куски всегда просим у основного сервера: запасной медленнее, к нему за каждым куском сходит loadSeg
      r.text = absolutize(r.text, r.from === url ? r.url : url);
      r.segs = parse(r.text);
      if (r.segs.length) counts.set(fileOf(url), r.segs.length);
    }
    return r;
  }

  const listBlob = (text) => {
    const b = toBlob(text, "application/vnd.apple.mpegurl");
    later(b, 60000);
    return b;
  };
  let ready = null; // {file, text, till} — список, скачанный заранее для возврата
  const warmList = (url) => (ready && ready.till > now() && ready.file === fileOf(url) ? listBlob(ready.text) : null);

  const dead = new Map(); // файл → до какого времени не пробовать: оба сервера только что не ответили
  // Возвращает blob: со списком. Если не вышло — пустой список: hls.js сразу сообщит об ошибке, и плеер перейдёт
  // к следующему варианту, а не будет ещё до минуты ждать молчащий сервер.
  async function loadList(url, c) {
    const t0 = now();
    const file = fileOf(url);
    const fails = [];
    if (file && (dead.get(file) || 0) > t0) return listBlob("");
    for (let i = 0; ; i++) {
      // тест: window.__rzRescueFail = N — первые N попыток «падают»
      const forced = window.__rzRescueFail > 0 ? (window.__rzRescueFail--, true) : false;
      const left = LIST_WINDOW - (now() - t0);
      const r = forced ? { ok: false, fails: ["test"] } : await askList(url, Math.max(1000, Math.min(4000, left)));
      fails.push(...r.fails);
      if (r.ok) {
        P.post("req", { k: "pl", h: hostOf(r.from), p: c.p, st: r.st, ok: true, ms: r.ms, ttfb: r.ttfb, b: r.buf.byteLength, via: "rescue" });
        if (fails.length) P.post("rescue", { ev: "retry-ok", tries: fails.length + 1, ms: Math.round(now() - t0), fails, h: hostOf(r.from) });
        return listBlob(r.text);
      }
      const gap = LIST_GAPS[Math.min(i, LIST_GAPS.length - 1)];
      if (now() - t0 + gap + 800 > LIST_WINDOW) {
        P.post("rescue", { ev: "retry-fail", tries: fails.length, ms: Math.round(now() - t0), fails });
        if (file) dead.set(file, now() + 6000);
        return listBlob("");
      }
      await sleep(gap);
    }
  }

  // ---------- удержание: фатальная ошибка куска не должна убивать загрузчик ----------
  const ERR = "hlsError";
  let startAt = null; // {t, till} — с какой секунды начать следующей загрузке

  // Экземпляр hls.js спрятан внутри Playerjs, но методы общие: через них и находим его обработчик ошибок.
  function patchHls() {
    const H = window.Hls;
    const pr = H && H.prototype;
    if (!pr || pr.__rz || typeof pr.trigger !== "function" || typeof pr.loadSource !== "function") return;
    Object.defineProperty(pr, "__rz", { value: 1 });
    const trigger = pr.trigger;
    pr.trigger = function (ev, d) {
      try {
        if (ev === ERR && cfg.retry) onHlsError(this, d);
        else if (ev === "hlsFragBuffered" && this.__rzHold) release(this, true);
      } catch {}
      return trigger.apply(this, arguments);
    };
    const loadSource = pr.loadSource;
    pr.loadSource = function () {
      if (startAt && startAt.till > now() && this.config) this.config.startPosition = startAt.t;
      startAt = null;
      return loadSource.apply(this, arguments);
    };
  }

  const isFrag = (d) => !!d && /^fragLoad(Error|TimeOut)$/.test(d.details || "");

  function onHlsError(hls, d) {
    if (!isFrag(d)) return;
    if (d.frag && d.frag.url) markBad(d.frag.url); // повтор пойдёт сразу на оба сервера
    // обработчики самого hls.js записаны со своим context, у обработчика Playerjs context — сам hls
    const evs = hls._emitter && hls._emitter._events && hls._emitter._events[ERR];
    const own = (evs ? [].concat(evs) : []).filter((l) => l.context === hls);
    for (const l of own) {
      if (l.__rz) continue;
      const fn = (l.__rz = l.fn);
      l.fn = function (ev, data) {
        if (cfg.retry && data && data.fatal && isFrag(data) && hls.media) return again(hls);
        return fn.call(hls, ev, data);
      };
    }
    if (own.length && hls.media) watch(hls, d, (data) => own.forEach((l) => l.__rz.call(hls, ERR, data)));
  }

  function ahead(v) {
    const b = v.buffered;
    for (let i = 0; i < b.length; i++) if (b.start(i) <= v.currentTime + 0.3 && b.end(i) >= v.currentTime) return b.end(i) - v.currentTime;
    return 0;
  }

  // С первой ошибки куска следим за буфером. Кончился — сообщаем Playerjs о фатальной ошибке, не дожидаясь hls.js.
  function watch(hls, d, tell) {
    const url = (d.frag && d.frag.url) || ""; // запоминаем сразу: позже hls.js может его стереть
    if (hls.__rzHold) return void Object.assign(hls.__rzHold, { d, url: url || hls.__rzHold.url });
    const v = hls.media;
    const g = { n: 0, t0: now(), dry: 0, timer: 0, d, url };
    Object.defineProperty(hls, "__rzHold", { value: g, configurable: true, writable: true });
    P.post("rescue", { ev: "hold", err: (d.response && d.response.code) || d.details, ahead: Math.round(ahead(v)), ct: Math.round(v.currentTime) });
    g.timer = setInterval(() => {
      if (hls.media !== v) return release(hls, false); // плеер сам всё пересоздал (смена серии, качества)
      const t = now();
      if (v.paused || ahead(v) > 0.5) return void (g.dry = 0);
      g.dry = g.dry || t;
      if (t - g.dry < (t - g.t0 > 10000 ? DRY_LONG : DRY)) return;
      const at = v.currentTime;
      const alt = mirrors(g.url).length;
      if (alt) dead.set(fileOf(g.url), t + 6000); // оба сервера уже спрошены — сразу к mp4
      P.post("rescue", { ev: "hold-fail", n: g.n, ms: Math.round(t - g.t0), alt });
      startAt = { t: at, till: t + 20000 };
      release(hls, false);
      hls.stopLoad();
      const still = freeze(v);
      if (still) {
        const wait = setInterval(() => {
          const n = video();
          const on = n && n !== v && n.readyState >= 2 && !n.seeking && Math.abs(n.currentTime - at) < 4;
          if (on || now() - t > 12000) (clearInterval(wait), still.remove());
        }, 30);
      }
      tell(Object.assign({}, g.d, { type: "networkError", fatal: true }));
    }, 250);
  }

  // hls.js сдался и остановил загрузку — запускаем снова
  function again(hls) {
    const g = hls.__rzHold;
    if (!g) return;
    const gap = HOLD_GAPS[Math.min(g.n++, HOLD_GAPS.length - 1)];
    setTimeout(() => {
      if (hls.__rzHold === g) hls.startLoad(-1);
    }, gap);
  }

  function release(hls, ok) {
    const g = hls.__rzHold;
    if (!g) return;
    clearInterval(g.timer);
    hls.__rzHold = null;
    if (ok) P.post("rescue", { ev: "hold-ok", n: g.n, ms: Math.round(now() - g.t0) });
  }

  // ---------- проверка CDN и возврат на куски ----------
  const video = () => document.querySelector("#oframecdnplayer video") || document.querySelector("video");
  const base = (u) => String(u || "").split(/[?#]/)[0].split("/").pop();

  // Этот mp4 — из ссылок текущей серии (а не реклама или трейлер)?
  function known(mp4) {
    if (!state.streams) return false;
    if (state.streams[0] === "#") return true; // строка зашифрована (зеркала с «#h…») — проверить нельзя, верим
    const b = base(mp4);
    return !!b && state.streams.indexOf(b) >= 0;
  }

  P.media.known = known; // нужен page/player.js

  function clearWarm() {
    for (const b of warm.values()) later(b, 30000);
    warm.clear();
    ready = null;
  }

  P.onCmd("rescue", (d) => {
    cfg.retry = !!d.retry;
  });

  // CDN жив, если отдаёт не только список, но и куски с текущей секунды. Они же пригодятся при переключении.
  P.onCmd("rescue-check", async (d) => {
    const url = String(d.url || "");
    if (!known(url)) return P.post("rescue-res", { id: d.id, ok: false, known: false, from: state.from });
    const t0 = now();
    const res = (ok, x) => P.post("rescue-res", Object.assign({ id: d.id, ok, known: true, ms: Math.round(now() - t0) }, x));
    const r = await askList(url.replace(/[?#].*$/, "") + ":hls:manifest.m3u8", 4000);
    if (!r.ok) return res(false, { st: r.st, err: r.err });
    const v = video();
    const at = v ? v.currentTime : 0;
    const i = Math.max(0, r.segs.findIndex((s) => s.end > at));
    clearWarm();
    const got = await Promise.all(
      r.segs.slice(i, i + (v && v.paused ? 2 : 3)).map(async (s) => {
        const x = await loadSeg(s.url);
        if (x.ok) warm.set(s.url, toBlob(x.buf));
        return x;
      })
    );
    const fail = got.find((x) => !x.ok);
    if (fail) {
      clearWarm();
      return res(false, { st: fail.st, err: fail.err || "seg" });
    }
    ready = { file: fileOf(url), text: r.text, till: now() + WARM_TTL };
    res(true, { st: 200, segs: got.length });
  });

  // Последний кадр поверх плеера, пока Playerjs заводит новый <video>: вместо чёрного экрана.
  function freeze(v) {
    try {
      const host = v.closest("#oframecdnplayer");
      const r = v.getBoundingClientRect();
      if (!host || !v.videoWidth || !r.width) return null;
      const h = host.getBoundingClientRect();
      const c = document.createElement("canvas");
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext("2d").drawImage(v, 0, 0);
      const cs = getComputedStyle(v);
      c.style.cssText = `position:absolute;left:${r.left - h.left}px;top:${r.top - h.top}px;width:${r.width}px;height:${r.height}px;object-fit:${cs.objectFit === "fill" ? "contain" : cs.objectFit};filter:${cs.filter};pointer-events:none;`;
      c.dataset.rzFreeze = "1";
      let box = v;
      while (box.parentElement !== host) box = box.parentElement;
      box.after(c); // над видео, но под кнопками плеера
      return c;
    } catch {
      return null;
    }
  }

  P.onCmd("rescue-switch", async (d) => {
    const t0 = now();
    const done = (ok, extra) => P.post("rescue-res", Object.assign({ id: d.id, ok, ms: Math.round(now() - t0) }, extra));
    const api = window.CDNPlayer && window.CDNPlayer.api;
    if (!api || !state.streams) return done(false, { err: !api ? "no-player" : "no-streams" });
    const old = video();
    const wasMuted = !!d.muted;
    const at = old && Math.abs(old.currentTime - d.t) < 5 ? old.currentTime : d.t;
    patchHls();
    const still = old && freeze(old);
    const thaw = () => still && still.remove();
    startAt = { t: at, till: t0 + 5000 };
    try {
      // метки Playerjs: без рекламного ролика (серия уже идёт) и с нужной секунды, даже если загрузка затянется
      window.CDNPlayer.api("play", "[skipads]" + state.streams + "[seek:" + Math.floor(at) + "]");
    } catch (e) {
      thaw();
      return done(false, { err: "play: " + e.message });
    }
    // Playerjs заводит новый <video> и начинает с нуля — пока не перемотали, держим звук выключенным.
    let v = null;
    while (now() - t0 < 12000) {
      v = video();
      if (v) v.muted = true;
      if (v && v.readyState >= 1 && /^blob:/.test(v.currentSrc)) break;
      await sleep(20);
    }
    if (!v || !/^blob:/.test(v.currentSrc || "")) {
      if (v) v.muted = wasMuted;
      thaw();
      return done(false, { err: "no-hls" });
    }
    try {
      window.CDNPlayer.api("seek", at);
    } catch {}
    const t1 = now();
    while (now() - t1 < 6000 && (Math.abs(v.currentTime - at) > 2 || v.readyState < 3)) {
      v.muted = true;
      await sleep(20);
    }
    try {
      if (d.paused) window.CDNPlayer.api("pause");
      if (d.rate && Math.abs(d.rate - 1) > 0.01) window.CDNPlayer.api("speed", Number(d.rate).toFixed(2));
      if (state.subtitle) window.CDNPlayer.api("subtitle", state.subtitle);
    } catch {}
    v.muted = wasMuted;
    thaw();
    setTimeout(clearWarm, 20000);
    done(true, { t: Math.round(v.currentTime), at: Math.round(at) });
  });
})();
