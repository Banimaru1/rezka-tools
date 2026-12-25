// Модуль «Пропуск заставок и титров».
// Берёт IMDb ID, сезон и серию со страницы rezka, спрашивает фон (rezka/bg/modules/skip.js: IntroDB + SkipDB +
// свои отметки + догадка по соседней серии) и:
//   • показывает кнопку пропуска в стиле сайта, пока идёт заставка / пересказ / титры / анонс;
//   • на титрах в конце серии — «Следующая серия через N» с отменой (или просто кнопку «Следующая серия»);
//   • рисует отметки цветом прямо на полосе перемотки плеера.
// Сдвиг для озвучки: chrome.storage.local "rz_offsets" = { "<translator_id>": мс } (всплывающее окно). К своим
// отметкам (own) сдвиг не применяется — они и так сняты с потока этой озвучки.
// Для других модулей публикует ctx.shared.skip: { page, segs(), active(), skipNow(), next(), hasNext() }.
(function () {
  "use strict";
  const S = globalThis.RZ_SHARED;
  const D = globalThis.RZ_DOM;
  const T = globalThis.RZ_I18N.t;
  const OFF_KEY = S.KEYS.offsets;
  const LABEL = { recap: "Пропустить пересказ", intro: "Пропустить заставку", outro: "Пропустить титры", preview: "Пропустить анонс" };
  // цвета различимы и на серой (загружено), и на синей (просмотрено rgb(0,173,239)) части полосы
  const COLOR = { recap: "#a78bfa", intro: "#facc15", outro: "#fb923c", preview: "#4ade80" };
  const AUTO = { recap: "autoRecap", intro: "autoIntro", outro: "autoOutro" };
  // Отступ снизу: над полосой управления rezka ставит справа ещё ряд квадратных кнопок (верх — около 91px от низа плеера)
  const BOTTOM = "102px";
  const NEAR_END = 15000; // титры считаются «концом серии», если кончаются не раньше чем за 15 с до конца видео

  // IMDb ID: rezka прячет ссылку на IMDb за /help/<base64(url)>/.
  function imdbId() {
    const links = document.querySelectorAll('.b-post__info_rates.imdb a, a[href*="imdb.com/title/"], a[href*="/help/"]');
    for (const a of links) {
      const h = a.getAttribute("href") || "";
      let m = h.match(/imdb\.com\/title\/(tt\d+)/i);
      if (m) return m[1];
      m = h.match(/\/help\/([^/?#]+)/);
      if (!m) continue;
      try {
        const u = decodeURIComponent(atob(decodeURIComponent(m[1])));
        const r = u.match(/imdb\.com\/title\/(tt\d+)/i);
        if (r) return r[1];
      } catch {}
    }
    return null;
  }

  function readPage() {
    const ep = document.querySelector(".b-simple_episode__item.active");
    const tr = document.querySelector(".b-translator__item.active");
    let season = null, episode = null;
    if (ep) {
      season = parseInt(ep.dataset.season_id, 10);
      episode = parseInt(ep.dataset.episode_id, 10);
    } else {
      const m = (location.hash || "").match(/s:(\d+)-e:(\d+)/);
      if (m) { season = +m[1]; episode = +m[2]; }
    }
    if (isNaN(season)) season = null;
    if (isNaN(episode)) episode = null;
    const isTv = !!document.querySelector(".b-simple_episode__item") || episode != null;
    const h1 = document.querySelector(".b-post__title h1");
    return {
      imdb: imdbId(),
      season: isTv ? season : null,
      episode: isTv ? episode : null,
      dub: (tr && tr.dataset.translator_id) || "single",
      dubName: tr ? tr.textContent.trim() : "",
      title: h1 ? h1.textContent.trim() : document.title,
      url: location.href,
    };
  }

  const fmt = (ms) => D.fmtTime(ms / 1000);

  RZ.define({
    id: "skip",
    setup(ctx) {
      const st = ctx.settings;
      let data = null, reqKey = "", page = null, offsets = {}, btn = null, btnAction = null, btnMode = "";
      const autoDone = new Set();
      const cancelled = new Set(); // отсчёты, отменённые пользователем (id отрезка)
      let cd = null; // { id, left (мс), last (performance.now) }

      // ---- сдвиги озвучек и свои отметки ----
      const loadOffsets = () => chrome.storage.local.get([OFF_KEY]).then((o) => (offsets = o[OFF_KEY] || {}), () => {});
      loadOffsets();
      const onStore = (ch, area) => {
        if (area !== "local") return;
        if (ch[OFF_KEY]) offsets = ch[OFF_KEY].newValue || {};
        if (ch[S.KEYS.marks]) { reqKey = ""; refresh(); } // свои отметки поменялись — спросить фон заново
      };
      try {
        chrome.storage.onChanged.addListener(onStore);
        ctx.cleanup(() => { try { chrome.storage.onChanged.removeListener(onStore); } catch {} });
      } catch {}
      const offFor = (s) => (s.own ? 0 : offsets[page && page.dub] || 0);

      // ---- кнопка (в стиле кнопок сайта; на титрах — с обратным отсчётом) ----
      function makeBtn() {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.rzSkip = "";
        Object.assign(b.style, {
          position: "absolute", right: "24px", bottom: BOTTOM, height: "32px", padding: "0 14px",
          backgroundColor: D.BG, color: "#fff", border: "none", outline: "none", borderRadius: "3px",
          font: "400 14px/1 Arial, sans-serif", letterSpacing: "0", textTransform: "none", overflow: "hidden",
          cursor: "pointer", zIndex: "2147483647", display: "inline-flex", alignItems: "center", gap: "7px",
          whiteSpace: "nowrap", boxShadow: "0 2px 8px rgba(0, 0, 0, 0.5)", transition: "background-color .15s ease",
        });
        const q = document.querySelector(".b-simple_season__item, .b-translator__item, .b-post__title h1");
        if (q) b.style.fontFamily = getComputedStyle(q).fontFamily;
        b.innerHTML =
          '<i style="position:absolute;left:0;bottom:0;height:2px;width:0;background:' + D.ACCENT + ';transition:width .25s linear"></i>' +
          '<span></span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="' + D.ACCENT +
          '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" x2="19" y1="5" y2="19"/></svg>' +
          '<span data-cancel style="display:none;margin-left:5px;padding-left:11px;border-left:1px solid rgba(255,255,255,.25);color:#b9c4c2"></span>';
        const svg = b.querySelector("svg"), cancel = b.querySelector("[data-cancel]");
        cancel.textContent = T("Отмена");
        b.addEventListener("mouseenter", () => { b.style.backgroundColor = D.ACCENT; svg.setAttribute("stroke", "#fff"); });
        b.addEventListener("mouseleave", () => { b.style.backgroundColor = D.BG; svg.setAttribute("stroke", D.ACCENT); });
        cancel.addEventListener("mouseenter", () => (cancel.style.color = "#fff"));
        cancel.addEventListener("mouseleave", () => (cancel.style.color = "#b9c4c2"));
        D.shield(b);
        b.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.target.closest("[data-cancel]")) {
            if (cd) cancelled.add(cd.id);
            cd = null;
            ctx.log("skip-next", { cancelled: true });
            return;
          }
          if (btnAction) btnAction();
        });
        return b;
      }
      // mode: "" — обычная кнопка, "cd" — отсчёт (progress 0..1)
      function show(v, text, action, mode, progress, title) {
        if (!btn) btn = makeBtn();
        btnAction = action;
        const [bar, span, , cancel] = btn.children;
        if (span.textContent !== text) span.textContent = text;
        btn.title = (title ? title + " · " : "") + "Enter";
        if (btnMode !== mode) {
          btnMode = mode;
          cancel.style.display = mode === "cd" ? "" : "none";
          bar.style.transition = "none";
          bar.style.width = "0";
          void bar.offsetWidth;
          bar.style.transition = "width .25s linear";
        }
        if (mode === "cd") bar.style.width = Math.round(Math.min(1, Math.max(0, progress)) * 100) + "%";
        const h = D.frame(v);
        if (h) {
          if (btn.parentElement !== h) h.appendChild(btn);
          if (getComputedStyle(h).position === "static") h.style.position = "relative";
          btn.style.position = "absolute"; btn.style.right = "24px"; btn.style.bottom = BOTTOM;
        } else {
          if (btn.parentElement !== document.body) document.body.appendChild(btn);
          btn.style.position = "fixed"; btn.style.right = "40px"; btn.style.bottom = "160px";
        }
      }
      function hide() {
        if (btn) btn.remove();
        btnAction = null;
        btnMode = "";
      }
      ctx.cleanup(hide);

      // Enter — нажать кнопку, пока она на экране (пропуск, «Следующая серия», отсчёт). Иначе Enter не трогаем.
      ctx.listen(window, "keydown", (e) => {
        if (e.key !== "Enter" || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.repeat) return;
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        if (!btn || !btn.isConnected || !btnAction) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        ctx.log("skip-key", { key: "Enter", mode: btnMode || "skip" });
        btnAction();
      }, true);

      // ---- отметки на полосе перемотки ----
      let layer = null, layerSig = "";
      function drawMarks(v) {
        const segs = data && data.segs;
        const tl = st.markers && segs && v && isFinite(v.duration) && v.duration > 0 ? D.timeline(D.frame(v)) : null;
        if (!tl) {
          if (layer) layer.remove();
          layerSig = "";
          return;
        }
        const ref = [...tl.children].find((k) => k !== layer && k.style.bottom === "0px");
        const h = ref ? ref.style.height : "9px";
        const dur = v.duration * 1000;
        const list = Object.entries(segs).map(([t, s]) => ({ t, a: s.start + offFor(s), b: s.end + offFor(s), g: !!s.guess, src: s.src }));
        const sig = JSON.stringify(list) + "|" + Math.round(dur) + "|" + h;
        if (layer && layer.parentElement === tl && tl.lastElementChild === layer && sig === layerSig) return;
        if (!layer) {
          layer = document.createElement("div");
          layer.dataset.rzMarks = "";
          Object.assign(layer.style, { position: "absolute", left: "0", bottom: "0", width: "100%", pointerEvents: "none", zIndex: "1" });
        }
        layer.style.height = h;
        layer.replaceChildren(
          ...list.map((m) => {
            const e = document.createElement("div");
            const left = Math.max(0, Math.min(100, (m.a / dur) * 100));
            const right = Math.max(0, Math.min(100, (m.b / dur) * 100));
            Object.assign(e.style, {
              position: "absolute", top: "0", bottom: "0", left: left + "%", width: Math.max(0.15, right - left) + "%",
              background: m.g
                ? `repeating-linear-gradient(135deg, ${COLOR[m.t]} 0 3px, transparent 3px 6px)`
                : COLOR[m.t],
              opacity: m.g ? "0.75" : "0.85",
            });
            return e;
          })
        );
        if (tl.lastElementChild !== layer) tl.appendChild(layer);
        layerSig = sig;
      }
      ctx.cleanup(() => layer && layer.remove());

      // ---- запрос таймкодов при смене серии / озвучки ----
      // Отметки относятся к одному видео. При смене серии у нового видео сначала нет длительности, а rezka может отметить
      // серию в списке раньше, чем уберёт старое видео, — в это время отметки «чужие», и кнопку показывать нельзя.
      const OLD_VIDEO = 10000; // столько ждём новое видео; если не пришло — серия, видимо, идёт в этом же
      let own = { v: null, src: "", ep: "" }, late = 0;
      const known = (v) => !!v && v.isConnected && isFinite(v.duration) && v.duration >= 60;
      const fits = (v) => known(v) && !late && v === own.v && v.currentSrc === own.src;
      function refresh() {
        const v = ctx.video();
        if (!known(v)) return;
        const p = readPage();
        const ep = [p.imdb, p.season, p.episode, p.dub].join("|");
        if (ep !== own.ep && v === own.v && v.currentSrc === own.src) {
          if (!late) late = performance.now();
          if (performance.now() - late < OLD_VIDEO) return;
        }
        late = 0;
        own = { v, src: v.currentSrc, ep };
        const key = [p.imdb, p.season, p.episode, p.dub, Math.round(v.duration / 5)].join("|");
        if (key === reqKey) { page = p; return; }
        reqKey = key;
        page = p;
        data = null;
        autoDone.clear();
        cancelled.clear();
        cd = null;
        hide();
        drawMarks(v);
        const info = { title: p.title, season: p.season, episode: p.episode, dub: p.dub, dubName: p.dubName, url: p.url };
        if (!p.imdb) {
          ctx.bg("skip-status", { page: Object.assign(info, { error: "На странице нет ссылки на IMDb — не по чему искать таймкоды." }) });
          ctx.log("skip-seg", { error: "no-imdb" });
          return;
        }
        ctx.bg("skip-lookup", {
          q: {
            imdb: p.imdb, season: p.season, episode: p.episode, dub: p.dub, duration: v.duration,
            useIntroDB: !!st.useIntroDB, useSkipDB: !!st.useSkipDB, guess: !!st.guess,
          },
          page: info,
        }).then((r) => {
          if (reqKey !== key) return;
          data = r || { segs: {}, status: { фон: "нет ответа" } };
          const segs = {};
          for (const [t, s] of Object.entries(data.segs || {})) segs[t] = fmt(s.start) + "–" + fmt(s.end) + " " + s.src + (s.guess ? " ≈" : "");
          ctx.log("skip-seg", { imdb: p.imdb, s: p.season, e: p.episode, dur: Math.round(v.duration), segs, status: data.status });
          ctx.emit("skip:segments", data);
          drawMarks(ctx.video());
        });
      }

      function goNext(how) {
        const n = D.nextEpisodeEl();
        if (!n) return false;
        const v = ctx.video();
        start = { v, src: v ? v.currentSrc : "", at: performance.now(), next: 0, tries: 0, ran: false };
        n.click();
        ctx.log("skip", { next: true, how });
        return true;
      }

      // ---- автозапуск новой серии ----
      // По клику на серию rezka собирает плеер без автозапуска: серия загружается, но стоит на паузе. Если переключили
      // мы (отсчёт, кнопка, Enter, N) — дождаться нового видео и запустить его. Клик самого человека не трогаем.
      let start = null; // { v, src — прежнее видео; at; next — когда пробовать снова; tries; ran — уже запускалось }
      const START_WAIT = 20000, START_EVERY = 700;
      const isNewVideo = (v) => !!v && (v !== start.v || (!!v.currentSrc && v.currentSrc !== start.src));
      const startOld = (v) => !!start && !isNewVideo(v) && performance.now() - start.at < 5000; // ещё идёт прежняя серия
      function stopStart(why) {
        if (!start) return;
        ctx.log("skip-start", { why, tries: start.tries, ms: Math.round(performance.now() - start.at) });
        start = null;
      }
      function tryStart() {
        if (!start) return;
        const now = performance.now(), v = ctx.video();
        if (now - start.at > START_WAIT) return stopStart("timeout");
        if (!isNewVideo(v)) return;
        if (!v.paused) {
          start.ran = true;
          if (v.readyState >= 3) stopStart("playing");
          return;
        }
        if (now < start.next) return;
        start.next = now + START_EVERY;
        start.tries++;
        ctx.playerApi("play");
        if (start.tries > 2 && v.readyState >= 1) v.play().catch(() => {}); // плеер не откликается — напрямую
      }
      ctx.interval(tryStart, 200);
      // человек нажал что-то, когда новая серия уже пошла (например, паузу) — больше не вмешиваемся
      for (const ev of ["pointerdown", "keydown"]) ctx.listen(window, ev, () => start && start.ran && stopStart("user"), true);

      function doSkip(v, s, toNext, auto) {
        autoDone.add(s.id);
        cd = null;
        const from = v.currentTime;
        if (toNext && goNext(auto ? "auto" : "button")) {
          // переход сделан
        } else {
          const to = Math.min(s.end, v.duration * 1000 - 300) / 1000;
          v.currentTime = to;
          ctx.log("skip", { type: s.t, from: Math.round(from), to: Math.round(to), auto, src: s.src, guess: s.guess || undefined });
        }
        hide();
      }

      // Отрезок, который идёт сейчас (с учётом сдвига озвучки). Если отрезки перекрываются (например, своя
      // заставка залезает в пересказ из базы), берётся начавшийся позже — он точнее описывает «что идёт сейчас».
      function active(v) {
        if (!fits(v) || !data || !data.segs) return null;
        const t = v.currentTime * 1000;
        let best = null;
        for (const [type, s] of Object.entries(data.segs)) {
          const off = offFor(s);
          const start = s.start + off, end = s.end + off;
          if (t >= start && t < end - 700 && (!best || start > best.start)) {
            best = { t: type, start, end, src: s.src, guess: !!s.guess, own: !!s.own, id: type + ":" + Math.round(start / 1000) };
          }
        }
        return best;
      }

      let lastTick = performance.now();
      function tick() {
        const now = performance.now(), dt = now - lastTick;
        lastTick = now;
        const v = ctx.video();
        if (!fits(v)) refresh();
        drawMarks(v);
        if (!fits(v)) return hide(); // серия переключается или видео открывается заново
        if (startOld(v)) return hide(); // переключаемся: второе нажатие перескочило бы через серию
        const a = active(v);
        if (!a) { cd = null; cancelled.clear(); return hide(); } // ушли с титров — «Отмена» больше не действует
        // открыто меню шестерёнки (оно в том же углу) — кнопку прячем, отсчёт ждёт
        const m = D.settingsMenu(D.frame(v));
        if (m && m.box.style.visibility === "visible") return hide();
        const dur = v.duration * 1000;
        const atEnd = (a.t === "outro" || a.t === "preview") && dur && a.end >= dur - NEAR_END;
        const sleep = ctx.shared.sleep;
        const stopHere = !!(sleep && sleep.stopAtEnd && sleep.stopAtEnd());
        const nextEl = atEnd && !stopHere ? D.nextEpisodeEl() : null;
        // автопропуск — только для точных отметок
        const auto = !a.guess && AUTO[a.t] && st[AUTO[a.t]];
        if (auto && !v.paused && !autoDone.has(a.id) && !(stopHere && atEnd)) return doSkip(v, a, !!nextEl, true);

        if (nextEl && st.autoNext && !a.guess && !cancelled.has(a.id)) {
          const total = (st.autoNextSec || 10) * 1000;
          if (!cd || cd.id !== a.id) cd = { id: a.id, left: total };
          if (!v.paused) cd.left -= Math.min(dt, 1000);
          if (cd.left <= 0) return doSkip(v, a, true, true);
          const sec = Math.ceil(cd.left / 1000);
          return show(v, T("Следующая серия через {n}", { n: sec }), () => doSkip(v, a, true, false), "cd", 1 - cd.left / total);
        }
        cd = null;
        if (nextEl && st.nextEpisode) return show(v, T("Следующая серия"), () => doSkip(v, a, true, false), "");
        if (stopHere && atEnd) return hide(); // таймер сна остановит серию сам
        const label = T(LABEL[a.t]) + (a.guess ? " ≈" : "");
        const title = a.guess ? T("Примерно: отметка взята у серии {ep}", { ep: data.segs[a.t].from || T("по соседству") }) : "";
        show(v, label, () => doSkip(v, a, false, false), "", 0, title);
      }

      // Для клавиш и таймера сна (модуль player).
      const api = (ctx.shared.skip = {
        page: () => page,
        segs: () => (data && data.segs) || null,
        offset: offFor,
        active: () => active(ctx.video()),
        skipNow() {
          const v = ctx.video(), a = active(v);
          if (!a) return null;
          const dur = v.duration * 1000;
          const atEnd = (a.t === "outro" || a.t === "preview") && a.end >= dur - NEAR_END;
          doSkip(v, a, atEnd && !!D.nextEpisodeEl(), false);
          return a.t;
        },
        next: () => !startOld(ctx.video()) && goNext("key"),
        stopStart: () => stopStart("sleep"),
        hasNext: () => !!D.nextEpisodeEl(),
        refresh: () => { reqKey = ""; own.v = null; refresh(); },
      });
      ctx.cleanup(() => { if (ctx.shared.skip === api) delete ctx.shared.skip; });

      ctx.interval(refresh, 1000);
      ctx.interval(tick, 250);
      ctx.onVideo((v) => {
        const h = () => refresh();
        v.addEventListener("loadedmetadata", h);
        v.addEventListener("durationchange", h);
        return () => {
          v.removeEventListener("loadedmetadata", h);
          v.removeEventListener("durationchange", h);
        };
      });
    },
  });
})();
