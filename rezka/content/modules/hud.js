// Модуль «Индикатор на странице»: плашка в левом нижнем углу с живыми цифрами из netlog.
// Пример модуля, который сам ничего не измеряет, а только слушает шину.
RZ.define({
  id: "hud",
  setup(ctx) {
    const T = globalThis.RZ_I18N.t;
    let expanded = !!ctx.settings.expanded;
    // По умолчанию спрятан; Alt+L показывает/прячет на этой вкладке до перезагрузки, галочка в «Модулях» — для всех.
    let hidden = !ctx.settings.visible;
    let last = null;
    let probe = null;
    let lastErr = null;
    let pf = null;
    let lastStall = null;
    let stalling = false;

    const el = document.createElement("div");
    el.setAttribute("data-rz-hud", "");
    Object.assign(el.style, {
      position: "fixed",
      left: "10px",
      bottom: "10px",
      zIndex: "2147483647",
      font: "11px/1.45 system-ui, sans-serif",
      color: "#e5e7eb",
      background: "rgba(17,17,20,.82)",
      border: "1px solid rgba(255,255,255,.12)",
      borderRadius: "10px",
      padding: "4px 9px",
      cursor: "pointer",
      userSelect: "none",
      maxWidth: "360px",
      boxShadow: "0 2px 10px rgba(0,0,0,.35)",
    });
    el.title = T("Rezka: журнал сети. Клик — подробнее, Alt+L — спрятать/показать");
    (document.body || document.documentElement).append(el);
    ctx.cleanup(() => el.remove());

    ctx.listen(el, "click", () => ((expanded = !expanded), render()));
    ctx.listen(window, "keydown", (e) => {
      if (e.altKey && (e.code === "KeyL")) {
        hidden = !hidden;
        render();
      }
    });
    // В полноэкранном режиме переносим плашку внутрь развёрнутого контейнера плеера.
    ctx.listen(document, "fullscreenchange", () => {
      const fs = document.fullscreenElement;
      (fs && fs.tagName !== "VIDEO" ? fs : document.body).append(el);
    });

    ctx.on("netlog:sample", (s) => ((last = s), (stalling = !!s.stallNow), render()));
    ctx.on("netlog:probe", (p) => ((probe = p), render()));
    ctx.on("netlog:stall-start", () => ((stalling = true), render()));
    ctx.on("netlog:stall-end", (s) => ((lastStall = s), (stalling = false), render()));
    ctx.on("netlog:error", (r) => ((lastErr = { at: Date.now(), r }), render()));
    ctx.on("prefetch:stat", (d) => ((pf = Object.assign({ at: Date.now() }, d)), render()));

    const ms = (x) => (!x ? "—" : x.ok ? T("{n} мс", { n: x.ms }) : T("нет связи"));
    const ago = (t) => {
      const s = Math.round((Date.now() - t) / 1000);
      return s < 60 ? T("{n} с назад", { n: s }) : T("{n} мин назад", { n: Math.round(s / 60) });
    };

    function render() {
      el.style.display = hidden ? "none" : "block";
      if (!last) {
        el.textContent = T("● rezka-лог: жду плеер…");
        el.style.borderColor = "rgba(255,255,255,.12)";
        return;
      }
      const low = last.ah < 5 && !last.p;
      const color = stalling ? "#f87171" : low ? "#fbbf24" : "#34d399";
      el.style.borderColor = stalling ? "rgba(248,113,113,.7)" : "rgba(255,255,255,.12)";
      const head =
        `<span style="color:${color}">●</span> ` +
        (stalling ? "<b style='color:#f87171'>" + T("буферизация…") + "</b> " : "") +
        T("буфер {n} с", { n: last.ah }) +
        (pf && pf.agg != null && Date.now() - pf.at < 60000 ? " · " + T("{n} Мбит/с", { n: pf.agg }) + " ×" + pf.peak : last.tp != null ? " · " + T("{n} Мбит/с", { n: last.tp }) : "") +
        (probe && probe.inet ? " · " + T("пинг {n}", { n: probe.inet.ok ? probe.inet.ms : "✕" }) : "");
      let body = "";
      if (expanded) {
        const rows = [
          [T("Интернет (Google)"), ms(probe && probe.inet)],
          ["CDN " + ((last.cdn || "").split(".").slice(-2).join(".") || ""), ms(probe && probe.cdn)],
          [T("Сайт"), ms(probe && probe.site)],
          [T("Буферизаций"), T("{n}, всего {s} с", { n: last.stalls, s: Math.round(last.stallMs / 1000) })],
          [T("Последняя"), lastStall ? T("{n} с", { n: Math.round(lastStall.dur / 1000) }) + ", " + ago(lastStall.t0) : "—"],
          [T("Качество"), last.h ? last.h + "p" : "—"],
          [T("Предзагрузка"), pf ? T("{agg} Мбит/с всего, {per} на запрос, одиночный {solo}", { agg: pf.agg ?? "—", per: pf.per ?? "—", solo: pf.solo ?? "—" }) + (pf.gain ? ", " + T("ускорение ×{n}", { n: pf.gain }) : "") : T("нет данных")],
          [T("Пропущено кадров"), last.df != null ? T("{n} из {of}", { n: last.df, of: last.tf }) : "—"],
          [T("Память вкладки"), last.heap != null ? T("{n} МБ", { n: last.heap }) : "—"],
          [T("Сеть браузера"), `${last.on ? T("онлайн") : T("ОФЛАЙН")}${last.eff ? ", " + last.eff : ""}${last.rtt != null ? ", rtt " + last.rtt : ""}`],
        ];
        if (lastErr) rows.push([T("Ошибка"), `${lastErr.r.k} HTTP ${lastErr.r.st || "—"} ${lastErr.r.err || ""}, ${ago(lastErr.at)}`]);
        body =
          "<div style='margin-top:4px;display:grid;grid-template-columns:auto auto;gap:1px 10px;color:#9ca3af'>" +
          rows.map(([k, v]) => `<span>${esc(k)}</span><span style="color:#e5e7eb">${esc(v)}</span>`).join("") +
          "</div>";
      }
      el.innerHTML = head + body;
    }
    function esc(s) {
      return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    }
    render();
  },
});
