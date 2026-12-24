// Устройство плеера rezka (Playerjs) — общее для модулей skip и player. Проверено на rezka.si в декабре 2026:
//   #oframecdnplayer            — рамка плеера (её же Playerjs разворачивает на весь экран)
//   полоса перемотки            — <pjsdiv> шириной почти во весь плеер внизу, в нём 3 слоя одной высоты
//                                 (наведение / загружено / просмотрено rgb(0,173,239)), прижатые bottom: 0
//   #cdnplayer_settings          — меню шестерёнки; родитель — коробка меню, первый ребёнок — список строк.
//                                 Строка = [фон (opacity .7), пусто, подпись слева, значение справа (+svg-стрелка)].
//                                 Подменю Playerjs рисует в том же списке: прячет строки главного меню
//                                 (display: none) и добавляет свои в конец.
// Классы и id у Playerjs нет, поэтому всё ищется по устройству, а не по названиям.
(function () {
  "use strict";
  if (globalThis.RZ_DOM) return;

  const ACCENT = "#0079a8";
  const BG = "rgba(16, 25, 24, 0.92)";

  // Контейнер плеера для своих элементов: рамка Playerjs, иначе самый внешний предок <video> примерно его размера.
  function frame(v) {
    const f = document.fullscreenElement;
    if (f && f.tagName !== "VIDEO" && (!v || f.contains(v))) return f;
    const pj = v && v.closest("#oframecdnplayer, [id^='oframe']");
    if (pj) return pj;
    if (!v) return null;
    const r = v.getBoundingClientRect();
    if (r.width < 120 || r.height < 80) return null;
    let h = null;
    for (let n = v.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const q = n.getBoundingClientRect();
      if (q.width > 1.15 * r.width + 4 || q.height > 1.15 * r.height + 4) break;
      h = n;
    }
    return h;
  }

  // Слои полосы перемотки: элемент, у которого ≥ 3 детей с position: absolute; bottom: 0 и одинаковой высотой 2–20 px,
  // шириной больше 40% плеера, в нижней четверти плеера.
  const tlCache = new WeakMap();
  function timeline(fr) {
    if (!fr) return null;
    const c = tlCache.get(fr);
    if (c && c.isConnected && fr.contains(c)) return c;
    const fb = fr.getBoundingClientRect();
    if (fb.width < 100) return null;
    for (const el of fr.querySelectorAll("pjsdiv, div")) {
      const kids = el.children;
      if (kids.length < 3 || kids.length > 8) continue;
      const b = el.getBoundingClientRect();
      if (b.width < fb.width * 0.4 || b.top < fb.top + fb.height * 0.7) continue;
      let ok = 0, h = null;
      for (const k of kids) {
        if (k.dataset && k.dataset.rzMarks != null) continue;
        const s = k.style;
        if (s.position !== "absolute" || s.bottom !== "0px") continue;
        const kh = parseFloat(s.height);
        if (!(kh >= 2 && kh <= 20)) continue;
        if (h == null) h = kh;
        if (Math.abs(kh - h) < 0.5) ok++;
      }
      if (ok >= 3) {
        tlCache.set(fr, el);
        return el;
      }
    }
    return null;
  }

  // Меню шестерёнки: { box, list } или null.
  function settingsMenu(fr) {
    const s = (fr || document).querySelector("[id$='_settings']");
    if (!s || !s.firstElementChild || !s.parentElement) return null;
    return { box: s.parentElement, root: s, list: s.firstElementChild };
  }

  // Текущий кадр поверх видео, пока его источник открывается заново: вместо чёрного экрана. Вернёт элемент или null.
  function freeze(v) {
    try {
      const host = v.closest("#oframecdnplayer"), r = v.getBoundingClientRect();
      if (!host || !v.videoWidth || !r.width) return null;
      const h = host.getBoundingClientRect(), cs = getComputedStyle(v), c = document.createElement("canvas");
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext("2d").drawImage(v, 0, 0);
      c.style.cssText = `position:absolute;left:${r.left - h.left}px;top:${r.top - h.top}px;width:${r.width}px;height:${r.height}px;object-fit:${cs.objectFit === "fill" ? "contain" : cs.objectFit};filter:${cs.filter};pointer-events:none;`;
      c.dataset.rzFreeze = "1";
      let box = v;
      while (box.parentElement !== host) box = box.parentElement;
      box.after(c); // над видео, но под кнопками плеера
      return c;
    } catch {
      return null;
    }
  }

  // Короткая подсказка поверх плеера (горячие клавиши, таймер сна).
  let osdEl = null, osdT = null;
  function osd(v, text, ms) {
    const fr = frame(v);
    if (!osdEl) {
      osdEl = document.createElement("div");
      osdEl.dataset.rzOsd = "";
      Object.assign(osdEl.style, {
        position: "absolute", left: "50%", top: "14%", transform: "translateX(-50%)", padding: "9px 16px",
        background: BG, color: "#fff", borderRadius: "3px", font: "400 15px/1.2 Arial, sans-serif",
        zIndex: "2147483647", pointerEvents: "none", boxShadow: "0 2px 8px rgba(0,0,0,.5)",
        transition: "opacity .25s ease", opacity: "0", whiteSpace: "nowrap",
      });
    }
    osdEl.textContent = text;
    if (fr) {
      if (osdEl.parentElement !== fr) fr.appendChild(osdEl);
      if (getComputedStyle(fr).position === "static") fr.style.position = "relative";
      osdEl.style.position = "absolute";
    } else {
      if (osdEl.parentElement !== document.body) document.body.appendChild(osdEl);
      osdEl.style.position = "fixed";
    }
    // не requestAnimationFrame: в фоновой вкладке он сработал бы позже таймера скрытия и подсказка зависла бы
    void osdEl.offsetWidth;
    osdEl.style.opacity = "1";
    clearTimeout(osdT);
    osdT = setTimeout(() => (osdEl.style.opacity = "0"), ms || 1400);
  }

  // Чтобы клики по нашим элементам не ставили видео на паузу и не закрывали меню Playerjs.
  function shield(el) {
    for (const ev of ["mousedown", "mouseup", "pointerdown", "pointerup", "dblclick", "touchstart", "touchend"]) {
      el.addEventListener(ev, (e) => e.stopPropagation());
    }
  }

  const fmtTime = (sec) => {
    const s = Math.max(0, Math.round(sec));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0");
    return h ? h + ":" + String(m).padStart(2, "0") + ":" + x : m + ":" + x;
  };

  // Серия, следующая за текущей: следующий пункт списка серий, в том числе первый пункт следующего сезона.
  function nextEpisodeEl() {
    const all = [...document.querySelectorAll(".b-simple_episode__item")];
    const cur = document.querySelector(".b-simple_episode__item.active");
    const i = all.indexOf(cur);
    if (i < 0) return null;
    const n = all[i + 1];
    if (!n) return null;
    const s0 = +cur.dataset.season_id, s1 = +n.dataset.season_id;
    return !isNaN(s0) && !isNaN(s1) && s1 < s0 ? null : n;
  }

  globalThis.RZ_DOM = { ACCENT, BG, frame, timeline, settingsMenu, freeze, osd, shield, fmtTime, nextEpisodeEl };
})();
