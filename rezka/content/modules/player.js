// Модуль «Плеер»: всё, что встраивается в сам плеер rezka (Playerjs).
//   • Меню шестерёнки: «Таймер сна», «Ровная громкость», «Мои отметки» — строки-копии родных строк Playerjs,
//     со своими подменю. Playerjs не пересчитывает высоту меню под чужие строки, поэтому коробку меню
//     мы сдвигаем сами (низ меню остаётся там, где его поставил Playerjs).
//   • Таймер сна: через N минут или в конце N-й серии — плавно приглушить и поставить на паузу, отменив
//     автопереход сайта на следующую серию.
//   • Ровная громкость: WebAudio-компрессор (тихие диалоги громче, взрывы тише). Видео кусками идёт через
//     MediaSource (blob:), его звук доступен WebAudio сразу. Цельный mp4 лежит на чужом сервере и должен быть открыт
//     с crossOrigin: новые mp4 так открывает page/player.js, а уже играющий переоткрываем здесь (reopen).
//     Граф создаётся только после действия пользователя на странице — иначе AudioContext стоит на паузе и видео молчит.
//   • Картинка: яркость и контраст — CSS-фильтр на <video>, общий для всех сериалов на этом компьютере.
//   • Горячие клавиши (по физическим клавишам, работают и в русской раскладке).
//   • Скорость для каждого сериала (громкость и качество Playerjs запоминает сам, глобально).
// Состояние таймера и аудиографы живут на уровне файла: модуль перезапускается при смене настроек, а они — нет.
(function () {
  "use strict";
  const S = globalThis.RZ_SHARED;
  const D = globalThis.RZ_DOM;
  const T = globalThis.RZ_I18N.t;
  const BLUE = "rgb(0, 173, 239)";
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

  // ---------- переживает перезапуск модуля ----------
  const sleep = { mode: "off", until: 0, eps: 0, epKey: "", prog: 0, firedEp: "" }; // firedEp — серия, на которой таймер уже сработал
  const graphs = new WeakMap(); // <video> -> { ac, src, comp, make, fade, on }

  const seriesId = () => {
    const m = location.pathname.match(/\/(\d+)-[^/]*\.html/);
    return m ? m[1] : null;
  };
  const curEpKey = () => {
    const a = document.querySelector(".b-simple_episode__item.active");
    return a ? a.dataset.season_id + "-" + a.dataset.episode_id : location.pathname;
  };

  // ---------- ровная громкость ----------
  function graphFor(v, create) {
    let g = graphs.get(v);
    if (g || !create) return g || null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ac = new AC();
    let src;
    try {
      src = ac.createMediaElementSource(v);
    } catch (e) {
      ac.close();
      return null;
    }
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -32;
    comp.knee.value = 18;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.3;
    const make = ac.createGain();
    const fade = ac.createGain();
    src.connect(make);
    make.connect(fade);
    fade.connect(ac.destination);
    g = { ac, src, comp, make, fade, on: false };
    graphs.set(v, g);
    return g;
  }
  function route(g, on) {
    if (g.on === on) return;
    try {
      g.src.disconnect();
      g.comp.disconnect();
    } catch {}
    if (on) {
      g.src.connect(g.comp);
      g.comp.connect(g.make);
      g.make.gain.value = 2.4; // +7.6 дБ: громкое после компрессора не выше −16 дБFS, без клиппинга
    } else {
      g.src.connect(g.make);
      g.make.gain.value = 1;
    }
    g.on = on;
  }
  // Можно ли запускать звук через WebAudio: у страницы было действие пользователя (политика автозапуска Chrome).
  const activated = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
  // Свой источник, MediaSource или открыт с crossOrigin; иначе WebAudio получит тишину.
  const audioOk = (v) => {
    const s = v.currentSrc || v.src || "";
    return s.startsWith("blob:") || s.startsWith(location.origin + "/") || v.crossOrigin != null;
  };

  // ---------- переоткрыть играющий mp4 с crossOrigin ----------
  let onReady = () => {}; // applyAudio текущего запуска модуля: он перезапускается, пока видео открывается
  let wanted = () => false; // «Ровная громкость» всё ещё включена
  const opening = new WeakSet();
  const refused = new Set(); // серверы, не разрешившие доступ к звуку
  const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

  // Разрешает ли сервер: два байта того же файла. Видео при этом продолжает играть.
  async function allows(url) {
    const ac = new AbortController(), h = setTimeout(() => ac.abort(), 10000);
    try {
      const r = await fetch(url, { headers: { Range: "bytes=0-1" }, credentials: "omit", cache: "no-store", signal: ac.signal });
      return r.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(h);
      ac.abort(); // остальное не нужно, даже если сервер отдаёт файл целиком
    }
  }

  // Открыть источник <video> заново в том же месте. cors — с доступом к звуку или как было.
  async function load(v, cors) {
    const t = v.currentTime, paused = v.paused, def = v.defaultPlaybackRate;
    const still = globalThis.RZ_DOM.freeze(v);
    let failed = false;
    const onErr = (e) => {
      if (e.target !== v) return;
      failed = true;
      if (cors) e.stopImmediatePropagation(); // Playerjs не должен принять это за сбой видео
    };
    window.addEventListener("error", onErr, true);
    v.defaultPlaybackRate = v.playbackRate; // load() сбрасывает скорость на неё
    v.crossOrigin = cors ? "anonymous" : null;
    if (paused) v.preload = "auto"; // иначе на паузе не покажет кадр
    v.load();
    v.currentTime = t;
    if (!paused) v.play().catch(() => {});
    for (let i = 0; i < 300 && !failed && v.isConnected && (v.readyState < 2 || v.seeking); i++) await sleepMs(50);
    window.removeEventListener("error", onErr, true);
    v.defaultPlaybackRate = def;
    if (still) still.remove();
    return !failed;
  }

  // → true: звук доступен; false: сервер не разрешил; null: уже не нужно (другое видео, выключили).
  async function reopen(v) {
    const url = v.currentSrc, host = new URL(url, location.href).origin;
    if (refused.has(host)) return false;
    if (opening.has(v)) return null;
    opening.add(v);
    try {
      const ok = await allows(url);
      if (!v.isConnected || v.currentSrc !== url || !wanted()) return null;
      if (v.crossOrigin != null) return true;
      if (ok && (await load(v, true))) return true;
      if (!v.isConnected || v.currentSrc !== url) return null;
      refused.add(host);
      if (ok) await load(v, false);
      return false;
    } finally {
      opening.delete(v);
    }
  }

  RZ.define({
    id: "player",
    setup(ctx) {
      const st = ctx.settings;
      const osd = (t, ms) => D.osd(ctx.video(), t, ms);

      // ================= ровная громкость =================
      function applyAudio(loud) {
        const v = ctx.video();
        if (!v) return;
        const g = graphFor(v, false);
        if (!st.normalize) {
          if (g) route(g, false);
          return;
        }
        if (!activated()) return; // включим после первого клика/клавиши
        if (!v.readyState) return; // источник ещё не открыт — вернёмся по loadedmetadata
        if (!audioOk(v)) {
          reopen(v).then((ok) => {
            if (ok != null) ctx.log("audio-mp4", { ok });
            if (ok) onReady();
            else if (ok === false && loud) osd(T("Ровная громкость недоступна для этого видео"), 2500);
          });
          return;
        }
        const gg = graphFor(v, true);
        if (!gg) return;
        if (gg.ac.state !== "running") gg.ac.resume().catch(() => {});
        route(gg, true);
      }
      onReady = () => applyAudio();
      wanted = () => !!st.normalize;
      const sendCors = () => window.postMessage({ __rz: "cmd", t: "audio-cors", d: { on: !!st.normalize } }, location.origin);
      sendCors();
      ctx.on("page:ready", sendCors); // страничный скрипт внедрился позже модуля
      ctx.cleanup(() => {
        onReady = () => {};
        wanted = () => false;
        window.postMessage({ __rz: "cmd", t: "audio-cors", d: { on: false } }, location.origin);
      });
      ctx.onVideo((v) => {
        applyAudio();
        const h = () => applyAudio();
        v.addEventListener("loadedmetadata", h);
        return () => v.removeEventListener("loadedmetadata", h);
      });
      // состояние для отладки и проверок: { on, state } или null, если граф ещё не создан
      ctx.shared.audio = () => {
        const g = ctx.video() && graphFor(ctx.video(), false);
        return g ? { on: g.on, state: g.ac.state } : null;
      };
      for (const ev of ["pointerdown", "keydown"]) ctx.listen(window, ev, () => st.normalize && applyAudio(), true);
      ctx.cleanup(() => {
        const v = ctx.video(), g = v && graphFor(v, false);
        if (g && !st.normalize) route(g, false);
      });

      async function setSetting(k, val) {
        const cur = (await chrome.storage.local.get([S.SETTINGS_KEY]))[S.SETTINGS_KEY] || {};
        cur.modules = cur.modules || {};
        cur.modules.player = Object.assign({}, cur.modules.player, { [k]: val });
        await chrome.storage.local.set({ [S.SETTINGS_KEY]: cur }); // ядро перезапустит модуль с новым значением
      }
      function setNormalize(on) {
        st.normalize = on;
        sendCors();
        applyAudio(true); // клик по меню — действие пользователя, звук можно включить сразу
        setSetting("normalize", on);
        osd(on ? T("Ровная громкость: вкл") : T("Ровная громкость: выкл"));
      }

      // ================= таймер сна =================
      function sleepLabel() {
        if (sleep.mode === "time") return T("{n} мин", { n: Math.max(1, Math.ceil((sleep.until - Date.now()) / 60000)) });
        if (sleep.mode === "eps") return sleep.eps <= 1 ? T("конец серии") : T("{n} серии", { n: sleep.eps });
        return T("Выкл");
      }
      function setSleep(mode, n) {
        sleep.mode = mode;
        sleep.until = mode === "time" ? Date.now() + n * 60000 : 0;
        sleep.eps = mode === "eps" ? n : 0;
        sleep.epKey = curEpKey();
        sleep.prog = 0;
        sleep.firedEp = "";
        osd(mode === "off" ? T("Таймер сна выключен") : T("Таймер сна: {v}", { v: sleepLabel() }));
        ctx.log("sleep", { mode, n });
      }
      // stopAtEnd — «не включать следующую серию»: таймер на конец серии или идёт затухание перед паузой
      // (и после срабатывания — до конца этой серии: без отсчёта «Следующая серия через N» на остановленных титрах)
      ctx.shared.sleep = { stopAtEnd: () => firing || (sleep.mode === "eps" && sleep.eps <= 1) || sleep.firedEp === curEpKey(), label: sleepLabel };
      ctx.cleanup(() => delete ctx.shared.sleep);

      let firing = false;
      async function fireSleep(why) {
        if (firing) return;
        firing = true;
        const v = ctx.video();
        sleep.mode = "off";
        sleep.firedEp = curEpKey();
        ctx.log("sleep-fire", { why });
        ctx.playerApi("cancel-next");
        if (ctx.shared.skip) ctx.shared.skip.stopStart(); // серия как раз переключается — не запускать её
        osd(T("Таймер сна: спокойной ночи"), 4000);
        const g = v && graphFor(v, false);
        if (g && g.ac.state === "running" && v && !v.paused) {
          const now = g.ac.currentTime;
          g.fade.gain.setValueAtTime(1, now);
          g.fade.gain.linearRampToValueAtTime(0.0001, now + 6);
          await new Promise((r) => setTimeout(r, 6200));
        }
        if (v) {
          const r = await ctx.playerApi("pause");
          if (r === null || !v.paused) v.pause();
        }
        if (g) g.fade.gain.cancelScheduledValues(0), (g.fade.gain.value = 1);
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        firing = false;
      }

      ctx.interval(() => {
        if (sleep.mode === "off") return;
        const v = ctx.video();
        if (sleep.mode === "time") {
          if (Date.now() >= sleep.until) fireSleep("time");
          return;
        }
        // по сериям: при смене серии после досмотра (>85%) — на одну серию меньше
        const k = curEpKey();
        if (k !== sleep.epKey) {
          if (sleep.prog > 0.85) sleep.eps = Math.max(1, sleep.eps - 1);
          sleep.epKey = k;
          sleep.prog = 0;
        }
        if (!v || !isFinite(v.duration) || v.duration < 60) return;
        sleep.prog = Math.max(sleep.prog, v.currentTime / v.duration);
        if (sleep.eps > 1 || v.paused) return;
        const sk = ctx.shared.skip, a = sk && sk.active();
        const credits = a && !a.guess && (a.t === "outro" || a.t === "preview") && a.end >= v.duration * 1000 - 15000;
        if (credits || v.duration - v.currentTime <= 2.5) fireSleep("episode-end");
      }, 500);
      ctx.onVideo((v) => {
        const h = () => sleep.mode === "eps" && sleep.eps <= 1 && ctx.playerApi("cancel-next");
        v.addEventListener("ended", h);
        return () => v.removeEventListener("ended", h);
      });

      // ================= скорость =================
      let lastInput = 0, applyingSpeed = 0;
      for (const ev of ["pointerdown", "keydown", "wheel"]) ctx.listen(window, ev, () => (lastInput = Date.now()), true);

      ctx.shared.keepRate = () => (applyingSpeed = Date.now()); // модуль view меняет скорость на время — не запоминать
      ctx.cleanup(() => delete ctx.shared.keepRate);

      async function setSpeed(x) {
        x = Math.round(x * 100) / 100;
        applyingSpeed = Date.now();
        // Только строкой с дробной частью: целое число (1, 2 или "1") Playerjs понимает как НОМЕР пункта
        // в списке скоростей (api('speed', 1) → 0.5×), а "1.00" — как значение. Проверено на rezka.
        const r = await ctx.playerApi("speed", x.toFixed(2));
        const v = ctx.video();
        if (v && Math.abs(v.playbackRate - x) > 0.01) v.playbackRate = x;
        return r;
      }
      async function saveSpeed(rate) {
        const id = seriesId();
        if (!id || !st.rememberSpeed) return;
        const all = (await chrome.storage.local.get([S.KEYS.series]))[S.KEYS.series] || {};
        if (Math.abs(rate - 1) < 0.01) delete all[id];
        else all[id] = { speed: rate, t: Date.now() };
        await chrome.storage.local.set({ [S.KEYS.series]: all });
      }
      async function restoreSpeed(v) {
        const id = seriesId();
        if (!id || !st.rememberSpeed) return;
        const s = ((await chrome.storage.local.get([S.KEYS.series]))[S.KEYS.series] || {})[id];
        if (s && s.speed && Math.abs(v.playbackRate - s.speed) > 0.01) {
          await setSpeed(s.speed);
          osd(T("Скорость для сериала: {n}×", { n: s.speed }));
        }
      }
      ctx.onVideo((v) => {
        let restoredFor = "";
        const onPlay = () => {
          const k = (v.currentSrc || v.src) + "|" + curEpKey();
          if (k === restoredFor) return;
          restoredFor = k;
          restoreSpeed(v);
        };
        const onRate = () => {
          // сохраняем только смену скорости человеком (клик/клавиша за последние 3 с), а не сброс плеером при смене серии
          if (Date.now() - lastInput > 3000 || Date.now() - applyingSpeed < 1500) return;
          saveSpeed(v.playbackRate);
        };
        v.addEventListener("playing", onPlay);
        v.addEventListener("ratechange", onRate);
        if (!v.paused) onPlay();
        return () => {
          v.removeEventListener("playing", onPlay);
          v.removeEventListener("ratechange", onRate);
        };
      });

      // ================= свои отметки =================
      async function marksEntry() {
        const sk = ctx.shared.skip, p = sk && sk.page();
        if (!p || !p.imdb) return null;
        const key = S.marksKey(p.imdb, p.season, p.dub);
        const ep = p.episode == null ? "m" : String(p.episode);
        const all = (await chrome.storage.local.get([S.KEYS.marks]))[S.KEYS.marks] || {};
        return { all, key, ep, entry: all[key] || { t: 0, eps: {} } };
      }
      let marksCache = null, shareState = null; // для подписей в меню (синхронно)
      function shareQ() {
        const sk = ctx.shared.skip, p = sk && sk.page(), v = ctx.video();
        if (!p || !p.imdb) return null;
        return { imdb: p.imdb, season: p.season, episode: p.episode, dub: p.dub, duration: v && isFinite(v.duration) ? v.duration : 0 };
      }
      async function loadMarks() {
        const m = await marksEntry();
        marksCache = m ? m.entry.eps[m.ep] || {} : null;
        const q = marksCache && Object.keys(marksCache).length ? shareQ() : null;
        shareState = q ? await ctx.bg("share-state", { q }) : null;
        return marksCache;
      }
      // Отправить отметки этой серии в IntroDB / SkipDB (ключи подключаются в окне расширения).
      async function shareMarks() {
        if (!shareState || !shareState.bases.length) return osd(T("Подключите базу: значок расширения → «Помочь другим»"), 4000);
        if (!shareState.fresh) return osd(T("Эти отметки уже отправлены — спасибо!"), 2500);
        osd(T("Отправляю…"), 12000);
        const r = await ctx.bg("share-send", { q: shareQ() });
        osd(globalThis.RZ_SHARED.shareSummary(r, T), 5000);
        ctx.log("share", { items: r && r.items });
      }
      async function setMark(type, edge) {
        const v = ctx.video();
        const m = await marksEntry();
        if (!v || !m) return osd(T("Нет данных о серии (IMDb) — отметку не к чему привязать"));
        const t = Math.round(v.currentTime * 1000), dur = Math.round(v.duration * 1000);
        const e = (m.entry.eps[m.ep] = m.entry.eps[m.ep] || {});
        if (type === "recap") e.recap = { start: 0, end: t };
        else if (type === "outro") e.outro = { start: t, end: dur };
        else if (type === "intro") {
          const cur = e.intro || {};
          if (edge === "start") {
            e.intro = { start: t, end: cur.end > t ? cur.end : undefined };
          } else {
            let start = cur.start, src = cur.startSrc;
            if (start == null) {
              // начало не отмечено — берём начало заставки из баз, если оно раньше
              const sk = ctx.shared.skip, db = sk && sk.segs() && sk.segs().intro;
              if (db && !db.own && db.start + sk.offset(db) < t) {
                start = db.start + sk.offset(db);
                src = db.src; // начало не своё — в другую базу его не отправляем (rezka/bg/modules/share.js)
              }
            }
            if (start == null || t - start < 3000) return osd(T("Сначала отметьте начало заставки"));
            e.intro = { start, end: t };
            if (src) e.intro.startSrc = src;
          }
        } else if (type === "clear") {
          delete m.entry.eps[m.ep];
        }
        m.entry.t = Date.now();
        if (Object.keys(m.entry.eps).length) m.all[m.key] = m.entry;
        else delete m.all[m.key];
        await chrome.storage.local.set({ [S.KEYS.marks]: m.all });
        await loadMarks();
        const names = { recap: "Конец пересказа", outro: "Начало титров", clear: "Мои отметки серии стёрты" };
        const txt = T(type === "intro" ? (edge === "start" ? "Начало заставки" : "Конец заставки") : names[type]);
        osd(type === "clear" ? txt : T("{what}: {t} — сохранено", { what: txt, t: D.fmtTime(t / 1000) }));
        ctx.log("mark", { type, edge, t });
      }

      // ================= картинка: яркость и контраст =================
      const PIC = { b: 100, c: 100 }, DARK = { b: 130, c: 105 };
      let pic = Object.assign({}, PIC);
      const picIs = (p) => pic.b === p.b && pic.c === p.c;
      function applyPic(v) {
        if (!v) return;
        const f = st.menu && !picIs(PIC) ? `brightness(${pic.b / 100}) contrast(${pic.c / 100})` : "";
        if (v.style.filter !== f) v.style.filter = f;
      }
      function readPic(o) {
        const n = (x, d) => (x >= 50 && x <= 200 ? Math.round(x) : d);
        pic = { b: n(o && o.b, 100), c: n(o && o.c, 100) };
        applyPic(ctx.video());
      }
      const setPic = (o) => {
        readPic(Object.assign({}, pic, o));
        return chrome.storage.local.set({ [S.KEYS.picture]: pic });
      };
      chrome.storage.local.get([S.KEYS.picture]).then((o) => readPic(o[S.KEYS.picture]), () => {});
      const onPic = (ch, area) => {
        if (area !== "local" || !ch[S.KEYS.picture]) return;
        readPic(ch[S.KEYS.picture].newValue); // поменяли в другой вкладке
      };
      chrome.storage.onChanged.addListener(onPic);
      ctx.onVideo((v) => {
        applyPic(v);
        return () => (v.style.filter = "");
      });
      ctx.cleanup(() => { try { chrome.storage.onChanged.removeListener(onPic); } catch {} });

      // ================= горячие клавиши =================
      function onKey(e) {
        if (!st.hotkeys || e.ctrlKey || e.altKey || e.metaKey || e.repeat && /Key[SN]/.test(e.code)) return;
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        const v = ctx.video();
        if (!v || !isFinite(v.duration)) return;
        const sk = ctx.shared.skip;
        let done = true;
        if (e.code === "KeyS" && !e.shiftKey) {
          const r = sk && sk.skipNow();
          osd(r ? T("Пропущено") : T("Сейчас нечего пропускать"));
        } else if (e.code === "KeyN" && !e.shiftKey) {
          osd(sk && sk.next() ? T("Следующая серия") : T("Это последняя серия"));
        } else if ((e.code === "ArrowRight" || e.code === "ArrowLeft") && e.shiftKey) {
          const d = (e.code === "ArrowRight" ? 1 : -1) * (st.jumpSec || 85);
          v.currentTime = Math.max(0, Math.min(v.duration - 1, v.currentTime + d));
          osd((d > 0 ? "+" : "−") + T("{n} с", { n: Math.abs(d) }));
        } else if (e.code === "BracketRight" || e.code === "BracketLeft") {
          const cur = v.playbackRate;
          let i = SPEEDS.findIndex((x) => Math.abs(x - cur) < 0.01);
          if (i < 0) i = SPEEDS.indexOf(1);
          i = Math.max(0, Math.min(SPEEDS.length - 1, i + (e.code === "BracketRight" ? 1 : -1)));
          lastInput = Date.now();
          setSpeed(SPEEDS[i]).then(() => saveSpeed(SPEEDS[i]));
          osd(T("Скорость {n}×", { n: SPEEDS[i] }));
        } else done = false;
        if (done) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }
      ctx.listen(window, "keydown", onKey, true);

      // ================= меню шестерёнки =================
      if (!st.menu) return;
      const grown = new Map(); // элемент меню → max-height, которую ставил Playerjs
      let menu = null, rows = [], sub = null, anchor = null, ourTop = "", template = null, mo = null;

      const isOurs = (el) => el.dataset && (el.dataset.rzRow != null || el.dataset.rzSub != null);
      const hasArrow = (r) => !!(r.children[3] && r.children[3].querySelector("polyline"));
      const nativeMain = () => (menu ? [...menu.list.children].filter((r) => !isOurs(r) && hasArrow(r)) : []);

      function svgDot() {
        const ns = "http://www.w3.org/2000/svg";
        const s = document.createElementNS(ns, "svg");
        s.setAttribute("width", "6");
        s.setAttribute("height", "11");
        s.style.marginTop = "3px";
        const e = document.createElementNS(ns, "ellipse");
        Object.entries({ rx: 3, ry: 3, cx: 3, cy: 5.5, fill: "#00adef" }).forEach(([k, x]) => e.setAttribute(k, x));
        s.appendChild(e);
        return s;
      }
      // Копия родной строки: [фон, пусто, подпись, значение]
      function makeRow(label, value, kind, onClick, mark) {
        const r = template.cloneNode(true);
        r.removeAttribute("id");
        r.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
        r.dataset[mark] = "";
        Object.assign(r.style, { display: "block", position: "relative", top: "0px", right: "0px", visibility: "visible", cursor: "pointer", borderBottom: "" });
        setRow(r, label, value, kind);
        const bg = r.children[0] && r.children[0].children[0];
        r.addEventListener("mouseenter", () => bg && (bg.style.opacity = "0.8"));
        r.addEventListener("mouseleave", () => bg && (bg.style.opacity = "0.7"));
        D.shield(r);
        r.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          onClick();
        });
        return r;
      }
      function setRow(r, label, value, kind, selected) {
        const lab = r.children[2], val = r.children[3];
        if (!lab || !val) return;
        if (lab.textContent !== label) lab.textContent = label;
        lab.style.color = selected ? BLUE : "rgb(255, 255, 255)";
        const sig = kind + "|" + value;
        if (val.dataset.rzSig === sig) return;
        val.dataset.rzSig = sig;
        const parts = [];
        if (value) parts.push(document.createTextNode(value + (kind === "arrow" ? " " : "")));
        if (kind === "arrow") {
          const a = template.children[3] && template.children[3].querySelector("svg");
          if (a) parts.push(a.cloneNode(true));
        } else if (kind === "dot") parts.push(svgDot());
        val.replaceChildren(...parts);
      }

      // Строка «Яркость  − 110% +»: меняется на месте, меню не закрывается.
      function stepRow(o) {
        const r = makeRow(o.label, "", "none", () => {}, "rzSub");
        r.style.cursor = "default";
        const val = r.children[3], num = document.createElement("span");
        const b = (text, d, name) => {
          const x = document.createElement("span");
          x.textContent = text;
          x.dataset.rzStep = d;
          x.setAttribute("role", "button");
          x.setAttribute("aria-label", o.label + " " + name);
          Object.assign(x.style, {
            display: "inline-block", width: "22px", height: "22px", margin: "-3px 0", lineHeight: "21px", textAlign: "center", fontSize: "15px",
            color: "#fff", background: "rgba(255, 255, 255, .12)", borderRadius: "3px", cursor: "pointer", userSelect: "none",
          });
          x.addEventListener("mouseenter", () => (x.style.background = D.ACCENT));
          x.addEventListener("mouseleave", () => (x.style.background = "rgba(255, 255, 255, .12)"));
          x.addEventListener("click", () => {
            o.by(d);
            num.textContent = o.step();
            refreshSel();
          });
          return x;
        };
        num.textContent = o.step();
        Object.assign(num.style, { display: "inline-block", width: "44px", textAlign: "center" });
        val.dataset.rzSig = "step";
        val.style.pointerEvents = "auto";
        val.replaceChildren(b("−", -1, "−"), num, b("+", 1, "+"));
        return r;
      }
      // после шага обновить точку у выбранной заготовки, не перестраивая подменю
      function refreshSel() {
        if (!sub) return;
        sub.build().forEach((o, i) => {
          const r = sub.rows[i + 1];
          if (r && !o.step) setRow(r, o.label, o.sel ? "" : o.value || "", o.sel ? "dot" : "none", !!o.sel);
        });
      }

      // Строки главного меню: { id, label, value(), open(), visible?, kind? ("arrow" | "none") }.
      // Другие модули добавляют свои через ctx.shared.rows: Map «модуль → список строк».
      const mainRows = () => [...MAIN, ...[...(ctx.shared.rows ? ctx.shared.rows.values() : [])].flat()].filter((d) => !d.visible || d.visible());
      const MAIN = [
        { id: "sleep", label: T("Таймер сна"), value: () => sleepLabel(), open: () => openSub(T("Таймер сна"), sleepOptions) },
        { id: "norm", label: T("Ровная громкость"), value: () => (st.normalize ? T("Вкл") : T("Выкл")), open: () => openSub(T("Ровная громкость"), normOptions) },
        { id: "pic", label: T("Картинка"), value: () => picLabel(), open: () => openSub(T("Картинка"), picOptions, true) },
        {
          id: "marks", label: T("Мои отметки"),
          value: () => (marksCache && Object.keys(marksCache).length ? T("есть") : ""),
          open: () => loadMarks().then(() => openSub(T("Мои отметки"), marksOptions, true)),
          visible: () => !!(ctx.shared.skip && ctx.shared.skip.page() && ctx.shared.skip.page().imdb),
        },
      ];
      function sleepOptions() {
        const cur = sleep.mode === "time" ? "t" + Math.round((sleep.until - Date.now()) / 60000) : sleep.mode === "eps" ? "e" + sleep.eps : "off";
        const o = [{ label: T("Выкл"), sel: sleep.mode === "off", act: () => setSleep("off") }];
        for (const m of [15, 30, 45, 60, 90]) o.push({ label: m < 60 ? T("{n} минут", { n: m }) : m === 60 ? T("1 час") : T("1,5 часа"), sel: false, act: () => setSleep("time", m) });
        o.push({ label: T("До конца серии"), sel: cur === "e1", act: () => setSleep("eps", 1) });
        o.push({ label: T("Ещё 2 серии"), sel: cur === "e2", act: () => setSleep("eps", 2) });
        o.push({ label: T("Ещё 3 серии"), sel: cur === "e3", act: () => setSleep("eps", 3) });
        if (sleep.mode === "time") o.splice(1, 0, { label: T("Осталось {v}", { v: sleepLabel() }), sel: true, act: () => {} });
        return o;
      }
      function normOptions() {
        return [
          { label: T("Выкл"), sel: !st.normalize, act: () => setNormalize(false) },
          { label: T("Включена"), sel: !!st.normalize, act: () => setNormalize(true) },
        ];
      }
      const picLabel = () => (picIs(PIC) ? T("Обычная") : picIs(DARK) ? T("Тёмные сцены") : T("Своя"));
      function picOptions() {
        return [
          { label: T("Яркость"), step: () => pic.b + "%", by: (d) => setPic({ b: Math.max(50, Math.min(200, pic.b + d * 5)) }) },
          { label: T("Контраст"), step: () => pic.c + "%", by: (d) => setPic({ c: Math.max(50, Math.min(200, pic.c + d * 5)) }) },
          { label: T("Для тёмных сцен"), sel: picIs(DARK), act: () => setPic(DARK) },
          { label: T("Обычная"), sel: picIs(PIC), act: () => setPic(PIC) },
        ];
      }
      function marksOptions() {
        const m = marksCache || {};
        const f = (ms) => (ms == null ? "—" : D.fmtTime(ms / 1000));
        const o = [
          { label: T("Заставка началась — сейчас"), value: f(m.intro && m.intro.start), act: () => setMark("intro", "start") },
          { label: T("Заставка кончилась — сейчас"), value: f(m.intro && m.intro.end), act: () => setMark("intro", "end") },
          { label: T("Пересказ кончился — сейчас"), value: f(m.recap && m.recap.end), act: () => setMark("recap") },
          { label: T("Титры начались — сейчас"), value: f(m.outro && m.outro.start), act: () => setMark("outro") },
        ];
        if (shareState && shareState.on && shareState.marks) {
          const val = !shareState.bases.length ? T("нужен аккаунт") : shareState.fresh ? "" : T("отправлено");
          o.push({ label: T("Отправить в базы — помочь другим"), value: val, act: shareMarks });
        }
        if (Object.keys(m).length) o.push({ label: T("Стереть отметки этой серии"), value: "", act: () => setMark("clear") });
        return o;
      }

      function openSub(title, build, stay) {
        if (!menu) return;
        closeSub(true);
        const hidden = [];
        for (const r of menu.list.children) {
          if (r.style.display !== "none") {
            hidden.push([r, r.style.display]);
            r.style.display = "none";
          }
        }
        sub = { title, build, stay, hidden, rows: [] };
        renderSub();
      }
      function renderSub() {
        if (!sub || !menu) return;
        for (const r of sub.rows) r.remove();
        const head = makeRow("‹  " + sub.title, "", "none", () => closeSub(), "rzSub");
        Object.assign(head.style, { borderBottom: "1px solid rgba(100, 100, 100, 0.7)" });
        const lab = head.children[2];
        if (lab) lab.style.fontSize = "14px";
        const opts = sub.build().map((o) => {
          if (o.step) return stepRow(o);
          const r = makeRow(o.label, "", "none", async () => {
            await o.act();
            if (sub && sub.stay) {
              await loadMarks();
              renderSub();
            } else closeSub();
          }, "rzSub");
          setRow(r, o.label, o.sel ? "" : o.value || "", o.sel ? "dot" : "none", !!o.sel);
          return r;
        });
        sub.rows = [head, ...opts];
        for (const r of sub.rows) menu.list.appendChild(r);
        fixPos();
      }
      function closeSub(silent) {
        if (!sub) return;
        for (const r of sub.rows) r.remove();
        for (const [r, d] of sub.hidden) if (r.isConnected) r.style.display = d;
        sub = null;
        if (!silent) {
          refreshValues();
          fixPos();
        }
      }

      // (дробные высоты: строки Playerjs ~33.6 px, offsetHeight округлял бы)
      const hOf = (el) => el.getBoundingClientRect().height;
      // Playerjs ставит меню низом в одно место (над полосой плеера): top = низ − высота ВСЕХ строк, видимых в этот
      // момент (наши тоже). Поэтому низ запоминаем сразу, как Playerjs поставил top, — до того, как мы что-то
      // покажем или спрячем (captureAnchor вызывается первым в обработчике мутаций). Дальше держим низ на месте.
      function captureAnchor() {
        if (!menu) return;
        const box = menu.box;
        if (box.style.visibility === "hidden" || box.style.display === "none") {
          anchor = null;
          ourTop = "";
          return;
        }
        const top = parseFloat(box.style.top);
        if (isNaN(top)) return;
        if (box.style.top !== ourTop || anchor == null) {
          anchor = top + hOf(box);
          ourTop = box.style.top;
        }
      }
      function fixPos() {
        if (!menu) return;
        const box = menu.box;
        captureAnchor();
        if (anchor == null) return;
        // Playerjs даёт меню две трети высоты плеера, и в обычном размере наши строки уходили под прокрутку.
        // Занимаем всё место над полосой управления; оба элемента — коробка и список — ограничены одинаково.
        const room = Math.floor(anchor) - 2;
        for (const el of [box, menu.root]) {
          const mh = parseFloat(el.style.maxHeight);
          if (!(mh > 0) || mh >= room) continue;
          if (!grown.has(el)) grown.set(el, el.style.maxHeight);
          el.style.maxHeight = room + "px";
        }
        const want = Math.round((anchor - hOf(box)) * 10) / 10;
        ourTop = want + "px";
        if (box.style.top !== ourTop) box.style.top = ourTop;
      }

      function refreshValues() {
        const defs = mainRows();
        for (const r of rows) {
          const def = defs.find((m) => m.id === r.dataset.rzRow);
          if (def) setRow(r, def.label, def.value(), def.kind || "arrow");
        }
      }

      function ensure() {
        const v = ctx.video();
        const m = D.settingsMenu(D.frame(v) || document);
        if (!m) return;
        if (!menu || menu.list !== m.list) {
          teardown();
          menu = m;
          // не requestAnimationFrame: в фоновой вкладке он замирает, а меню должно перестроиться сразу
          let queued = false;
          mo = new MutationObserver(() => {
            captureAnchor(); // сразу, пока строки такие же, как когда Playerjs мерил меню
            if (queued) return;
            queued = true;
            setTimeout(() => ((queued = false), sync()), 0);
          });
          mo.observe(menu.list, { childList: true, attributes: true, subtree: false, attributeFilter: ["style"] });
          mo.observe(menu.box, { attributes: true, attributeFilter: ["style"] });
        }
        sync();
      }
      function sync() {
        if (!menu) return;
        const nm = nativeMain();
        if (!nm.length) return; // меню ещё не построено
        captureAnchor(); // до вставки/показа наших строк
        template = nm[0];
        // наши строки: создать / вернуть на место (после «Скорость», иначе в конец главного меню)
        const want = mainRows();
        const okRows = rows.length === want.length && rows.every((r, i) => r.isConnected && r.parentElement === menu.list && r.dataset.rzRow === want[i].id);
        if (!okRows) {
          for (const r of rows) r.remove();
          rows = want.map((d) => makeRow(d.label, d.value(), d.kind || "arrow", () => d.open(), "rzRow"));
          rows.forEach((r, i) => (r.dataset.rzRow = want[i].id));
          const speed = nm.find((r) => /Скорость|Speed/i.test(r.children[2] ? r.children[2].textContent : ""));
          const after = speed || nm[nm.length - 1];
          let ref = after.nextSibling;
          for (const r of rows) menu.list.insertBefore(r, ref);
        }
        // в родном подменю Playerjs наши строки прячем; в нашем подменю — тоже (их прячет openSub)
        const mainOpen = nm.some((r) => r.style.display !== "none");
        if (sub && mainOpen) closeSub(true); // Playerjs сам вернул главное меню
        for (const r of rows) {
          const d = mainOpen && !sub ? "block" : "none";
          if (r.style.display !== d) r.style.display = d;
        }
        if (menu.box.style.visibility === "hidden" && sub) closeSub(true);
        refreshValues();
        fixPos();
      }
      function teardown() {
        if (mo) mo.disconnect();
        mo = null;
        closeSub(true);
        for (const r of rows) r.remove();
        rows = [];
        for (const [el, mh] of grown) el.style.maxHeight = mh;
        grown.clear();
        if (menu && anchor != null && menu.box.style.top === ourTop) {
          // вернуть позицию, которую ставил Playerjs (без наших строк)
          menu.box.style.top = Math.round((anchor - hOf(menu.box)) * 10) / 10 + "px";
        }
        menu = null;
        anchor = null;
        ourTop = "";
      }
      ctx.cleanup(teardown);
      ctx.interval(ensure, 700);
      ctx.interval(() => menu && menu.box.style.visibility !== "hidden" && !sub && refreshValues(), 15000);
      ctx.on("skip:segments", () => loadMarks().then(() => menu && sync()));
      loadMarks();
      ensure();
    },
  });
})();
