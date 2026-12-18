// Предзагрузка сегментов (мир страницы). hls.js качает куски видео строго по одному, и каждый
// идёт со скоростью одного соединения с CDN (~4 Мбит/с у rezka). Когда плеер просит seg-N, здесь
// параллельно начинают качаться seg-N+1 … seg-N+K; потом плеер получает их из памяти через blob:.
// Включается командой {__rz:"cmd", t:"prefetch", d:{enabled, ahead}} от content-модуля prefetch.
(function () {
  "use strict";
  const P = window.__rzPage;
  if (!P || window.__rzPrefetch) return;
  window.__rzPrefetch = 1;

  // ".../1080.mp4:hls:seg-12-v1-a1.ts" или ".../seg-12.ts"
  const SEG_RE = /([/:]seg-)(\d+)(?=[-.])/i;
  const cfg = { enabled: false, ahead: 3 };
  const cache = new Map(); // url -> {idx, p, done, ctrl, blob}
  let maxIdx = Infinity; // за концом серии сервер отвечает 404 — дальше не просим
  let lastIdx = -1;
  // Раз в SOLO_EVERY кусков один качается без соседей — так меряется скорость одного соединения,
  // с которой сравнивается общая скорость (иначе не понять, помогает ли параллельность).
  const SOLO_EVERY = 20;
  let sinceSolo = Infinity;

  // Статистика окна (раз в 10 с уходит в журнал).
  let W = newWin();
  let inflight = 0;
  let busySince = 0;
  const running = new Set(); // записи, которые качаются сейчас (для учёта «одиночных» загрузок)
  let soloRef = null; // скорость одного соединения, когда оно качает в одиночку (скользящее среднее), Мбит/с
  function newWin() {
    return { hits: 0, waited: 0, waitMs: 0, misses: 0, fails: 0, b: 0, reqMs: 0, n: 0, busyMs: 0, peak: 0, soloB: 0, soloMs: 0 };
  }

  function split(u) {
    const m = SEG_RE.exec(u);
    if (!m) return null;
    const at = m.index + m[1].length;
    return { idx: +m[2], make: (i) => u.slice(0, at) + i + u.slice(at + m[2].length) };
  }

  function setInflight(d) {
    const now = performance.now();
    if (inflight > 0) W.busyMs += now - busySince;
    busySince = now;
    inflight += d;
    W.peak = Math.max(W.peak, inflight);
    if (d > 0) for (const e of running) e.maxC = Math.max(e.maxC, inflight);
  }

  function drop(url, e) {
    cache.delete(url);
    if (!e.done && e.ctrl) e.ctrl.abort();
    if (e.blob) setTimeout(() => URL.revokeObjectURL(e.blob), 30000);
  }

  function start(url, idx, soloProbe) {
    const ctrl = new AbortController();
    const e = { idx, done: false, ctrl, blob: null, maxC: 0, soloProbe: !!soloProbe };
    sinceSolo++;
    const t0 = performance.now();
    const info = P.classify(url) || { h: "", p: "" };
    running.add(e);
    setInflight(+1);
    e.p = P.media
      .load(url, { signal: ctrl.signal })
      .then((r) => {
        if (!r.ok) {
          if ((r.st === 404 || r.st === 416) && !r.hole) {
            maxIdx = Math.min(maxIdx, idx - 1); // кусков дальше нет — конец серии, это не ошибка
            P.post("pf", { ev: "end", idx });
            return null;
          }
          throw Object.assign(new Error(r.st ? "HTTP " + r.st : r.err || "error"), { name: r.err === "AbortError" ? "AbortError" : "Error" });
        }
        const buf = r.buf;
        const ms = Math.max(1, Math.round(performance.now() - t0));
        W.b += buf.byteLength;
        W.reqMs += ms;
        W.n++;
        if (e.maxC <= 1) {
          W.soloB += buf.byteLength;
          W.soloMs += ms;
          const sp = (buf.byteLength * 8) / ms / 1000;
          soloRef = soloRef == null ? sp : soloRef * 0.7 + sp * 0.3;
        }
        P.post("req", { k: "seg", h: r.h || info.h, p: info.p, st: r.st, ok: true, ms, ttfb: r.ttfb, b: buf.byteLength, via: "prefetch" });
        e.blob = URL.createObjectURL(new Blob([buf]));
        return e.blob;
      })
      .catch((err) => {
        if (err && err.name === "AbortError") return null;
        W.fails++;
        P.post("pf", { ev: "fail", idx, err: String((err && err.message) || err) });
        return null;
      })
      .finally(() => {
        e.done = true;
        running.delete(e);
        setInflight(-1);
      });
    cache.set(url, e);
    return e;
  }

  function schedule(s, canSolo) {
    // Убираем всё, что позади или слишком далеко впереди (перемотка).
    for (const [url, e] of cache) if (e.idx < s.idx - 1 || e.idx > s.idx + cfg.ahead + 2) drop(url, e);
    let busy = 0;
    for (const e of cache.values()) {
      if (e.done) continue;
      if (e.soloProbe) return; // идёт замер одного соединения — не мешаем ему
      busy++;
    }
    if (canSolo && busy === 0 && sinceSolo >= SOLO_EVERY) {
      for (let i = s.idx + 1; i <= Math.min(s.idx + cfg.ahead, maxIdx); i++) {
        const url = s.make(i);
        if (cache.has(url) || P.media.has(url)) continue;
        sinceSolo = 0;
        start(url, i, true);
        return;
      }
    }
    for (let i = s.idx + 1; i <= Math.min(s.idx + cfg.ahead, maxIdx); i++) {
      if (busy >= cfg.ahead) break;
      const url = s.make(i);
      if (cache.has(url) || P.media.has(url)) continue;
      start(url, i);
      busy++;
    }
  }

  P.intercept((xhr, c) => {
    if (!cfg.enabled || c.k !== "seg") return null;
    if ((xhr.__rzHdr || []).some(([k]) => /^range$/i.test(k))) return null; // частичные запросы не трогаем
    let abs;
    try {
      abs = new URL(xhr.__rzU, location.href).href;
    } catch {
      return null;
    }
    const s = split(abs);
    if (!s) return null;
    if (s.idx < lastIdx - 1 || s.idx > lastIdx + cfg.ahead + 2) maxIdx = Infinity; // другая серия/перемотка
    lastIdx = s.idx;
    const e = cache.get(abs);
    // Замер одиночной скорости — только когда плеер сам ничего не качает (кусок уже лежит в кэше).
    schedule(s, !!(e && e.done));
    if (!e) {
      W.misses++;
      return null; // этот кусок плеер качает сам, как обычно
    }
    W.hits++;
    if (!e.done) W.waited++;
    const t0 = performance.now();
    return e.p.then((url) => {
      W.waitMs += performance.now() - t0;
      if (url) {
        xhr.__rzPf = 1;
        cache.delete(abs);
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      } else cache.delete(abs);
      return url; // null → обычная загрузка с сервера
    });
  });

  P.onCmd("prefetch", (d) => {
    cfg.enabled = !!d.enabled;
    cfg.ahead = Math.max(1, Math.min(8, +d.ahead || 3));
    if (!cfg.enabled) for (const [url, e] of cache) drop(url, e);
    P.post("pf", { ev: "config", enabled: cfg.enabled, ahead: cfg.ahead });
  });

  // Итог окна: agg — общая скорость (байты / время, пока шла хоть одна загрузка), per — средняя скорость
  // одного запроса, solo — скорость одного соединения без соседей. gain = agg / solo: во сколько раз
  // параллельная загрузка быстрее обычной. Если CDN режет скорость на весь адрес, gain будет около 1.
  setInterval(() => {
    if (inflight > 0) setInflight(0);
    const w = W;
    W = newWin();
    W.peak = inflight;
    if (!w.n && !w.hits && !w.misses && !w.fails) return;
    const agg = w.busyMs > 0 ? (w.b * 8) / w.busyMs / 1000 : null;
    const per = w.reqMs > 0 ? (w.b * 8) / w.reqMs / 1000 : null;
    P.post("pf-stat", {
      n: w.n,
      mb: Math.round((w.b / 1048576) * 10) / 10,
      agg: agg == null ? null : Math.round(agg * 100) / 100,
      per: per == null ? null : Math.round(per * 100) / 100,
      solo: soloRef == null ? null : Math.round(soloRef * 100) / 100,
      gain: agg && soloRef ? Math.round((agg / soloRef) * 100) / 100 : null,
      hits: w.hits,
      waited: w.waited,
      waitMs: w.hits ? Math.round(w.waitMs / w.hits) : null,
      misses: w.misses,
      fails: w.fails,
      peak: w.peak,
      ahead: cfg.ahead,
    });
  }, 10000);
})();
