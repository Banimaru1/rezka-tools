// Модуль «Прогресс серий»: на кнопках «Серия N» — полоска «сколько просмотрено» и галочка у досмотренных,
// на кнопках «Сезон N» — сколько серий сезона досмотрено. Подробности — во всплывающей подсказке кнопки.
// Откуда данные:
//   • localStorage сайта: Playerjs сам хранит "pljsplayfrom_<хост><id>-<озвучка>-<сезон>-<серия>" = "<секунда>--<длина>--<время>";
//   • chrome.storage.local "rz_watch" = { "<id сериала>": { t, e: { "<сезон>-<серия>": [секунда, длина, время, досмотрена] } } } —
//     (у фильма вместо серии ключ "m") наша копия: общая для всех зеркал сайта, а «досмотрена» не пропадает, если серию открыли заново.
// Текста в кнопки не добавляем: сайт читает их содержимое.
(function () {
  "use strict";
  const S = globalThis.RZ_SHARED;
  const D = globalThis.RZ_DOM;
  const I18N = globalThis.RZ_I18N, T = I18N.t;
  const KEY = S.KEYS.watch;
  const DONE = 0.88; // без отметки титров серия считается досмотренной с 88% (дальше обычно титры)
  const SAVE_MS = 15000;

  const CSS = `
    .b-simple_episode__item[data-rz-p], .b-simple_season__item[data-rz-p] { position: relative; }
    [data-rz-prog] { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; pointer-events: none; }
    [data-rz-prog] > i { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: rgba(255, 255, 255, .13); }
    [data-rz-prog] > i > b { display: block; height: 100%; background: #00adef; border-radius: 0 2px 2px 0; transition: width .4s ease; }
    [data-rz-prog] > svg { position: absolute; top: 4px; right: 4px; width: 9px; height: 9px; display: none; }
    [data-rz-p~="done"] > [data-rz-prog] > svg { display: block; }
    [data-rz-prog] > i { display: none; }
    [data-rz-p~="bar"] > [data-rz-prog] > i { display: block; }
    .b-simple_episode__item[data-rz-p~="done"]:not(.active):not(:hover) { color: rgba(255, 255, 255, .55); }
  `;

  const seriesId = () => {
    const m = location.pathname.match(/\/(\d+)-[^/]*\.html/);
    return m ? m[1] : null;
  };
  const isDone = (pos, dur) => dur > 0 && pos / dur >= DONE;

  // Две записи об одной серии: место — из более свежей, «досмотрена» — если так в любой из них.
  function merge(a, b) {
    if (!a) return b;
    if (!b) return a;
    const n = (b[2] || 0) > (a[2] || 0) ? b : a;
    return [n[0], n[1], n[2], a[3] || b[3] ? 1 : 0];
  }

  function fromPlayer(id) {
    const out = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const m = /^pljsplayfrom_.*?\D(\d+)-[^-]+-(\d+)-(\d+)$/.exec(localStorage.key(i) || "");
        if (!m || m[1] !== id) continue;
        const [pos, dur, t] = String(localStorage.getItem(localStorage.key(i))).split("--").map(Number);
        if (!(dur > 60) || !(pos >= 0)) continue;
        const k = m[2] + "-" + m[3];
        out[k] = merge(out[k], [Math.round(pos), Math.round(dur), t || 0, isDone(pos, dur) ? 1 : 0]);
      }
    } catch {} // localStorage может быть закрыт настройками браузера
    return out;
  }

  RZ.define({
    id: "progress",
    setup(ctx) {
      const st = ctx.settings;
      const id = seriesId();
      if (!id) return;
      let eps = {}; // "сезон-серия" -> [pos, dur, t, done]

      const css = document.createElement("style");
      css.dataset.rzProgress = "";
      css.textContent = CSS;
      (document.head || document.documentElement).appendChild(css);

      // ---------- хранилище ----------
      // Дописать записи в rz_watch. Читаем заново перед записью: сериал может быть открыт и в другой вкладке.
      let chain = Promise.resolve();
      const save = (add) => (chain = chain.then(async () => {
        const all = (await chrome.storage.local.get([KEY]))[KEY] || {};
        const cur = all[id] || { t: 0, e: {} };
        const e = Object.assign({}, cur.e);
        for (const [k, v] of Object.entries(add)) e[k] = merge(e[k], v);
        const last = S.lastEpisode([...document.querySelectorAll(".b-simple_episode__item")].map((x) => [+x.dataset.season_id, +x.dataset.episode_id]));
        if (JSON.stringify(e) === JSON.stringify(cur.e) && (!last || last === cur.last)) return;
        all[id] = { t: Date.now(), e };
        if (last || cur.last) all[id].last = last || cur.last;
        await chrome.storage.local.set({ [KEY]: all });
      }).catch(() => {}));

      (async () => {
        const all = (await chrome.storage.local.get([KEY]))[KEY] || {};
        eps = Object.assign({}, (all[id] || {}).e, eps);
        const pl = fromPlayer(id);
        for (const [k, v] of Object.entries(pl)) eps[k] = merge(eps[k], v);
        render();
        if (Object.keys(pl).length || all[id]) save(pl);
      })();
      const onStore = (ch, area) => {
        if (area !== "local" || !ch[KEY]) return;
        const e = ((ch[KEY].newValue || {})[id] || {}).e || {};
        for (const [k, v] of Object.entries(e)) eps[k] = merge(eps[k], v);
        render();
      };
      chrome.storage.onChanged.addListener(onStore);
      ctx.cleanup(() => { try { chrome.storage.onChanged.removeListener(onStore); } catch {} });

      // ---------- текущая серия ----------
      const activeKey = () => {
        const a = document.querySelector(".b-simple_episode__item.active");
        if (a) return a.dataset.season_id + "-" + a.dataset.episode_id;
        return document.querySelector(".b-simple_episode__item, [id^='simple-episodes'], #simple-seasons-tabs") ? null : "m"; // фильм
      };
      ctx.onVideo((v) => {
        // Серия привязывается к видео в момент его загрузки: сразу после клика по другой серии активна уже она,
        // а в плеере ещё идёт старая — её секунды не должны попасть в новую.
        let ep = v.readyState >= 1 ? activeKey() : null;
        let last = 0;
        const bind = () => { ep = activeKey(); last = 0; };
        const note = (force) => {
          if (!ep || ep !== activeKey() || !isFinite(v.duration) || v.duration < 60 || v.currentTime < 5) return;
          const sk = ctx.shared.skip, a = sk && sk.active();
          const credits = !!(a && !a.guess && a.t === "outro" && a.end >= v.duration * 1000 - 15000);
          eps[ep] = merge(eps[ep], [Math.round(v.currentTime), Math.round(v.duration), Date.now(), credits || isDone(v.currentTime, v.duration) ? 1 : 0]);
          render();
          if (force || Date.now() - last > SAVE_MS) {
            last = Date.now();
            save({ [ep]: eps[ep] });
          }
        };
        let lastNote = 0;
        const onTime = () => {
          if (v.paused || Date.now() - lastNote < 2000) return;
          lastNote = Date.now();
          note(false);
        };
        const now = () => note(true);
        v.addEventListener("loadedmetadata", bind);
        v.addEventListener("timeupdate", onTime);
        v.addEventListener("pause", now);
        v.addEventListener("ended", now);
        return () => {
          v.removeEventListener("loadedmetadata", bind);
          v.removeEventListener("timeupdate", onTime);
          v.removeEventListener("pause", now);
          v.removeEventListener("ended", now);
        };
      });

      // ---------- отрисовка ----------
      function paint(el, pct, done, tip) {
        const show = [done && "done", pct > 0 && "bar"].filter(Boolean).join(" ");
        let o = el.querySelector(":scope > [data-rz-prog]");
        if (!show) {
          if (o) unpaint(el);
          return;
        }
        if (!o) {
          o = document.createElement("span");
          o.dataset.rzProg = "";
          o.innerHTML = '<i><b></b></i><svg viewBox="0 0 12 12" fill="none" stroke="#00adef" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 6.5 4.6 9.6 10.5 2.6"/></svg>';
          el.appendChild(o);
        }
        if (el.dataset.rzP !== show) el.dataset.rzP = show;
        const w = Math.round(pct * 1000) / 10 + "%", b = o.firstChild.firstChild;
        if (b.style.width !== w) b.style.width = w;
        if ((!el.title || el.dataset.rzTip != null) && el.title !== tip) {
          el.title = tip;
          el.dataset.rzTip = "";
        }
      }
      function unpaint(el) {
        const o = el.querySelector(":scope > [data-rz-prog]");
        if (o) o.remove();
        delete el.dataset.rzP;
        if (el.dataset.rzTip != null) {
          el.removeAttribute("title");
          delete el.dataset.rzTip;
        }
      }
      const day = (t) => new Date(t).toLocaleDateString(I18N.locale(), { day: "numeric", month: "long" });

      function render() {
        const seasons = {};
        for (const li of document.querySelectorAll(".b-simple_episode__item")) {
          const s = li.dataset.season_id, r = eps[s + "-" + li.dataset.episode_id];
          const c = (seasons[s] = seasons[s] || { n: 0, done: 0 });
          c.n++;
          if (!r) { paint(li, 0, false, ""); continue; }
          const [pos, dur, t, done] = r;
          if (done) c.done++;
          const part = dur ? pos / dur : 0;
          // у досмотренной полоска нужна, только если её пересматривают с начала
          const bar = part > 0.01 && part < DONE ? part : 0;
          const left = Math.max(1, Math.round((dur - pos) / 60));
          const at = T("Остановились на {a} из {b} · осталось {n} мин", { a: D.fmtTime(pos), b: D.fmtTime(dur), n: left });
          paint(li, bar, !!done, done ? T("Просмотрено") + (t ? " · " + day(t) : "") + (bar ? " · " + at : "") : at);
        }
        for (const el of document.querySelectorAll(".b-simple_season__item")) {
          const c = st.seasons && seasons[el.dataset.tab_id];
          if (!c || !c.done) { paint(el, 0, false, ""); continue; }
          const all = c.done >= c.n;
          paint(el, all ? 0 : c.done / c.n, all, all ? T("Сезон просмотрен") : T("Просмотрено серий: {a} из {b}", { a: c.done, b: c.n }));
        }
      }
      ctx.interval(render, 2000); // при смене озвучки сайт перерисовывает список серий
      ctx.cleanup(() => {
        document.querySelectorAll("[data-rz-p]").forEach(unpaint);
        css.remove();
      });
    },
  });
})();
