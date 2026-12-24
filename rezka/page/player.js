// Мост к API плеера (мир страницы). Playerjs на rezka — глобальный CDNPlayer с методом api(),
// а отмена «следующей серии» сайта — sof.tv.cancelNextEpisode(). Content-скрипт их не видит,
// поэтому шлёт команду {__rz:"cmd", t:"player", d:{id, fn, args}} и получает ответ "page:player-res" {id, r, err}.
(function () {
  "use strict";
  const P = window.__rzPage;
  if (!P || window.__rzPlayerBridge) return;
  window.__rzPlayerBridge = 1;

  // ---- звук цельного mp4 для «Ровной громкости» ----
  // Chrome отдаёт звук чужого сервера в WebAudio, только если видео открыто с crossOrigin (CDN rezka это разрешает).
  // Атрибут нужен до загрузки, а Playerjs его не ставит — ставим сами, когда он запускает ещё не открытый mp4 серии.
  // Если сервер вдруг против, открываем как раньше: звук будет, просто без выравнивания.
  let cors = false;
  const ours = new WeakMap(); // <video> → ссылка, открытая с crossOrigin
  const refused = new Set(); // серверы, которые не разрешили
  const originOf = (u) => {
    try {
      return new URL(u, location.href).origin;
    } catch {
      return "";
    }
  };
  const origPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    try {
      const u = this.currentSrc || this.src || "";
      if (cors && this.readyState === 0 && this.crossOrigin == null && /^https?:[^?#]+\.mp4(?=$|[?#])/i.test(u) && !refused.has(originOf(u)) && P.media.known && P.media.known(u)) {
        this.crossOrigin = "anonymous";
        ours.set(this, u);
      }
    } catch {}
    return origPlay.apply(this, arguments);
  };
  window.addEventListener("error", (e) => {
    const v = e.target, u = v && ours.get(v);
    if (!u) return;
    ours.delete(v);
    if (v.readyState !== 0 || (v.currentSrc || v.src) !== u) return;
    e.stopImmediatePropagation(); // Playerjs не должен принять это за сбой видео
    refused.add(originOf(u));
    const t = v.currentTime;
    v.crossOrigin = null;
    v.load();
    if (t) v.currentTime = t;
    origPlay.call(v).catch(() => {});
  }, true);
  P.onCmd("audio-cors", (d) => {
    cors = !!(d && d.on);
  });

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
