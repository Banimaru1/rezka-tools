// Модуль «Без рекламы», ролики в плеере. Мир страницы, document_start (регистрирует rezka/bg/modules/ads.js).
// Сайт передаёт плееру рекламу полями preroll (перед серией) и midroll (посреди серии) в sof.tv.initCDNSeriesEvents /
// initCDNMoviesEvents и хранит этот объект до конца: при смене серии поля те же. Убираем их до создания плеера —
// он ведёт себя так, будто рекламы для страницы нет, и серия начинается сразу.
(function () {
  "use strict";
  if (!/(^|\.)(hd)?rezka[a-z0-9-]*\./i.test(location.hostname) || window.__rzAdsVideo) return;
  window.__rzAdsVideo = 1;

  const ROLLS = ["preroll", "midroll", "pauseroll", "postroll", "vast"];
  function strip(o) {
    if (o && typeof o === "object" && !Array.isArray(o)) for (const k of ROLLS) if (k in o) delete o[k];
  }

  // Наш обработчик добавлен раньше, чем загрузился jQuery, поэтому сработает до сборки плеера.
  document.addEventListener("DOMContentLoaded", () => {
    const tv = window.sof && window.sof.tv;
    for (const fn of ["initCDNSeriesEvents", "initCDNMoviesEvents"]) {
      const orig = tv && tv[fn];
      if (typeof orig !== "function") continue;
      tv[fn] = function (...args) {
        args.forEach(strip);
        return orig.apply(this, args);
      };
    }
    const PJ = window.Playerjs;
    if (typeof PJ === "function") {
      window.Playerjs = new Proxy(PJ, {
        construct(t, args, nt) {
          args.forEach(strip);
          return Reflect.construct(t, args, nt === window.Playerjs ? t : nt);
        },
      });
    }
  });
})();
