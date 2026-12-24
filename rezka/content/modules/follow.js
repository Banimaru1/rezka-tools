// Модуль «Новые серии» на странице сериала: кнопка «Сообщать о новых сериях» над списком серий.
// Следим за серией в той озвучке, которая сейчас выбрана. Проверяет и уведомляет фон — rezka/bg/modules/follow.js.
(function () {
  "use strict";
  const S = globalThis.RZ_SHARED;
  const T = globalThis.RZ_I18N.t;
  const KEY = S.KEYS.follow;
  const CSS = `
    [data-rz-follow] { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 8px; margin: 0 0 10px; padding: 7px 14px;
      border-radius: 3px; background: #101918; color: #fff; font: 13px/1.3 Arial, sans-serif; cursor: pointer; }
    [data-rz-follow]:hover { background: #0079a8; }
    [data-rz-follow]:focus-visible { outline: 2px solid #00adef; outline-offset: 2px; }
    [data-rz-follow][aria-pressed="true"] svg { fill: #00adef; stroke: #00adef; }
    [data-rz-follow][aria-pressed="true"]:hover svg { fill: #fff; stroke: #fff; }
    [data-rz-follow] svg { width: 15px; height: 15px; flex: none; }
  `;
  const BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg>';

  function page() {
    const id = (location.pathname.match(/\/(\d+)-[^/]*\.html/) || [])[1];
    const eps = [...document.querySelectorAll(".b-simple_episode__item")];
    if (!id || !eps.length) return null;
    const tr = document.querySelector(".b-translator__item.active");
    let dub = tr && tr.dataset.translator_id;
    if (!dub) { // озвучка одна — сайт её не показывает, номер есть только в запуске плеера
      for (const s of document.querySelectorAll("script:not([src])")) {
        const m = /initCDNSeriesEvents\(\s*\d+\s*,\s*(\d+)/.exec(s.textContent);
        if (m) { dub = m[1]; break; }
      }
    }
    const h1 = document.querySelector(".b-post__title h1") || document.querySelector(".b-post__title");
    return {
      id, dub: dub || null, dubName: tr ? (tr.textContent.trim() || tr.title || "") : "",
      title: h1 ? h1.textContent.trim() : document.title,
      url: location.origin + location.pathname,
      last: S.lastEpisode(eps.map((e) => [+e.dataset.season_id, +e.dataset.episode_id])),
    };
  }

  RZ.define({
    id: "follow",
    setup(ctx) {
      let btn = null, all = {}, lastSent = "";
      const css = document.createElement("style");
      css.textContent = CSS;
      (document.head || document.documentElement).appendChild(css);

      ctx.timeout(() => ctx.bg("follow-origin", { origin: location.origin }), 1500); // зеркало сменилось — проверяем уже на нём

      function render() {
        const p = page(), host = document.querySelector("#simple-seasons-tabs") || document.querySelector("[id^='simple-episodes-list']") || document.querySelector("#simple-episodes-tabs");
        if (!p || !p.dub || !p.last || !host) return void (btn && btn.remove());
        if (!btn) {
          btn = document.createElement("button");
          btn.type = "button";
          btn.dataset.rzFollow = "";
          btn.innerHTML = BELL + "<span></span>";
          btn.addEventListener("click", async () => {
            const q = page();
            if (!q) return;
            const on = !(all[q.id] && all[q.id].dub === q.dub);
            btn.disabled = true;
            await ctx.bg(on ? "follow-add" : "follow-del", { p: q });
            btn.disabled = false;
            ctx.log("follow", { on, id: q.id, dub: q.dub });
          });
        }
        if (btn.nextElementSibling !== host) host.before(btn);
        const f = all[p.id], on = !!(f && f.dub === p.dub);
        const text = on ? T("Сообщим о новой серии") : T("Сообщать о новых сериях");
        if (btn.lastChild.textContent !== text) btn.lastChild.textContent = text;
        btn.setAttribute("aria-pressed", on);
        btn.title = on ? T("Озвучка: {d}. Нажмите, чтобы не следить", { d: f.dubName || "—" }) : T("Уведомление, когда серия выйдет в озвучке «{d}»", { d: p.dubName || "—" });
        // человек открыл сериал — новые серии он уже видит
        const key = p.id + p.dub + p.last;
        if (on && key !== lastSent) {
          lastSent = key;
          ctx.bg("follow-seen", { p });
        }
      }
      const load = async () => { all = (await chrome.storage.local.get([KEY]))[KEY] || {}; render(); };
      const onStore = (ch, area) => {
        if (area !== "local" || !ch[KEY]) return;
        all = ch[KEY].newValue || {};
        render();
      };
      chrome.storage.onChanged.addListener(onStore);
      load();
      ctx.interval(render, 2000); // при смене озвучки сайт перерисовывает список серий
      ctx.cleanup(() => {
        try { chrome.storage.onChanged.removeListener(onStore); } catch {}
        if (btn) btn.remove();
        css.remove();
      });
    },
  });
})();
