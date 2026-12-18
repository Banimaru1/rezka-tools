// Фон модуля «Свои отметки — всем»: отправка своих отметок в открытые базы IntroDB и SkipDB.
// Отправка только по нажатию («Мои отметки» → «Отправить в базы» в плеере или кнопка во всплывающем окне), сама — никогда.
// Уходят IMDb ID, сезон, серия, тип отрезка, начало/конец и длина видео. Ключи лежат в local "rz_accounts" и не синхронизируются.
//   IntroDB: POST https://api.introdb.app/submit         X-API-Key: idb_…   секунды
//   SkipDB:  POST https://api.skipdb.tv/api/segments     X-API-Key: skdb_…  миллисекунды
//            POST https://api.skipdb.tv/api/keys/anonymous — ключ без регистрации (показывается один раз)
(() => {
  "use strict";
  const S = globalThis.RZ_SHARED;
  const K = S.KEYS;
  const TYPES = ["recap", "intro", "outro"];
  const MIN = 5000;
  // пределы длины отрезка в каждой базе, мс
  const BASES = {
    introdb: { name: "IntroDB", max: { intro: 180e3, recap: 480e3, outro: 900e3 } },
    skipdb: { name: "SkipDB", max: { intro: 300e3, recap: 300e3, outro: 900e3 } },
  };

  const get = async (k) => (await chrome.storage.local.get([k]))[k] || {};
  const enabled = async () => !!S.resolveSettings(await get(S.SETTINGS_KEY)).share.enabled;
  const sentKey = (q) => S.marksKey(q.imdb, q.season, q.dub) + "|" + epKey(q);
  const epKey = (q) => (q.episode == null ? "m" : String(q.episode));

  async function post(url, key, body) {
    const ctl = new AbortController();
    const h = setTimeout(() => ctl.abort(), 12000);
    try {
      const headers = { Accept: "application/json", "Content-Type": "application/json" };
      if (key) headers["X-API-Key"] = key;
      const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body || {}), credentials: "omit", signal: ctl.signal });
      const j = await r.json().catch(() => ({}));
      return { st: r.status, j: j || {} };
    } catch (e) {
      return { st: 0, j: { error: e.name === "AbortError" ? "нет ответа" : "нет связи" } };
    } finally {
      clearTimeout(h);
    }
  }

  // Ответ базы → { ok, state: "live" | "review" | "exists" | "rejected" | "key" | "limit" | "error", error }
  function verdict(r) {
    if (r.st === 200 || r.st === 201) {
      const s = r.j.status || (r.j.submission && r.j.submission.status);
      if (s === "rejected") return { ok: false, state: "rejected" };
      return { ok: true, state: s === "approved" || s === "accepted" ? "live" : "review" };
    }
    if (r.st === 409) return r.j.conflicting_segment_id ? { ok: false, state: "error", error: "пересекается с вашей прошлой отметкой" } : { ok: true, state: "exists" };
    if (r.st === 401 || r.st === 403) return { ok: false, state: "key", error: "база не приняла ключ" };
    if (r.st === 429) return { ok: false, state: "limit", error: "слишком много отправок, попробуйте позже" };
    return { ok: false, state: "error", error: String(r.j.error || "HTTP " + r.st).slice(0, 160) };
  }

  // Что отправить: полные отметки этой серии. off — сдвиг озвучки.
  // В IntroDB время «без озвучки студии» (длину видео база не спрашивает), поэтому сдвиг вычитается.
  // SkipDB получает время и длину именно этого видео и сам подгоняет отметку под другие длины.
  function segmentFor(base, type, m, q, off) {
    if (!m || !isFinite(m.start) || !isFinite(m.end)) return { skip: "отметка не закончена" };
    if (m.startSrc && m.startSrc !== BASES[base].name) return { skip: "начало взято из другой базы — отметьте его сами" };
    const dur = Math.round((q.duration || 0) * 1000);
    let start = m.start, end = dur ? Math.min(m.end, dur) : m.end;
    if (base === "introdb" && off) {
      start = start === 0 ? 0 : Math.max(0, start - off);
      end = end - off;
    }
    if (end - start < MIN) return { skip: "короче 5 секунд" };
    if (end - start > BASES[base].max[type]) return { skip: "слишком длинный отрезок для этой базы" };
    return { start: Math.round(start), end: Math.round(end), dur };
  }

  function send(base, key, type, s, q) {
    const tv = q.season != null && q.episode != null;
    if (base === "introdb") {
      const b = { segment_type: type, imdb_id: q.imdb, start_sec: s.start / 1000, end_sec: s.end / 1000 };
      Object.assign(b, tv ? { season: +q.season, episode: +q.episode } : { is_movie: true });
      return post("https://api.introdb.app/submit", key, b);
    }
    const b = { imdb_id: q.imdb, segment_type: type, start_ms: s.start, end_ms: s.end };
    if (s.dur) b.duration_ms = s.dur;
    if (tv) Object.assign(b, { season: +q.season, episode: +q.episode });
    return post("https://api.skipdb.tv/api/segments", key, b);
  }

  async function marksOf(q) {
    const e = (await get(K.marks))[S.marksKey(q.imdb, q.season, q.dub)];
    return (e && e.eps && e.eps[epKey(q)]) || {};
  }
  const same = (a, m) => !!a && a.ok && a.s === m.start && a.e === m.end;

  // { on, bases: ["introdb"], marks: сколько полных отметок, fresh: сколько ещё не отправлено }
  async function state(q) {
    const acc = await get(K.accounts);
    const bases = Object.keys(BASES).filter((b) => acc[b] && acc[b].key);
    const marks = await marksOf(q), sent = (await get(K.sent))[sentKey(q)] || {};
    const full = TYPES.filter((t) => marks[t] && isFinite(marks[t].start) && isFinite(marks[t].end));
    const fresh = full.filter((t) => bases.some((b) => !same((sent[t] || {})[b], marks[t])));
    return { on: await enabled(), bases, marks: full.length, fresh: bases.length ? fresh.length : full.length };
  }

  const okQ = (q) => {
    if (!q || !/^tt\d+$/.test(q.imdb || "")) throw new Error("bad imdb");
    return q;
  };
  RZB.handle("share-state", (m) => state(okQ(m.q)));

  let busy = null;
  RZB.handle("share-send", (m) => {
    const q = okQ(m.q);
    if (busy) return busy;
    return (busy = sendAll(q).finally(() => (busy = null)));
  });

  async function sendAll(q) {
    if (!(await enabled())) return { items: [], error: "off" };
    const acc = await get(K.accounts);
    const bases = Object.keys(BASES).filter((b) => acc[b] && acc[b].key);
    if (!bases.length) return { items: [], error: "no-account" };
    const marks = await marksOf(q), off = (await get(K.offsets))[q.dub] || 0;
    const all = await get(K.sent), sent = all[sentKey(q)] || {};
    const items = [];
    for (const type of TYPES) {
      const mk = marks[type];
      if (!mk) continue;
      for (const base of bases) {
        const name = BASES[base].name;
        if (same((sent[type] || {})[base], mk)) { items.push({ type, base: name, ok: true, state: "same" }); continue; }
        const s = segmentFor(base, type, mk, q, off);
        if (s.skip) { items.push({ type, base: name, ok: false, state: "skip", error: s.skip }); continue; }
        const v = verdict(await send(base, acc[base].key, type, s, q));
        items.push(Object.assign({ type, base: name }, v));
        if (v.ok) {
          sent[type] = Object.assign({}, sent[type], { [base]: { ok: 1, s: mk.start, e: mk.end, state: v.state, t: Date.now() } });
          all[sentKey(q)] = sent;
          await chrome.storage.local.set({ [K.sent]: all });
        }
        if (v.state === "key" || v.state === "limit") bases.splice(bases.indexOf(base), 1, null); // дальше в эту базу не шлём
      }
      for (let i = bases.length - 1; i >= 0; i--) if (!bases[i]) bases.splice(i, 1);
    }
    return { items };
  }

  // Ключ SkipDB без регистрации. Только со страниц расширения (окно, настройки) — по нажатию кнопки.
  RZB.handle("share-anon-key", async (m, sender) => {
    if (sender && sender.tab && !String(sender.url || "").startsWith(chrome.runtime.getURL(""))) throw new Error("not allowed");
    const r = await post("https://api.skipdb.tv/api/keys/anonymous", null, {});
    const key = r.j && r.j.key;
    if (!/^skdb_/.test(key || "")) return { ok: false, error: r.st === 429 ? "слишком много запросов, попробуйте через час" : String(r.j.error || "HTTP " + r.st).slice(0, 160) };
    const acc = await get(K.accounts);
    acc.skipdb = { key, anon: true, t: Date.now() };
    await chrome.storage.local.set({ [K.accounts]: acc });
    return { ok: true };
  });
})();
