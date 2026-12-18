// Фоновая часть журнала:
//  1) "probe" — замер задержки до интернета (Google), CDN rezka и самого сайта. Если тормозит только CDN —
//     виноват сервер видео; если и Google — виноват интернет/ПК.
//  2) chrome.webRequest — видит то, что не видно странице: коды net::ERR_*, IP сервера (смена узла CDN),
//     запросы из кэша, медленные ответы.
(() => {
  "use strict";
  const MOD = "netlog-bg";
  const MEDIA_RE = RZ_SHARED.MEDIA_RE;

  async function ping(url) {
    const t0 = performance.now();
    try {
      const r = await fetch(url, { method: "HEAD", cache: "no-store", credentials: "omit", redirect: "manual", signal: AbortSignal.timeout(5000) });
      return { ok: true, ms: Math.round(performance.now() - t0), st: r.status };
    } catch (e) {
      return { ok: false, ms: Math.round(performance.now() - t0), err: e && e.name === "TimeoutError" ? "timeout" : String((e && e.message) || e) };
    }
  }

  RZB.handle("probe", async (m) => {
    const cdnOk = typeof m.cdn === "string" && /^[a-z0-9.-]+(:\d+)?$/i.test(m.cdn);
    const siteOk = typeof m.site === "string" && /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(m.site);
    const [inet, cdn, site] = await Promise.all([
      ping("https://www.gstatic.com/generate_204"),
      cdnOk ? ping("https://" + m.cdn + "/") : null,
      siteOk ? ping(m.site + "/favicon.ico") : null,
    ]);
    return { inet, cdn, site, cdnHost: cdnOk ? m.cdn : null };
  });

  // ---- webRequest ----
  const pend = new Map(); // requestId -> {t0, h, p, api, type}
  const lastIp = new Map(); // host -> ip

  function parse(url) {
    try {
      const x = new URL(url);
      return { h: x.host, path: x.pathname, p: (x.pathname.split("/").pop() || x.pathname).slice(-70) };
    } catch {
      return null;
    }
  }

  const filter = { urls: ["<all_urls>"], types: ["media", "xmlhttprequest", "other"] };

  chrome.webRequest.onBeforeRequest.addListener((d) => {
    if (d.tabId < 0 || !RZB.sidForTab(d.tabId)) return;
    const u = parse(d.url);
    if (!u) return;
    const api = RZ_SHARED.isRezkaHost(u.h) && /\/ajax\//.test(u.path);
    if (d.type !== "media" && !MEDIA_RE.test(u.path) && !api) return;
    pend.set(d.requestId, { t0: d.timeStamp, h: u.h, p: u.p, api, type: d.type });
  }, filter);

  chrome.webRequest.onHeadersReceived.addListener(
    (d) => {
      const r = pend.get(d.requestId);
      if (!r) return;
      r.ttfb = Math.round(d.timeStamp - r.t0);
      const cl = (d.responseHeaders || []).find((h) => h.name.toLowerCase() === "content-length");
      if (cl) r.cl = +cl.value;
    },
    filter,
    ["responseHeaders"]
  );

  chrome.webRequest.onCompleted.addListener((d) => {
    const r = pend.get(d.requestId);
    if (!r) return;
    pend.delete(d.requestId);
    const sid = RZB.sidForTab(d.tabId);
    if (!sid) return;
    const ms = Math.round(d.timeStamp - r.t0);
    if (d.ip) {
      const prev = lastIp.get(r.h);
      if (prev && prev !== d.ip) RZB.log(sid, MOD, "ip-change", { h: r.h, from: prev, to: d.ip });
      lastIp.set(r.h, d.ip);
    }
    if (d.statusCode >= 400 || r.api || d.type === "media" || ms > 5000) {
      RZB.log(sid, MOD, "wr", { h: r.h, p: r.p, st: d.statusCode, ms, ttfb: r.ttfb, cl: r.cl, ip: d.ip, cache: d.fromCache ? 1 : 0, t: d.type, api: r.api ? 1 : 0 });
    }
  }, filter);

  chrome.webRequest.onErrorOccurred.addListener((d) => {
    const r = pend.get(d.requestId);
    if (!r) return;
    pend.delete(d.requestId);
    const sid = RZB.sidForTab(d.tabId);
    if (sid) RZB.log(sid, MOD, "wr-err", { h: r.h, p: r.p, err: d.error, ms: Math.round(d.timeStamp - r.t0), ip: d.ip, t: d.type, api: r.api ? 1 : 0 });
  }, filter);

  // Подчистка «зависших» записей.
  setInterval(() => {
    const now = performance.timeOrigin + performance.now();
    for (const [id, r] of pend) if (now - r.t0 > 600000) pend.delete(id);
  }, 60000);
})();
