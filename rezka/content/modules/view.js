// Модуль «Просмотр»: удобства поверх плеера, которые не относятся к пропуску и звуковой обработке.
//   • Настоящее качество: в меню шестерёнки у «Качества» — «1080p на деле 720p» и короткая подсказка с размером кадра, если видео меньше выбранного. Размер берём у самого <video>; поднять качество нельзя — только показать.
//   • Своя громкость у каждого сериала: Playerjs помнит одну на всё. Хранится только на этом компьютере (rz_volume):
//     у другого компьютера другие колонки.
//   • Удерживать пробел — ускорение, отпустить — прежняя скорость. Короткое нажатие — пауза, как раньше.
//   • Плеер на всю вкладку (T или пункт меню, Esc — выйти): окно браузера и панель задач остаются на месте.
// Строки меню отдаёт модулю player через ctx.shared.rows — Map «модуль → список строк».
(function () {
  "use strict";
  const S = globalThis.RZ_SHARED;
  const D = globalThis.RZ_DOM;
  const T = globalThis.RZ_I18N.t;
  const HOLD_MS = 300; // дольше — это удержание, а не нажатие
  const MAX_VOLUMES = 300; // сериалов в rz_volume, дальше забываем самые старые
  const TAB_CSS = `
    html[data-rz-tab] { overflow: hidden !important; } /* не трогать body: у rezka он высотой в окно, и страница прыгнула бы наверх */
    html[data-rz-tab] #wrapper { z-index: 2147483000 !important; } /* свой слой: без этого шапка сайта окажется над плеером */
    html[data-rz-tab] #cdnplayer { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important;
      max-width: none !important; max-height: none !important; margin: 0 !important; z-index: 2147483000 !important; background: #000; }
    html[data-rz-tab] #oframecdnplayer { width: 100% !important; height: 100% !important; }
  `;

  const seriesId = () => {
    const m = location.pathname.match(/\/(\d+)-[^/]*\.html/);
    return m ? m[1] : null;
  };

  // Класс качества по размеру кадра. Широкое кино — 1920×800, старое 4:3 — 1440×1080, поэтому хватает одной стороны.
  const CLASSES = [[2160, 3400, 1950], [1440, 2400, 1350], [1080, 1800, 1000], [720, 1200, 680], [480, 800, 460], [360, 600, 340]];
  const classOf = (w, h) => (CLASSES.find((c) => w >= c[1] || h >= c[2]) || [240])[0];

  // Пробел — клавиша плеера, только если по нему уже кликали (так и у самого Playerjs); иначе он прокручивает страницу.
  let used = false;
  window.addEventListener("pointerdown", (e) => { if (e.target instanceof Element && e.target.closest("#cdnplayer")) used = true; }, true);
  const playerHasKeys = () => used || !!document.fullscreenElement || document.documentElement.dataset.rzTab != null;

  RZ.define({
    id: "view",
    setup(ctx) {
      const st = ctx.settings;
      const osd = (t, ms) => D.osd(ctx.video(), t, ms);
      const rows = [];
      ctx.shared.rows = ctx.shared.rows || new Map();
      ctx.shared.rows.set("view", rows);
      ctx.cleanup(() => ctx.shared.rows.delete("view"));

      let lastInput = 0;
      for (const ev of ["pointerdown", "pointerup", "keydown", "wheel"]) ctx.listen(window, ev, () => (lastInput = Date.now()), true);
      ctx.listen(window, "pointermove", (e) => e.buttons && (lastInput = Date.now()), true); // тянут ползунок громкости

      // ================= настоящее качество =================
      // Выбранное качество — из строки «Качество» меню Playerjs: «1080p», «1080p Ultra», «2K», «4K». null — неизвестно.
      function qualityCell() {
        const m = D.settingsMenu(D.frame(ctx.video()) || document);
        const r = m && [...m.list.children].find((x) => x.dataset.rzRow == null && x.dataset.rzSub == null && x.children[3] &&
          /^\s*(Качество|Quality|Якість)\s*$/i.test(x.children[2].textContent) && x.children[3].querySelector("polyline"));
        return r ? r.children[3] : null;
      }
      function chosen() {
        const c = qualityCell();
        if (!c) return null;
        const t = [...c.childNodes].filter((n) => !(n.dataset && n.dataset.rzReal != null)).map((n) => n.textContent).join("").trim();
        const p = /(\d{3,4})\s*p/i.exec(t);
        return p ? { n: +p[1], t } : /4K/i.test(t) ? { n: 2160, t: "4K" } : /2K/i.test(t) ? { n: 1440, t: "2K" } : null;
      }
      function real() {
        const v = ctx.video();
        return v && v.videoWidth ? { w: v.videoWidth, h: v.videoHeight, n: classOf(v.videoWidth, v.videoHeight) } : null;
      }
      ctx.shared.quality = () => ({ chosen: chosen(), real: real() });
      ctx.cleanup(() => delete ctx.shared.quality);
      if (st.quality) {
        // Приписка в родной строке «Качество». Отдельной строкой меню не помещалось бы в плеер обычного размера.
        const unmark = () => document.querySelectorAll("[data-rz-real]").forEach((x) => x.remove());
        const mark = () => {
          const cell = qualityCell(), c = chosen(), r = real(), low = c && r && r.n < c.n;
          let s = cell && cell.querySelector("[data-rz-real]");
          if (!low) return void (s && s.remove());
          if (!s) {
            s = document.createElement("span");
            s.dataset.rzReal = "";
            s.style.color = "#fde047";
            cell.insertBefore(s, cell.querySelector("svg"));
          }
          const t = T("на деле {q}", { q: r.n + "p" }) + "\u00a0 ";
          if (s.textContent !== t) s.textContent = t;
        };
        ctx.interval(mark, 500);
        ctx.cleanup(unmark);
        // О каждом выбранном качестве говорим один раз за сеанс вкладки: на rezka подписи завышены почти всегда.
        const TOLD = "rz_quality_told";
        const told = () => { try { return (sessionStorage.getItem(TOLD) || "").split("|"); } catch { return []; } };
        const tell = () => {
          const c = chosen(), r = real(), v = ctx.video();
          if (!c || !r || r.n >= c.n || v.paused || told().includes(c.t)) return;
          try { sessionStorage.setItem(TOLD, [...told(), c.t].join("|")); } catch {}
          osd(T("Выбрано {a}, на самом деле {b} ({w}×{h})", { a: c.t, b: r.n + "p", w: r.w, h: r.h }), 4000);
          ctx.log("quality", { chosen: c.t, w: r.w, h: r.h });
        };
        ctx.onVideo((v) => {
          let h = null;
          const later = () => { clearTimeout(h); h = setTimeout(tell, 3000); }; // после подсказок о скорости и громкости
          v.addEventListener("playing", later);
          v.addEventListener("resize", later);
          if (!v.paused) later();
          return () => {
            clearTimeout(h);
            v.removeEventListener("playing", later);
            v.removeEventListener("resize", later);
          };
        });
      }

      // ================= громкость сериала =================
      if (st.volume && seriesId()) {
        const id = seriesId(), KEY = S.KEYS.volume;
        let applying = 0, saveT = null;
        const load = async () => (await chrome.storage.local.get([KEY]))[KEY] || {};
        async function save(x) {
          const all = await load();
          all[id] = { v: Math.round(x * 100) / 100, t: Date.now() };
          const ids = Object.keys(all);
          if (ids.length > MAX_VOLUMES) ids.sort((a, b) => all[b].t - all[a].t).slice(MAX_VOLUMES).forEach((k) => delete all[k]);
          await chrome.storage.local.set({ [KEY]: all });
        }
        async function restore(v) {
          const s = (await load())[id];
          if (!s || !(s.v > 0 && s.v <= 1)) return v.volume > 0 && !v.muted ? save(v.volume) : null;
          if (Math.abs(v.volume - s.v) < 0.015) return;
          applying = Date.now();
          await ctx.playerApi("volume", s.v); // через плеер, чтобы сдвинулся и его ползунок
          if (Math.abs(v.volume - s.v) > 0.015) v.volume = s.v;
          osd(T("Громкость для сериала: {n}%", { n: Math.round(s.v * 100) }));
        }
        ctx.onVideo((v) => {
          let done = false; // один раз на <video>: дальше громкостью управляет человек
          const onPlay = () => {
            if (done) return;
            done = true;
            restore(v);
          };
          const onVol = () => {
            if (!done || v.muted || !(v.volume > 0) || Date.now() - lastInput > 1500 || Date.now() - applying < 1000) return;
            clearTimeout(saveT);
            saveT = setTimeout(save, 400, v.volume);
          };
          v.addEventListener("playing", onPlay);
          v.addEventListener("volumechange", onVol);
          if (!v.paused && v.readyState > 2) onPlay();
          return () => {
            v.removeEventListener("playing", onPlay);
            v.removeEventListener("volumechange", onVol);
          };
        });
      }

      // ================= пробел: удержание =================
      const typing = (t) => t && t.nodeType === 1 && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName));
      if (st.hold) {
        let down = null; // { v, timer, rate } — пробел сейчас нажат; rate — скорость до ускорения
        const fast = () => {
          const v = down.v;
          down.timer = 0;
          down.rate = v.playbackRate;
          if (ctx.shared.keepRate) ctx.shared.keepRate();
          v.playbackRate = st.holdSpeed;
          osd(T("Ускорение {n}×", { n: st.holdSpeed }), 60000);
        };
        const up = (tap) => {
          if (!down) return;
          const d = down;
          down = null;
          if (d.timer) {
            clearTimeout(d.timer);
            if (tap) ctx.playerApi("toggle");
            return;
          }
          if (ctx.shared.keepRate) ctx.shared.keepRate();
          d.v.playbackRate = d.rate;
          osd(T("Скорость {n}×", { n: d.rate }), 700);
        };
        const eat = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
        ctx.listen(window, "keydown", (e) => {
          if (e.code !== "Space") return;
          if (down) return eat(e); // автоповтор
          const v = ctx.video();
          if (!v || v.paused || !playerHasKeys() || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || typing(e.target)) return;
          eat(e);
          down = { v, timer: setTimeout(fast, HOLD_MS), rate: 1 };
        }, true);
        ctx.listen(window, "keyup", (e) => {
          if (e.code !== "Space" || !down) return;
          eat(e);
          up(true);
        }, true);
        ctx.listen(window, "blur", () => up(false)); // отпускания мы уже не увидим
        ctx.cleanup(() => up(false));
      }

      // ================= на всю вкладку =================
      if (st.fulltab) {
        const root = document.documentElement;
        const isOn = () => root.dataset.rzTab != null;
        const css = document.createElement("style");
        css.textContent = TAB_CSS;
        (document.head || root).appendChild(css);
        let place = null; // где была страница: без плеера она короче, и внизу позиция сбилась бы
        function set(on) {
          if (on === isOn() || (on && !document.querySelector("#cdnplayer video"))) return;
          if (on) {
            place = [window.scrollX, window.scrollY];
            root.dataset.rzTab = "";
          } else {
            delete root.dataset.rzTab;
            if (place) window.scrollTo({ left: place[0], top: place[1], behavior: "instant" });
          }
          window.dispatchEvent(new Event("resize")); // Playerjs пересчитывает размеры по нему
          if (on) osd(T("Плеер на всю вкладку. Esc — выйти"), 2500);
          ctx.log("fulltab", { on });
        }
        rows.push({ id: "tab", label: T("На всю вкладку"), kind: "none", value: () => (isOn() ? T("Вкл") : "T"), open: () => set(!isOn()) });
        ctx.listen(window, "keydown", (e) => {
          if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.repeat) return;
          const t = e.target;
          if (t && t.nodeType === 1 && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
          if (e.code === "KeyT" && ctx.video() && !document.fullscreenElement) set(!isOn());
          else if (e.code === "Escape" && isOn() && !document.fullscreenElement) set(false);
          else return;
          e.preventDefault();
          e.stopImmediatePropagation();
        }, true);
        ctx.cleanup(() => {
          set(false);
          css.remove();
        });
      }
    },
  });
})();
