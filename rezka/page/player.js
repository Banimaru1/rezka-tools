// Мост к API плеера (мир страницы). Playerjs на rezka — глобальный CDNPlayer с методом api(),
// а отмена «следующей серии» сайта — sof.tv.cancelNextEpisode(). Content-скрипт их не видит,
// поэтому шлёт команду {__rz:"cmd", t:"player", d:{id, fn, args}} и получает ответ "page:player-res" {id, r, err}.
(function () {
  "use strict";
  const P = window.__rzPage;
  if (!P || window.__rzPlayerBridge) return;
  window.__rzPlayerBridge = 1;

  const plain = (v) => {
    try {
      return v === undefined ? null : JSON.parse(JSON.stringify(v));
    } catch {
      return String(v);
    }
  };

  P.onCmd("player", (d) => {
    d = d || {};
    let r = null, err = null;
    try {
      if (d.fn === "cancel-next") {
        const tv = window.sof && window.sof.tv;
        if (tv && typeof tv.cancelNextEpisode === "function") tv.cancelNextEpisode();
        r = true;
      } else {
        const pl = window.CDNPlayer;
        if (!pl || typeof pl.api !== "function") throw new Error("no player");
        r = d.args === undefined ? pl.api(d.fn) : pl.api(d.fn, d.args);
      }
    } catch (e) {
      err = String((e && e.message) || e);
    }
    if (d.id) P.post("player-res", { id: d.id, r: plain(r), err });
  });
})();
