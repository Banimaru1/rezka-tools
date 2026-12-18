// Защита от сбоев CDN (мир страницы). Пара к content/modules/rescue.js.
//
// Плеер rezka (Playerjs) получает для каждого качества строку «HLS на CDN or HLS на запасном or mp4 на CDN or mp4
// на запасном». При первой же ошибке запроса списка кусков (manifest.m3u8) он переходит к следующему варианту и, если
// HLS не открылся, играет цельный mp4 до конца серии: буфер 2–10 с вместо 180 с, предзагрузка не работает.
//
// 1) Повтор: запрос списка кусков плеера мы делаем сами, с повторами до ~8 с (у hls.js на него 10 с), и отдаём плееру
//    готовый текст через blob: (относительные адреса кусков переписываем в полные — blob: не годится как база).
// 2) Возврат: content-модуль замечает, что <video> играет mp4, просит проверить CDN ("rescue-check") и, когда тот
//    ожил, просит переключить ("rescue-switch"): CDNPlayer.api("play", полная строка серии) → seek на ту же секунду.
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
  const RETRY_WINDOW = 8000; // у hls.js на загрузку списка 10 с, после — ошибка и переход на mp4
  const RETRY_GAPS = [600, 1200, 2000, 2500];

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

  // ---------- перехват запросов плеера ----------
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
    if (c.k !== "pl" || !cfg.retry) return null;
    if ((xhr.__rzHdr || []).some(([k]) => /^range$/i.test(k))) return null;
    let abs;
    try {
      abs = new URL(xhr.__rzU, location.href).href;
    } catch {
      return null;
    }
    return loadList(abs, c);
  });

  // Полные адреса вместо относительных: строки без # и URI="…" в тегах.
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

  async function fetchText(url, ms) {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), ms);
    const t0 = now();
    try {
      const r = await P.origFetch(url, { signal: ctrl.signal, credentials: "omit", cache: "no-store" });
      const text = await r.text();
      return { ok: r.ok && /^#EXTM3U/.test(text), st: r.status, text, url: r.url || url, ms: Math.round(now() - t0) };
    } catch (e) {
      return { ok: false, st: 0, err: (e && e.name) || "error", ms: Math.round(now() - t0) };
    } finally {
      clearTimeout(to);
    }
  }

  // Список кусков с повторами. Возвращает blob: с готовым текстом или null (тогда плеер грузит сам, как обычно).
  async function loadList(url, c) {
    const t0 = now();
    const fails = [];
    for (let i = 0; ; i++) {
      // тест: window.__rzRescueFail = N — первые N попыток «падают»
      const forced = window.__rzRescueFail > 0 ? (window.__rzRescueFail--, true) : false;
      const left = RETRY_WINDOW - (now() - t0);
      const r = forced ? { ok: false, st: 0, err: "test", ms: 0 } : await fetchText(url, Math.max(1000, Math.min(4500, left)));
      if (r.ok) {
        P.post("req", { k: "pl", h: c.h, p: c.p, st: r.st, ok: true, ms: r.ms, ttfb: null, b: r.text.length, via: "rescue" });
        if (fails.length) P.post("rescue", { ev: "retry-ok", tries: i + 1, ms: Math.round(now() - t0), fails });
        const blob = URL.createObjectURL(new Blob([absolutize(r.text, r.url)], { type: "application/vnd.apple.mpegurl" }));
        setTimeout(() => URL.revokeObjectURL(blob), 60000);
        return blob;
      }
      fails.push(r.st || r.err);
      const gap = RETRY_GAPS[Math.min(i, RETRY_GAPS.length - 1)];
      if (now() - t0 + gap + 1000 > RETRY_WINDOW) {
        P.post("rescue", { ev: "retry-fail", tries: i + 1, ms: Math.round(now() - t0), fails });
        return null; // пусть плеер попробует сам и, если что, уйдёт на запасной вариант — его вернёт «Возврат»
      }
      await sleep(gap);
    }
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

  P.onCmd("rescue", (d) => {
    cfg.retry = !!d.retry;
  });

  P.onCmd("rescue-check", async (d) => {
    const url = String(d.url || "");
    if (!known(url)) return P.post("rescue-res", { id: d.id, ok: false, known: false, from: state.from });
    const list = url.replace(/[?#].*$/, "") + ":hls:manifest.m3u8";
    const r = await fetchText(list, 8000);
    P.post("rescue-res", { id: d.id, ok: r.ok, known: true, st: r.st, ms: r.ms, err: r.err });
  });

  P.onCmd("rescue-switch", async (d) => {
    const t0 = now();
    const done = (ok, extra) => P.post("rescue-res", Object.assign({ id: d.id, ok, ms: Math.round(now() - t0) }, extra));
    const api = window.CDNPlayer && window.CDNPlayer.api;
    if (!api || !state.streams) return done(false, { err: !api ? "no-player" : "no-streams" });
    const old = video();
    const wasMuted = !!d.muted;
    try {
      window.CDNPlayer.api("play", state.streams);
    } catch (e) {
      return done(false, { err: "play: " + e.message });
    }
    // Playerjs заводит новый <video> и начинает с нуля — пока не перемотали, держим звук выключенным.
    let v = null;
    while (now() - t0 < 15000) {
      v = video();
      if (v) v.muted = true;
      if (v && v !== old && v.readyState >= 1 && /^blob:/.test(v.currentSrc)) break;
      if (v && v === old && /^blob:/.test(v.currentSrc) && v.readyState >= 1) break;
      await sleep(v && v.readyState ? 50 : 20);
    }
    if (!v || !/^blob:/.test(v.currentSrc || "")) {
      if (v) v.muted = wasMuted;
      return done(false, { err: "no-hls" });
    }
    try {
      window.CDNPlayer.api("seek", d.t);
    } catch {}
    const t1 = now();
    while (now() - t1 < 5000 && Math.abs(v.currentTime - d.t) > 2) {
      v.muted = true;
      await sleep(50);
    }
    try {
      if (d.paused) window.CDNPlayer.api("pause");
      if (d.rate && Math.abs(d.rate - 1) > 0.01) window.CDNPlayer.api("speed", Number(d.rate).toFixed(2));
      if (state.subtitle) window.CDNPlayer.api("subtitle", state.subtitle);
    } catch {}
    v.muted = wasMuted;
    done(true, { t: Math.round(v.currentTime), at: Math.round(d.t) });
  });
})();
