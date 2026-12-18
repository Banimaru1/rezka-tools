// Модуль «Индикатор на странице»: плашка в левом нижнем углу с живыми цифрами из netlog.
// Пример модуля, который сам ничего не измеряет, а только слушает шину.
RZ.define({
  id: "hud",
  setup(ctx) {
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
    el.title = "Rezka: журнал сети. Клик — подробнее, Alt+L — спрятать/показать";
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

    const ms = (x) => (!x ? "—" : x.ok ? x.ms + " мс" : "нет связи");
    const ago = (t) => {
      const s = Math.round((Date.now() - t) / 1000);
      return s < 60 ? s + " с назад" : Math.round(s / 60) + " мин назад";
    };

    function render() {
      el.style.display = hidden ? "none" : "block";
      if (!last) {
        el.textContent = "● rezka-лог: жду плеер…";
        el.style.borderColor = "rgba(255,255,255,.12)";
        return;
      }
      const low = last.ah < 5 && !last.p;
      const color = stalling ? "#f87171" : low ? "#fbbf24" : "#34d399";
      el.style.borderColor = stalling ? "rgba(248,113,113,.7)" : "rgba(255,255,255,.12)";
      const head =
        `<span style="color:${color}">●</span> ` +
        (stalling ? "<b style='color:#f87171'>буферизация…</b> " : "") +
        `буфер ${last.ah} с` +
        (pf && pf.agg != null && Date.now() - pf.at < 60000 ? ` · ${pf.agg} Мбит/с ×${pf.peak}` : last.tp != null ? ` · ${last.tp} Мбит/с` : "") +
        (probe && probe.inet ? ` · пинг ${probe.inet.ok ? probe.inet.ms : "✕"}` : "");
      let body = "";
      if (expanded) {
        const rows = [
          ["Интернет (Google)", ms(probe && probe.inet)],
          ["CDN " + ((last.cdn || "").split(".").slice(-2).join(".") || ""), ms(probe && probe.cdn)],
          ["Сайт", ms(probe && probe.site)],
          ["Буферизаций", `${last.stalls}, всего ${Math.round(last.stallMs / 1000)} с`],
          ["Последняя", lastStall ? `${Math.round(lastStall.dur / 1000)} с, ${ago(lastStall.t0)}` : "—"],
          ["Качество", last.h ? last.h + "p" : "—"],
          ["Предзагрузка", pf ? `${pf.agg ?? "—"} Мбит/с всего, ${pf.per ?? "—"} на запрос, одиночный ${pf.solo ?? "—"}` + (pf.gain ? `, ускорение ×${pf.gain}` : "") : "нет данных"],
          ["Пропущено кадров", last.df != null ? `${last.df} из ${last.tf}` : "—"],
          ["Память вкладки", last.heap != null ? last.heap + " МБ" : "—"],
          ["Сеть браузера", `${last.on ? "онлайн" : "ОФЛАЙН"}${last.eff ? ", " + last.eff : ""}${last.rtt != null ? ", rtt " + last.rtt : ""}`],
        ];
        if (lastErr) rows.push(["Ошибка", `${lastErr.r.k} HTTP ${lastErr.r.st || "—"} ${lastErr.r.err || ""}, ${ago(lastErr.at)}`]);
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
