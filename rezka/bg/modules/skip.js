// Фон модуля «Пропуск заставок»: спрашивает обе открытые базы таймкодов и сводит ответы в один набор.
//   IntroDB — https://introdb.app  (чтение без ключа, данные ODbL)
//   SkipDB  — https://skipdb.tv    (чтение без ключа, данные ODbL 1.0 + reciprocity; умеет сдвигать отметки
//                                    под длину нашего потока — полезно для озвучек с лишним логотипом в начале)
// Запросы идут из фона: у него есть host_permissions, а content-скрипт упёрся бы в CORS.
(() => {
  "use strict";
  const TYPES = ["recap", "intro", "outro", "preview"];
  const TTL = 6 * 3600e3;
  const cache = new Map(); // key -> {t, r}

  async function getJSON(url, ms) {
    const ctl = new AbortController();
    const h = setTimeout(() => ctl.abort(), ms || 8000);
    try {
      const r = await fetch(url, { headers: { Accept: "application/json" }, signal: ctl.signal });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) {
      throw new Error(e.name === "AbortError" ? "нет ответа" : e.message);
    } finally {
      clearTimeout(h);
    }
  }

  const ep = (q) => (q.season != null && q.episode != null ? `&season=${q.season}&episode=${q.episode}` : "");

  async function introdb(q) {
    const j = await getJSON(`https://api.introdb.app/segments?imdb_id=${q.imdb}${ep(q) || "&is_movie=true"}`);
    const out = {};
    if (!j) return out;
    const map = { intro: "intro", recap: "recap", outro: "outro" };
    for (const [k, t] of Object.entries(map)) {
      const s = j[k];
      if (s && s.end_ms > s.start_ms) out[t] = { start: s.start_ms, end: s.end_ms, conf: s.confidence ?? 0.5, n: s.submission_count, src: "IntroDB" };
    }
    return out;
  }

  async function skipdb(q) {
    const dur = q.duration > 0 ? `&duration=${Math.round(q.duration)}` : "";
    const j = await getJSON(`https://api.skipdb.tv/api/segments?imdb_id=${q.imdb}${ep(q)}${dur}`);
    const out = {};
    if (!j || !j.segments) return out;
    for (const t of TYPES) {
      const s = j.segments[t];
      if (s && s.end_ms > s.start_ms) out[t] = { start: s.start_ms, end: s.end_ms, conf: s.confidence ?? 0.5, match: s.match, shifted: s.adjusted, src: "SkipDB" };
    }
    if (j.intro_length_estimate_ms) out._introEstimate = j.intro_length_estimate_ms;
    return out;
  }

  // Какую отметку взять, если есть в обеих базах.
  function pick(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    // SkipDB сверил длину потока — его отметка точнее подогнана под нашу серию.
    if (b.match === "exact" || b.match === "shifted") return b;
    if (b.match === "out-of-range") return a;
    return b.conf > a.conf ? b : a;
  }

  function sane(s, durMs) {
    if (!s) return null;
    if (s.end - s.start < 3000) return null;
    if (durMs && s.start >= durMs) return null;
    if (durMs && s.end > durMs) s.end = durMs;
    return s;
  }

  // Отметки баз для одной серии (с кэшем на 6 часов).
  async function dbLookup(q) {
    const key = [q.imdb, q.season, q.episode, Math.round(q.duration || 0), q.useIntroDB, q.useSkipDB].join("|");
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < TTL) return hit.r;

    const status = {};
    const run = async (name, on, fn) => {
      if (!on) return ((status[name] = "выключен"), {});
      try {
        const r = await fn(q);
        const n = TYPES.filter((t) => r[t]).length;
        status[name] = n ? "есть: " + n : "нет отметок";
        return r;
      } catch (e) {
        status[name] = "ошибка: " + e.message;
        return {};
      }
    };
    const [a, b] = await Promise.all([run("IntroDB", q.useIntroDB, introdb), run("SkipDB", q.useSkipDB, skipdb)]);
    const durMs = q.duration > 0 ? q.duration * 1000 : 0;
    const segs = {};
    for (const t of TYPES) {
      const s = sane(pick(a[t] && Object.assign({}, a[t]), b[t] && Object.assign({}, b[t])), durMs);
      if (s) segs[t] = s;
    }
    const r = { segs, status, introEstimate: b._introEstimate || null };
    cache.set(key, { t: Date.now(), r });
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    return r;
  }

  const S = globalThis.RZ_SHARED;
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // Свои отметки пользователя — в мс потока именно этой озвучки, поэтому сдвиг озвучки к ним не применяется (own: true).
  async function marksFor(q) {
    try {
      const all = (await chrome.storage.local.get([S.KEYS.marks]))[S.KEYS.marks] || {};
      return all[S.marksKey(q.imdb, q.season, q.dub)] || null;
    } catch {
      return null;
    }
  }
  const okSeg = (s) => s && isFinite(s.start) && isFinite(s.end) && s.end - s.start >= 3000;

  // Итог для серии: базы → свои отметки этой серии поверх → догадка для заставки, если её нигде нет.
  // Догадка (guess: true) — только кнопка с пометкой «≈», без автопропуска.
  async function lookup(q) {
    const base = await dbLookup(q);
    const segs = clone(base.segs);
    const status = Object.assign({}, base.status);
    const durMs = q.duration > 0 ? q.duration * 1000 : 0;
    const epKey = q.episode == null ? "m" : String(q.episode);
    const mk = await marksFor(q);
    const mine = mk && mk.eps && mk.eps[epKey];
    let nMine = 0;
    if (mine) {
      for (const t of TYPES) {
        const s = mine[t];
        if (!okSeg(s)) continue;
        segs[t] = { start: s.start, end: durMs ? Math.min(s.end, durMs) : s.end, src: "Мои", own: true };
        nMine++;
      }
    }
    if (nMine) status["Мои"] = "есть: " + nMine;

    if (q.guess && !segs.intro && q.season != null && q.episode != null) {
      // 1) своя заставка из ближайшей по номеру серии этого сезона и озвучки
      let best = null;
      for (const [e, m] of Object.entries((mk && mk.eps) || {})) {
        if (e === epKey || !okSeg(m && m.intro)) continue;
        const d = Math.abs(+e - q.episode);
        if (!best || d < best.d) best = { d, e: +e, s: m.intro };
      }
      if (best) segs.intro = { start: best.s.start, end: best.s.end, src: "Мои", own: true, guess: true, from: best.e };
      // 2) заставка соседней серии из баз
      else {
        for (const e of [q.episode - 1, q.episode + 1]) {
          if (e < 1) continue;
          try {
            const r = await dbLookup(Object.assign({}, q, { episode: e, duration: 0 }));
            const s = r.segs.intro;
            if (okSeg(s) && (!durMs || s.end < durMs)) {
              segs.intro = Object.assign(clone(s), { guess: true, from: e });
              break;
            }
          } catch {}
        }
      }
    }
    return { segs, status, introEstimate: base.introEstimate, at: Date.now() };
  }

  // Значок на иконке расширения: сколько отметок нашлось у серии в этой вкладке («≈» — только догадки).
  function badge(tabId, segs) {
    if (tabId == null || !chrome.action) return;
    const list = Object.values(segs || {});
    const exact = list.filter((s) => !s.guess).length;
    const text = exact ? String(exact) : list.length ? "≈" : "";
    try {
      chrome.action.setBadgeText({ tabId, text }).catch(() => {});
      chrome.action.setBadgeBackgroundColor({ tabId, color: exact ? "#0079a8" : "#5b6664" }).catch(() => {});
      if (chrome.action.setBadgeTextColor) chrome.action.setBadgeTextColor({ tabId, color: "#ffffff" }).catch(() => {});
    } catch {}
  }

  // Последнее состояние по вкладке — для всплывающего окна.
  function putTab(tabId, info) {
    if (tabId == null) return;
    chrome.storage.session.set({ ["rz_skip_tab_" + tabId]: Object.assign({ t: Date.now() }, info) }).catch(() => {});
  }
  chrome.tabs.onRemoved.addListener((id) => chrome.storage.session.remove("rz_skip_tab_" + id).catch(() => {}));

  RZB.handle("skip-lookup", async (m, sender) => {
    const q = m.q || {};
    if (!/^tt\d+$/.test(q.imdb || "")) throw new Error("bad imdb");
    const r = await lookup(q);
    const tabId = sender.tab && sender.tab.id;
    putTab(tabId, Object.assign({}, m.page, { imdb: q.imdb, duration: q.duration, segs: r.segs, status: r.status }));
    badge(tabId, r.segs);
    return r;
  });

  RZB.handle("skip-status", (m, sender) => {
    const tabId = sender.tab && sender.tab.id;
    putTab(tabId, m.page || {});
    badge(tabId, null);
    return true;
  });
})();
