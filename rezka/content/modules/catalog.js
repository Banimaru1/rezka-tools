// Модуль «Каталог»: карточки фильмов и сериалов в списках сайта (главная, разделы, поиск, подборки).
//   • Рейтинги Кинопоиска и IMDb на обложке. Берём их у самой rezka — тем же запросом, которым сайт заполняет
//     подсказку при наведении на карточку. Спрашиваем только видимые карточки, по две сразу, и помним две недели (rz_ratings).
//   • Скрытие стран: страна написана на карточке («2024, США, Боевики»), лишних запросов нет.
//   • Просмотренное приглушаем, у начатого пишем, где остановились. Данные — rz_watch модуля progress.
// Карточка: .b-content__inline_item[data-id] > -cover (a > img, .cat, .info) + -link (a — название, div — год, страна, жанр).
(function () {
  "use strict";
  const S = globalThis.RZ_SHARED;
  const D = globalThis.RZ_DOM;
  const T = globalThis.RZ_I18N.t;
  const CARD = ".b-content__inline_item[data-id]";
  const TTL = 14 * 864e5, MAX = 3000; // сколько помним рейтинг и сколько всего
  const JOBS = 2, GAP = 200, MAX_FAILS = 3; // не больше двух запросов сразу; три отказа подряд — до обновления страницы не спрашиваем

  // углы обложки у сайта: справа вверху — тип, слева — кнопка трейлера, слева внизу — серия; рейтинги идут в свободный правый нижний
  const STYLE = `
    .b-content__inline_item[data-rz-hide] { display: none !important; }
    .b-content__inline_item[data-rz-seen="done"] .b-content__inline_item-cover img { opacity: .35; filter: grayscale(.7); transition: opacity .2s ease, filter .2s ease; }
    .b-content__inline_item[data-rz-seen="done"]:hover .b-content__inline_item-cover img { opacity: 1; filter: none; }
    [data-rz-card] { position: absolute; inset: 0; z-index: 2; display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-end; gap: 2px;
      pointer-events: none; font: 700 11px/18px Arial, sans-serif; color: #fff; text-align: left; }
    [data-rz-card] span { padding: 0 6px; background: rgba(16, 25, 24, .88); white-space: nowrap; }
    [data-rz-card] i { font-style: normal; font-weight: 400; opacity: .7; margin-right: 4px; }
    [data-rz-card] .good { color: #6ee7a0; } [data-rz-card] .mid { color: #fde047; } [data-rz-card] .bad { color: #fca5a5; }
    [data-rz-card] .seen { position: absolute; left: 0; top: 0; background: #0079a8; font-weight: 400; }
    .rz-hidden-note { clear: both; margin: 0 0 12px; padding: 8px 12px; border-radius: 3px; background: rgba(0, 121, 168, .12); font: 13px/1.4 Arial, sans-serif; color: inherit; }
    .rz-hidden-note button { all: unset; cursor: pointer; margin-left: 8px; color: #0079a8; text-decoration: underline; }
    .rz-hidden-note button:focus-visible { outline: 2px solid #0079a8; outline-offset: 2px; }
  `;

  // Рядом со скриптом HDrezka Improvement (его классы на body начинаются с r4-).
  //   1. Он снимает float со списка карточек, и на главной колонка «Горячие обновления» падает под весь список, а при
  //      обычной ширине сайта вместо трёх карточек в ряд помещаются две. Возвращаем float и подгоняем ширину колонок.
  //   2. Тип и серия у него — полосы внизу обложки: наши подписи поднимаем над ними. Свой IMDb он пишет под карточкой.
  const MAIN = ":not(.r4-content-size-mobile) .b-content__inline_inner_main";
  const BESIDE_R4 = `
    body[class*="r4-content-size-"]${MAIN} > .b-content__inline_items { float: left; width: 100%; }
    body.r4-content-size-default .b-content__inline_inner_main { padding-right: 326px; }
    body.r4-content-size-default .b-content__inline_inner_main > .b-content__inline_sidebar { width: 326px; margin-right: -326px; }
    body.r4-content-size-default .b-content__inline_inner_main > .b-content__inline_sidebar .b-content__htitle { font-size: 20px; white-space: nowrap; }
    body.r4-style [data-rz-card] { bottom: 28px; }
    body.r4-style .b-content__inline_item-cover:has(.info) [data-rz-card] { bottom: 52px; }
    body.r4-imdb .b-content__inline_item:has(.b-content__inline_item-link > .rating) [data-rz-card] .imdb { display: none; }
  `;

  const words = (s) => String(s || "").toLowerCase().replace(/ё/g, "е").split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  const num = (s) => { const n = parseFloat(String(s || "").replace(",", ".")); return n > 0 && n <= 10 ? n : 0; };

  // Ответ сайта для подсказки → { i: IMDb, k: Кинопоиск }, 0 — оценки нет. null — это не подсказка (просят войти, ошибка).
  function parseRates(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    if (!doc.querySelector(".b-content__bubble_title")) return null;
    const get = (cls, re) => {
      const el = doc.querySelector(".b-content__bubble_rates ." + cls) || [...doc.querySelectorAll(".b-content__bubble_rates span")].find((x) => re.test(x.textContent));
      const b = el && el.querySelector("b");
      return b ? num(b.textContent) : 0;
    };
    return { i: get("imdb", /imdb/i), k: get("kp", /кинопоиск|^\s*кп/i) };
  }

  // Последняя вышедшая серия с карточки: «2 сезон, 5 серия» → [2, 5]
  function lastOnCard(card) {
    const t = ((card.querySelector(".info") || {}).textContent || "").replace(/\s+/g, " ");
    const s = /(\d+)\s*сезон/i.exec(t), e = /(\d+)\s*сери/i.exec(t);
    return s && e ? [+s[1], +e[1]] : null;
  }
  const later = (a, b) => a[0] - b[0] || a[1] - b[1];

  // Запись rz_watch → { done } или { text } для карточки, null — не смотрели
  function seenState(w, card) {
    if (!w || !w.e) return null;
    const eps = Object.keys(w.e).map((k) => k.split("-").map(Number)).filter((x) => x.length === 2 && x.every((n) => n >= 0)).sort(later);
    const film = !eps.length && w.e.m;
    if (film) return film[3] ? { done: true } : film[1] ? { text: T("Просмотрено {n}%", { n: Math.max(1, Math.round((film[0] / film[1]) * 100)) }) } : null;
    if (!eps.length) return null;
    const known = w.last ? w.last.split("-").map(Number) : null, card1 = lastOnCard(card);
    const last = card1 && (!known || later(card1, known) > 0) ? card1 : known;
    const rec = last && w.e[last.join("-")];
    if (rec && rec[3]) return { done: true };
    // где остановились: серия, которую открывали последней
    const cur = eps.reduce((a, b) => ((w.e[b.join("-")][2] || 0) > (w.e[a.join("-")][2] || 0) ? b : a));
    return { text: T("{s} сезон, {e} серия", { s: cur[0], e: cur[1] }) };
  }

  RZ.define({
    id: "catalog",
    setup(ctx) {
      const st = ctx.settings;
      let stopped = false;
      const css = document.createElement("style");
      css.textContent = STYLE + BESIDE_R4;
      (document.head || document.documentElement).appendChild(css);

      const label = (card) => {
        const cover = card.querySelector(".b-content__inline_item-cover");
        if (!cover) return null;
        let o = cover.querySelector(":scope > [data-rz-card]");
        if (!o) {
          if (getComputedStyle(cover).position === "static") cover.style.position = "relative";
          o = document.createElement("div");
          o.dataset.rzCard = "";
          cover.append(o);
        }
        return o;
      };
      const chip = (o, cls, text, name) => {
        let s = o.querySelector("." + cls.split(" ")[0]);
        if (!text) return void (s && s.remove());
        if (!s) o.append((s = document.createElement("span")));
        s.className = cls;
        s.textContent = text;
        if (name) {
          const i = document.createElement("i");
          i.textContent = name;
          s.prepend(i);
        }
      };

      // ================= рейтинги =================
      const RKEY = S.KEYS.ratings;
      let ratings = {}, fresh = {}, saveT = null, busy = 0, fails = 0;
      const queue = [];
      const color = (n) => (n >= 7 ? "good" : n >= 5.5 ? "mid" : "bad");
      function showRates(id) {
        const r = ratings[id];
        if (!r || !(r.i || r.k)) return;
        for (const c of document.querySelectorAll(`.b-content__inline_item[data-id="${CSS.escape(id)}"]`)) {
          const o = label(c);
          if (!o) continue;
          chip(o, "kp " + color(r.k), r.k ? r.k.toFixed(1) : "", T("КП"));
          chip(o, "imdb " + color(r.i), r.i ? r.i.toFixed(1) : "", "IMDb");
        }
      }
      async function saveRates() {
        const add = fresh;
        fresh = {};
        const all = Object.assign((await chrome.storage.local.get([RKEY]))[RKEY] || {}, add);
        const ids = Object.keys(all);
        if (ids.length > MAX) ids.sort((a, b) => all[b].t - all[a].t).slice(MAX).forEach((k) => delete all[k]);
        await chrome.storage.local.set({ [RKEY]: all }).catch(() => {});
      }
      async function ask(id) {
        const r = await fetch("/engine/ajax/quick_content.php", {
          method: "POST", credentials: "same-origin",
          headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" },
          body: "id=" + encodeURIComponent(id) + "&is_touch=1",
        });
        const got = r.ok ? parseRates(await r.text()) : null;
        if (!got) throw new Error("HTTP " + r.status);
        return got;
      }
      function pump() {
        while (!stopped && busy < JOBS && queue.length && fails < MAX_FAILS) {
          const id = queue.shift();
          busy++;
          ask(id).then((r) => {
            fails = 0;
            ratings[id] = fresh[id] = Object.assign(r, { t: Date.now() });
            if (!stopped) showRates(id);
            clearTimeout(saveT);
            saveT = setTimeout(saveRates, 1500);
          }, (e) => {
            if (++fails === MAX_FAILS) ctx.log("ratings-off", { err: String(e && e.message) });
          }).then(() => setTimeout(() => { busy--; pump(); }, GAP));
        }
      }
      const io = st.ratings && new IntersectionObserver((list) => {
        for (const x of list) {
          if (!x.isIntersecting) continue;
          io.unobserve(x.target);
          const id = x.target.dataset.id, r = ratings[id];
          if (r && Date.now() - r.t < TTL) showRates(id);
          else if (!queue.includes(id)) queue.push(id);
        }
        pump();
      }, { rootMargin: "150px" });

      // ================= страны и просмотренное =================
      const hide = new Set(st.hide ? words(st.hideCountries) : []);
      let watch = {}, reveal = false;
      const countryOf = (card) => {
        const d = card.querySelector(".b-content__inline_item-link > div, .b-content__inline_item-link .misc");
        return d ? words(d.textContent).find((x) => hide.has(x)) : null;
      };
      function note(list, n) {
        let el = list.previousElementSibling; // у каждого списка на странице своя заметка
        if (!el || !el.classList.contains("rz-hidden-note")) el = null;
        if (!n) return void (el && el.remove());
        if (!el) {
          el = document.createElement("div");
          el.className = "rz-hidden-note";
          const b = document.createElement("button");
          b.type = "button";
          b.addEventListener("click", () => { reveal = !reveal; scan(); });
          el.append(document.createElement("span"), b);
          list.before(el);
        }
        const text = T("Скрыто по стране: {n}", { n }), act = reveal ? T("Скрыть снова") : T("Показать");
        if (el.firstChild.textContent !== text) el.firstChild.textContent = text;
        if (el.lastChild.textContent !== act) el.lastChild.textContent = act;
      }

      const met = new WeakSet();
      function scan() {
        if (stopped) return;
        const lists = new Map();
        for (const c of document.querySelectorAll(CARD)) {
          if (hide.size) {
            const h = !!countryOf(c), box = c.parentElement;
            if (box) lists.set(box, (lists.get(box) || 0) + (h ? 1 : 0));
            if (h && !reveal) c.dataset.rzHide = "";
            else delete c.dataset.rzHide;
          }
          if (st.seen) {
            const s = seenState(watch[c.dataset.id], c), val = s ? (s.done ? "done" : "part") : "";
            if (val) {
              if (c.dataset.rzSeen !== val) c.dataset.rzSeen = val;
              const o = label(c), text = s.done ? "✓ " + T("Просмотрено") : s.text, old = o && o.querySelector(".seen");
              if (o && (!old || old.textContent !== text)) chip(o, "seen", text);
            }
          }
          if (io && !met.has(c)) {
            met.add(c);
            io.observe(c);
          }
        }
        for (const [box, n] of lists) if (!box.closest(".b-newest_slider")) note(box, n); // в ленте новинок заметке нет места
      }

      (async () => {
        const o = await chrome.storage.local.get([RKEY, S.KEYS.watch]);
        ratings = Object.assign(o[RKEY] || {}, ratings);
        watch = o[S.KEYS.watch] || {};
        scan();
        let t = null; // сайт подгружает карточки без перезагрузки (новинки, поиск)
        const mo = new MutationObserver((list) => {
          if (t || !list.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && (n.matches(CARD) || n.querySelector(CARD))))) return;
          t = setTimeout(() => ((t = null), scan()), 150);
        });
        if (stopped) return;
        mo.observe(document.documentElement, { childList: true, subtree: true });
        ctx.cleanup(() => mo.disconnect());
      })().catch(() => {});
      const onStore = (ch, area) => {
        if (area !== "local" || !ch[S.KEYS.watch]) return;
        watch = ch[S.KEYS.watch].newValue || {};
        scan();
      };
      chrome.storage.onChanged.addListener(onStore);

      ctx.cleanup(() => {
        stopped = true;
        try { chrome.storage.onChanged.removeListener(onStore); } catch {}
        if (io) io.disconnect();
        css.remove();
        document.querySelectorAll("[data-rz-card], .rz-hidden-note").forEach((x) => x.remove());
        for (const c of document.querySelectorAll(CARD)) {
          delete c.dataset.rzHide;
          delete c.dataset.rzSeen;
        }
      });
      ctx.shared.catalog = { parseRates };
    },
  });
})();
