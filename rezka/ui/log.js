// Страница журнала: список сессий, сводка, автодиагноз каждой буферизации, график и таблица событий.
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const S = globalThis.RZ_SHARED;

  let sessions = [];
  let cur = null; // { s: session, evs, A: analysis }
  let pc = null; // строки CSV из netwatch.ps1
  let liveTimer = null;

  // ---------- вкладки ----------
  document.querySelectorAll("nav button").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("on", x === b));
      for (const id of ["log", "modules", "pc"]) $("#tab-" + id).hidden = id !== b.dataset.tab;
      location.hash = b.dataset.tab;
    })
  );
  const startTab = location.hash.slice(1);
  if (startTab) document.querySelector(`nav button[data-tab="${startTab}"]`)?.click();

  // ---------- утилиты ----------
  const median = (a) => {
    const v = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  };
  const pct = (a, p) => {
    const v = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y);
    return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * p))] : null;
  };
  const fmt = (n, d = 1) => (n == null ? "—" : (Math.round(n * 10 ** d) / 10 ** d).toLocaleString("ru-RU"));
  const clock = (t) => new Date(t).toLocaleTimeString("ru-RU");
  const dur = (ms) => {
    const s = Math.round(ms / 1000);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h ? `${h} ч ${m} мин` : m ? `${m} мин ${s % 60} с` : `${s} с`;
  };
  // секунда серии → 12:34 / 1:02:03
  const fmtSec = (x) => {
    if (x == null || isNaN(x)) return "—";
    const s = Math.round(x);
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return s >= 3600 ? `${Math.floor(s / 3600)}:${mm}:${ss}` : `${Math.floor(s / 60)}:${ss}`;
  };
  const rel = (t) => {
    const s = Math.max(0, Math.round((t - cur.A.t0) / 1000));
    return `+${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const isAbort = (e) => e === "abort" || e === "net::ERR_ABORTED" || e === "AbortError";

  // ---------- анализ ----------
  function analyze(evs) {
    const A = { t0: evs.length ? evs[0].ts : Date.now(), t1: evs.length ? evs[evs.length - 1].ts : Date.now(), samples: [], stalls: [], seeks: [], segs: [], probes: [], errors: [], pages: [], ipch: [], hosts: {}, api: [], pf: [] };
    for (const e of evs) {
      const d = e.d || {};
      switch (e.kind) {
        case "sample":
          A.samples.push(Object.assign({ ts: e.ts }, d));
          break;
        case "stall": {
          const st = Object.assign({}, d, { ts: d.t0, end: d.t0 + d.dur, how: d.end });
          (d.reason === "seek" ? A.seeks : A.stalls).push(st);
          break;
        }
        case "req":
          if (d.k === "seg" && d.ok && d.b > 0 && d.ms > 0 && !d.partial && !d.pf) {
            A.segs.push({ ts: e.ts, mbps: (d.b * 8) / d.ms / 1000, ms: d.ms, ttfb: d.ttfb, b: d.b, h: d.h });
            A.hosts[d.h] = (A.hosts[d.h] || 0) + 1;
          }
          if (!d.ok && !isAbort(d.err)) A.errors.push({ ts: e.ts, st: d.st, err: d.err || (d.st ? "HTTP " + d.st : "сбой"), h: d.h, k: d.k });
          if (d.k === "api") A.api.push({ ts: e.ts, p: d.p, ok: d.ok });
          break;
        case "wr":
          if (d.st >= 400) A.errors.push({ ts: e.ts, st: d.st, err: "HTTP " + d.st, h: d.h, k: d.t });
          break;
        case "wr-err":
          if (!isAbort(d.err)) A.errors.push({ ts: e.ts, err: d.err, h: d.h, k: d.t, net: 1 });
          break;
        case "video-error":
          A.errors.push({ ts: e.ts, err: "ошибка видео " + (d.code || ""), k: "video" });
          break;
        case "probe":
          A.probes.push({
            ts: e.ts,
            inet: d.inet && d.inet.ok ? d.inet.ms : null,
            inetFail: !!(d.inet && !d.inet.ok),
            cdn: d.cdn && d.cdn.ok ? d.cdn.ms : null,
            cdnFail: !!(d.cdn && !d.cdn.ok),
            site: d.site && d.site.ok ? d.site.ms : null,
            siteFail: !!(d.site && !d.site.ok),
          });
          break;
        case "page":
          A.pages.push({ ts: e.ts, d });
          break;
        case "ip-change":
          A.ipch.push({ ts: e.ts, d });
          break;
        case "pf-stat":
          A.pf.push(Object.assign({ ts: e.ts }, d));
          break;
        case "pf":
          if (d.ev === "fail") A.pfFails = (A.pfFails || 0) + 1;
          break;
      }
    }
    A.medTp = median(A.segs.map((s) => s.mbps));
    A.medInet = median(A.probes.map((p) => p.inet));
    A.medCdn = median(A.probes.map((p) => p.cdn));
    A.stallMs = A.stalls.reduce((a, s) => a + s.dur, 0);
    for (const st of A.stalls) st.verdict = classify(st, A);
    return A;
  }

  function classify(st, A) {
    const from = st.ts - 60000;
    const to = st.end + 5000;
    const win = (arr) => arr.filter((x) => x.ts >= from && x.ts <= to);
    if (st.reason === "start") return { code: "start", text: "Первичная загрузка видео" };
    const pr = win(A.probes);
    const er = win(A.errors);
    const sg = win(A.segs);
    const sm = win(A.samples);
    const pcRows = pc ? win(pc) : [];
    const pcBad = pcRows.filter((r) => r.gw < 0 || r.gw > 150 || r.i1 < 0 || r.i1 > 400);
    if (pcBad.length >= 2) return { code: "pc", text: `Сеть самого ПК: в логе ПК ${pcBad.length} потерь/скачков пинга (роутер или провайдер)` };
    const inetBad = pr.filter((p) => p.inetFail || (A.medInet && p.inet > Math.max(600, A.medInet * 5)));
    if (inetBad.length) return { code: "inet", text: "Интернет в целом: в этот момент тормозил и пинг до Google" };
    if (sm.some((s) => s.on === 0)) return { code: "inet", text: "Браузер видел, что сеть пропала (offline)" };
    const http = er.find((x) => x.st >= 400);
    if (http) return { code: "http", text: `CDN ответил HTTP ${http.st} (${http.h}) — ссылка на поток могла устареть или сервер отказал` };
    const ne = er.find((x) => x.err);
    if (ne) return { code: "cdnerr", text: `Обрыв связи с сервером видео: ${ne.err} (${ne.h || ne.k})` };
    const tp = median(sg.map((s) => s.mbps));
    const cdnPing = median(pr.map((p) => p.cdn));
    if (pr.some((p) => p.cdnFail)) return { code: "cdn", text: "Сервер видео (CDN) не отвечал, а интернет работал" };
    if ((tp != null && A.medTp && tp < A.medTp * 0.4) || (cdnPing != null && A.medCdn && cdnPing > A.medCdn * 3 && cdnPing > 150)) {
      return { code: "cdn", text: `Медленный CDN rezka: ${fmt(tp)} Мбит/с при обычных ${fmt(A.medTp)}, пинг CDN ${fmt(cdnPing, 0)} мс — интернет при этом в норме` };
    }
    if (st.reason === "frozen") return { code: "frozen", text: "Видео встало при заполненном буфере — браузер/плеер, а не сеть" };
    if (sm.some((s) => s.vis === 0)) return { code: "bg", text: "Вкладка была свёрнута — браузер мог придержать загрузку" };
    if (!sg.length) return { code: "noseg", text: "За минуту до буферизации не пришло ни одного сегмента — сервер видео молчал" };
    return { code: "unknown", text: "Явной причины в данных не видно" };
  }

  // Сравнение начала и конца просмотра: проблема появляется примерно через час.
  function trend(A) {
    const span = A.t1 - A.t0;
    if (span < 50 * 60000) return null;
    const early = (arr) => arr.filter((x) => x.ts - A.t0 < 30 * 60000);
    const late = (arr) => arr.filter((x) => x.ts - A.t0 >= 60 * 60000);
    const lines = [];
    const cmp = (name, a, b, unit, worseIfHigher) => {
      if (a == null || b == null) return;
      const ratio = b / a;
      const worse = worseIfHigher ? ratio > 1.5 : ratio < 0.67;
      lines.push(`${worse ? "⚠ " : ""}${name}: первые 30 мин ${fmt(a)} ${unit} → после часа ${fmt(b)} ${unit}`);
      return worse;
    };
    const tpW = cmp("Скорость CDN", median(early(A.segs).map((s) => s.mbps)), median(late(A.segs).map((s) => s.mbps)), "Мбит/с", false);
    const ttW = cmp("Ожидание первого байта сегмента", median(early(A.segs).map((s) => s.ttfb)), median(late(A.segs).map((s) => s.ttfb)), "мс", true);
    const cdW = cmp("Пинг CDN", median(early(A.probes).map((p) => p.cdn)), median(late(A.probes).map((p) => p.cdn)), "мс", true);
    const inW = cmp("Пинг интернета", median(early(A.probes).map((p) => p.inet)), median(late(A.probes).map((p) => p.inet)), "мс", true);
    const hpW = cmp("Память вкладки", median(early(A.samples).map((s) => s.heap)), median(late(A.samples).map((s) => s.heap)), "МБ", true);
    let concl = null;
    if ((tpW || ttW || cdW) && !inW) concl = "Со временем деградирует именно сервер видео (CDN), интернет стабилен.";
    else if (inW) concl = "Со временем растёт пинг интернета в целом — смотрите лог ПК (роутер/провайдер).";
    else if (hpW) concl = "Растёт память вкладки — возможно, тормозит сам браузер; попробуйте перезагрузить вкладку при проблеме.";
    return { lines, concl };
  }

  // ---------- загрузка ----------
  async function loadSessions(keepSel) {
    sessions = (await RZDB.listSessions()).sort((a, b) => (b.last || 0) - (a.last || 0));
    const all = $("#allSess").checked;
    const list = sessions.filter((s) => all || s.hasVideo);
    const sel = $("#sess");
    const prev = keepSel ? sel.value : null;
    sel.innerHTML = list
      .map((s) => {
        const ep = s.season || s.episode ? ` · s${s.season ?? "?"}e${s.episode ?? "?"}` : "";
        const when = new Date(s.start).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
        return `<option value="${esc(s.sid)}">${esc(when)} · ${esc(dur((s.last || s.start) - s.start))} · ${esc((s.title || s.host || "").slice(0, 60))}${esc(ep)} · буф. ${s.stalls || 0}</option>`;
      })
      .join("");
    $("#empty").hidden = list.length > 0;
    $("#main").hidden = list.length === 0;
    if (prev && list.some((s) => s.sid === prev)) sel.value = prev;
    if (list.length) await loadSession(sel.value);
    updatePcCmd();
  }

  async function loadSession(sid) {
    const s = sessions.find((x) => x.sid === sid);
    if (!s) return;
    const evs = await RZDB.eventsFor(sid);
    cur = { s, evs, A: analyze(evs) };
    render();
  }

  // ---------- отрисовка ----------
  function render() {
    renderCards();
    renderDiag();
    drawChart();
    renderTable();
  }

  function card(k, v, s) {
    return `<div class="card"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div>${s ? `<div class="s">${esc(s)}</div>` : ""}</div>`;
  }

  function renderCards() {
    const A = cur.A;
    const gaps = A.samples.slice(1).map((s, i) => s.ts - A.samples[i].ts);
    const playing = A.samples.filter((s) => !s.p).length * (median(gaps) || 5000);
    const hosts = Object.entries(A.hosts).sort((a, b) => b[1] - a[1]);
    $("#cards").innerHTML = [
      card("Длительность сессии", dur(A.t1 - A.t0), `${clock(A.t0)} — ${clock(A.t1)}`),
      card("Буферизаций", A.stalls.length, `всего ждали ${dur(A.stallMs)}`),
      card("Скорость CDN (медиана)", fmt(A.medTp) + " Мбит/с", `${A.segs.length} сегментов`),
      card("Пинг интернета", fmt(A.medInet, 0) + " мс", `сбоев: ${A.probes.filter((p) => p.inetFail).length}`),
      card("Пинг CDN", fmt(A.medCdn, 0) + " мс", `сбоев: ${A.probes.filter((p) => p.cdnFail).length}`),
      card("Ошибки запросов", A.errors.length, A.ipch.length ? `смен IP CDN: ${A.ipch.length}` : ""),
      card("CDN", hosts.length ? hosts[0][0] : "—", hosts.length > 1 ? `ещё хостов: ${hosts.length - 1}` : ""),
      card("Смотрели (≈)", dur(playing), `перемоток: ${A.seeks.length}`),
      ...(A.pf.length ? [pfCard(A)] : []),
    ].join("");
  }

  function pfSummary(A) {
    const agg = median(A.pf.map((p) => p.agg));
    const solo = median(A.pf.map((p) => p.solo));
    const per = median(A.pf.map((p) => p.per));
    const hits = A.pf.reduce((a, p) => a + p.hits, 0);
    const misses = A.pf.reduce((a, p) => a + p.misses, 0);
    return { agg, solo, per, gain: agg && solo ? agg / solo : null, hitPct: hits + misses ? (100 * hits) / (hits + misses) : null, peak: Math.max(0, ...A.pf.map((p) => p.peak || 0)) };
  }
  function pfCard(A) {
    const s = pfSummary(A);
    return card("Предзагрузка", s.gain ? "×" + fmt(s.gain) : fmt(s.agg) + " Мбит/с", `всего ${fmt(s.agg)} Мбит/с, одно соединение ${fmt(s.solo)}; из кэша ${fmt(s.hitPct, 0)}%`);
  }

  function renderDiag() {
    const A = cur.A;
    const real = A.stalls.filter((s) => s.verdict.code !== "start");
    const by = {};
    for (const s of real) (by[s.verdict.code] = by[s.verdict.code] || []).push(s);
    const parts = [];
    if (!real.length) parts.push("<b>Буферизаций в этой сессии не было.</b>");
    else {
      parts.push(`<b>Буферизаций: ${real.length}. По причинам:</b><ul>`);
      for (const [, arr] of Object.entries(by).sort((a, b) => b[1].length - a[1].length)) parts.push(`<li>${arr.length} × ${esc(arr[0].verdict.text)}</li>`);
      parts.push("</ul>");
      const firstAt = real[0].ts - A.t0;
      parts.push(`<div class="muted">Первая буферизация через ${dur(firstAt)} после начала.</div>`);
    }
    if (A.pf.length) {
      const s = pfSummary(A);
      let verdict;
      if (s.gain == null) verdict = "Пока мало данных: нужна хотя бы одна загрузка без соседей, чтобы сравнить.";
      else if (s.gain >= 1.5) verdict = `Работает: параллельно сервер отдаёт ${fmt(s.agg)} Мбит/с против ${fmt(s.solo)} у одного соединения (×${fmt(s.gain)}).`;
      else verdict = `Почти не помогает (×${fmt(s.gain)}): сервер, похоже, ограничивает весь адрес, а не каждое соединение. Модуль можно выключить во вкладке «Модули».`;
      parts.push(`<div style="margin-top:8px"><b>Предзагрузка:</b> ${esc(verdict)} Из кэша отдано ${fmt(s.hitPct, 0)}% кусков${A.pfFails ? `, сбоев предзагрузки: ${A.pfFails}` : ""}.</div>`);
    }
    const tr = trend(A);
    if (tr && tr.lines.length) {
      parts.push("<div style='margin-top:8px'><b>Начало vs после часа:</b><ul>" + tr.lines.map((l) => `<li>${esc(l)}</li>`).join("") + "</ul></div>");
      if (tr.concl) parts.push(`<div><b>${esc(tr.concl)}</b></div>`);
    } else if (A.t1 - A.t0 < 50 * 60000) {
      parts.push("<div class='muted' style='margin-top:6px'>Сравнение «начало vs после часа» появится, когда сессия будет длиннее 50 минут.</div>");
    }
    if (!pc) parts.push("<div class='muted' style='margin-top:6px'>Совет: запустите tools\\netwatch.cmd во время просмотра и наложите его CSV — диагноз станет точнее.</div>");
    $("#diag").innerHTML = parts.join("");
  }

  // ---------- график ----------
  const LANE_H = 105;
  let layout = null;

  function lanes() {
    const A = cur.A;
    const roll = [];
    for (let i = 0; i < A.segs.length; i++) {
      const w = A.segs.slice(Math.max(0, i - 9), i + 1);
      const b = w.reduce((a, s) => a + s.b, 0);
      const ms = w.reduce((a, s) => a + s.ms, 0);
      roll.push([A.segs[i].ts, (b * 8) / ms / 1000]);
    }
    const L = [
      { name: "Буфер впереди, с", series: [{ name: "буфер", unit: "с", color: "#34d399", pts: A.samples.map((s) => [s.ts, s.ah]), fill: true }] },
      {
        name: "Скорость загрузки сегментов, Мбит/с",
        series: [
          { name: "сегмент", unit: "Мбит/с", color: "rgba(96,165,250,.45)", pts: A.segs.map((s) => [s.ts, s.mbps]), dots: true },
          { name: "среднее (10 сегм.)", unit: "Мбит/с", color: "#60a5fa", pts: roll },
          { name: "всего с предзагрузкой", unit: "Мбит/с", color: "#34d399", pts: A.pf.map((p) => [p.ts, p.agg]) },
        ],
      },
      {
        name: "Пинг, мс (✕ — нет ответа)",
        series: [
          { name: "интернет", unit: "мс", color: "#fbbf24", pts: A.probes.map((p) => [p.ts, p.inet]), fails: A.probes.filter((p) => p.inetFail).map((p) => p.ts) },
          { name: "CDN", unit: "мс", color: "#f472b6", pts: A.probes.map((p) => [p.ts, p.cdn]), fails: A.probes.filter((p) => p.cdnFail).map((p) => p.ts) },
          { name: "сайт", unit: "мс", color: "#a78bfa", pts: A.probes.map((p) => [p.ts, p.site]), fails: A.probes.filter((p) => p.siteFail).map((p) => p.ts) },
        ],
      },
      { name: "Память вкладки, МБ", series: [{ name: "память", unit: "МБ", color: "#94a3b8", pts: A.samples.map((s) => [s.ts, s.heap]) }] },
    ];
    if (pc) {
      const inRange = pc.filter((r) => r.ts >= A.t0 - 60000 && r.ts <= A.t1 + 60000);
      L.push({
        name: "Лог ПК: пинг, мс (✕ — потеря)",
        series: [
          { name: "роутер", unit: "мс", color: "#22d3ee", pts: inRange.map((r) => [r.ts, r.gw >= 0 ? r.gw : null]), fails: inRange.filter((r) => r.gw < 0).map((r) => r.ts) },
          { name: "1.1.1.1", unit: "мс", color: "#fbbf24", pts: inRange.map((r) => [r.ts, r.i1 >= 0 ? r.i1 : null]), fails: inRange.filter((r) => r.i1 < 0).map((r) => r.ts) },
          { name: "CDN (ПК)", unit: "мс", color: "#f472b6", pts: inRange.map((r) => [r.ts, r.cdn >= 0 ? r.cdn : null]), fails: inRange.filter((r) => r.cdn < 0).map((r) => r.ts) },
        ],
      });
      L.push({ name: "Лог ПК: сигнал Wi-Fi, %", series: [{ name: "Wi-Fi", unit: "%", color: "#a3e635", pts: inRange.map((r) => [r.ts, r.wifi]) }] });
    }
    for (const l of L) {
      const vals = l.series.flatMap((s) => s.pts.map((p) => p[1]));
      l.max = Math.max(1, (pct(vals, 0.98) || 1) * 1.15);
    }
    return L;
  }

  function drawChart() {
    const cv = $("#chart");
    const A = cur.A;
    const L = lanes();
    const dpr = window.devicePixelRatio || 1;
    const W = cv.parentElement.clientWidth - 16;
    const H = L.length * LANE_H + 30;
    cv.width = W * dpr;
    cv.height = H * dpr;
    cv.style.height = H + "px";
    const g = cv.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const padL = 46;
    const padR = 10;
    const t0 = A.t0;
    const t1 = Math.max(A.t1, t0 + 60000);
    const X = (t) => padL + ((t - t0) / (t1 - t0)) * (W - padL - padR);
    layout = { X, t0, t1, padL, padR, W, L };
    g.font = "11px system-ui, sans-serif";

    // Полосы буферизаций и перемоток — через все дорожки.
    const top = 4;
    const bottom = L.length * LANE_H;
    for (const s of A.seeks) {
      g.fillStyle = "rgba(148,163,184,.12)";
      g.fillRect(X(s.ts), top, Math.max(1, X(s.end) - X(s.ts)), bottom - top);
    }
    for (const s of A.stalls) {
      g.fillStyle = s.reason === "start" ? "rgba(248,113,113,.12)" : "rgba(248,113,113,.28)";
      g.fillRect(X(s.ts), top, Math.max(2, X(s.end) - X(s.ts)), bottom - top);
    }
    // Смена серии/озвучки.
    g.strokeStyle = "rgba(96,165,250,.5)";
    g.setLineDash([3, 4]);
    for (const p of A.pages.slice(1)) {
      g.beginPath();
      g.moveTo(X(p.ts) + 0.5, top);
      g.lineTo(X(p.ts) + 0.5, bottom);
      g.stroke();
    }
    g.setLineDash([]);
    // Ошибки — метки сверху.
    g.fillStyle = "#f87171";
    for (const e of A.errors) {
      const x = X(e.ts);
      g.beginPath();
      g.moveTo(x - 4, 0);
      g.lineTo(x + 4, 0);
      g.lineTo(x, 7);
      g.fill();
    }

    L.forEach((l, i) => {
      const y0 = i * LANE_H + 14;
      const h = LANE_H - 26;
      const Y = (v) => y0 + h - (Math.min(v, l.max) / l.max) * h;
      l.y0 = y0;
      l.h = h;
      l.Y = Y;
      g.strokeStyle = "rgba(255,255,255,.07)";
      g.beginPath();
      g.moveTo(padL, y0 + h + 0.5);
      g.lineTo(W - padR, y0 + h + 0.5);
      g.moveTo(padL, y0 + 0.5);
      g.lineTo(W - padR, y0 + 0.5);
      g.stroke();
      g.fillStyle = "#9ca3af";
      g.textAlign = "left";
      g.fillText(l.name, padL + 4, y0 - 3);
      g.textAlign = "right";
      g.fillText(fmt(l.max, l.max < 10 ? 1 : 0), padL - 6, y0 + 9);
      g.fillText("0", padL - 6, y0 + h);
      let lx = W - padR;
      for (const s of l.series.slice().reverse()) {
        const w = g.measureText(s.name).width;
        g.fillStyle = s.color;
        g.fillText(s.name, lx, y0 - 3);
        lx -= w + 14;
      }
      for (const s of l.series) {
        g.strokeStyle = s.color;
        g.fillStyle = s.color;
        g.lineWidth = 1.4;
        if (s.dots) {
          for (const [t, v] of s.pts) if (v != null) g.fillRect(X(t) - 1, Y(v) - 1, 2, 2);
        } else {
          g.beginPath();
          let pen = false;
          let prevT = 0;
          for (const [t, v] of s.pts) {
            if (v == null || t - prevT > 120000) pen = false; // разрыв в данных — не соединяем
            if (v != null) {
              pen ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v));
              pen = true;
            }
            prevT = t;
          }
          g.stroke();
          if (s.fill && s.pts.length) {
            g.globalAlpha = 0.12;
            g.lineTo(X(s.pts[s.pts.length - 1][0]), y0 + h);
            g.lineTo(X(s.pts[0][0]), y0 + h);
            g.fill();
            g.globalAlpha = 1;
          }
        }
        if (s.fails) {
          g.font = "bold 10px system-ui";
          g.textAlign = "center";
          for (const t of s.fails) g.fillText("✕", X(t), y0 + 8);
          g.font = "11px system-ui, sans-serif";
        }
      }
    });

    // Ось времени.
    const span = t1 - t0;
    const step = [60e3, 120e3, 300e3, 600e3, 900e3, 1800e3, 3600e3].find((s) => span / s <= 12) || 7200e3;
    g.fillStyle = "#9ca3af";
    g.textAlign = "center";
    for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) {
      const x = X(t);
      g.fillText(new Date(t).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }), x, H - 8);
      g.fillStyle = "rgba(255,255,255,.05)";
      g.fillRect(x, top, 1, bottom - top);
      g.fillStyle = "#9ca3af";
    }
  }

  function nearest(pts, t) {
    let lo = 0;
    let hi = pts.length - 1;
    if (hi < 0) return null;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pts[mid][0] < t) lo = mid + 1;
      else hi = mid;
    }
    const c = [pts[lo], pts[lo - 1]].filter(Boolean).sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0];
    return c;
  }

  $("#chart").addEventListener("mousemove", (e) => {
    if (!layout || !cur) return;
    const r = e.target.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const { t0, t1, padL, padR, W, L } = layout;
    if (x < padL || x > W - padR) return ($("#tip").hidden = true);
    const t = t0 + ((x - padL) / (W - padL - padR)) * (t1 - t0);
    const lane = L.find((l) => y >= l.y0 - 14 && y <= l.y0 + l.h + 12);
    const rows = [`<b>${clock(t)}</b> <span class="muted">${rel(t)}</span>`];
    const st = cur.A.stalls.find((s) => t >= s.ts - 3000 && t <= s.end + 3000);
    if (st) rows.push(`<span style="color:#f87171">Буферизация ${fmt(st.dur / 1000)} с: ${esc(st.verdict.text)}</span>`);
    for (const l of lane ? [lane] : L) {
      for (const s of l.series) {
        const n = nearest(s.pts, t);
        if (n && Math.abs(n[0] - t) < 60000 && n[1] != null) rows.push(`<span style="color:${s.color}">■</span> ${esc(s.name)}: ${fmt(n[1])} ${s.unit}`);
      }
    }
    const tip = $("#tip");
    tip.innerHTML = rows.join("<br>");
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = Math.min(x + 14, W - tw) + "px";
    tip.style.top = y + 14 + "px";
  });
  $("#chart").addEventListener("mouseleave", () => ($("#tip").hidden = true));
  $("#chart").addEventListener("click", (e) => {
    // Клик по графику — прокрутить таблицу к ближайшему событию.
    if (!layout) return;
    const r = e.target.getBoundingClientRect();
    const t = layout.t0 + ((e.clientX - r.left - layout.padL) / (layout.W - layout.padL - layout.padR)) * (layout.t1 - layout.t0);
    const rows = [...document.querySelectorAll("#events tbody tr")];
    const best = rows.sort((a, b) => Math.abs(a.dataset.ts - t) - Math.abs(b.dataset.ts - t))[0];
    if (best) {
      best.scrollIntoView({ block: "center" });
      best.style.outline = "1px solid #60a5fa";
      setTimeout(() => (best.style.outline = ""), 1500);
    }
  });
  window.addEventListener("resize", () => cur && drawChart());

  // ---------- таблица ----------
  const KIND = {
    stall: "Буферизация",
    "stall-start": "Начало ожидания",
    req: "Запрос",
    probe: "Пинг",
    sample: "Снимок",
    wr: "Сеть (браузер)",
    "wr-err": "Ошибка сети",
    "ip-change": "Смена сервера CDN",
    pf: "Предзагрузка",
    "pf-stat": "Предзагрузка: итог 10 с",
    rescue: "Защита от сбоев CDN",
    page: "Серия / озвучка",
    video: "Видео",
    "video-error": "Ошибка видео",
    stalled: "Нет данных (stalled)",
    pause: "Пауза",
    play: "Воспроизведение",
    online: "Сеть вернулась",
    offline: "Сеть пропала",
    conn: "Сеть изменилась",
    vis: "Вкладка",
    emptied: "Плеер сброшен",
  };
  const REASON = { buffer: "кончился буфер", frozen: "картинка встала", start: "старт", seek: "перемотка" };

  function describe(e) {
    const d = e.d || {};
    switch (e.kind) {
      case "stall": {
        const v = cur.A.stalls.find((s) => s.ts === d.t0);
        return `${fmt(d.dur / 1000)} с · ${REASON[d.reason] || d.reason} · буфер перед этим ${fmt(d.ahead)} с · скорость перед этим ${d.tp ? fmt(d.tp.mbps) + " Мбит/с" : "—"}` + (v ? ` — <b>${esc(v.verdict.text)}</b>` : "");
      }
      case "stall-start":
        return `${REASON[d.reason] || d.reason} на ${fmt(d.ct)} с видео`;
      case "req": {
        const what = { seg: "сегмент", pl: "плейлист", sub: "субтитры", api: "запрос сайта" }[d.k] || d.k;
        const link = d.k === "api" && /get_cdn/i.test(d.p) ? " (обновление ссылок на поток)" : "";
        if (!d.ok) return `${what} ${esc(d.h)}/${esc(d.p)} — <b>${d.st ? "HTTP " + d.st : ""} ${esc(d.err || "")}</b> за ${d.ms} мс`;
        if (d.pf) return `${what} отдан плееру из предзагрузки · плеер ждал ${d.ms} мс`;
        if (d.via === "prefetch") return `${what} предзагружен ${esc(d.h)} · ${fmt(d.b / 1048576, 2)} МБ за ${d.ms} мс (${fmt((d.b * 8) / d.ms / 1000)} Мбит/с)`;
        return `${what}${link} ${esc(d.h)} · ${d.b ? fmt(d.b / 1048576, 2) + " МБ" : ""} за ${d.ms} мс` + (d.b && d.ms && !d.partial ? ` (${fmt((d.b * 8) / d.ms / 1000)} Мбит/с)` : "") + (d.ttfb != null ? ` · первый байт ${d.ttfb} мс` : "");
      }
      case "probe": {
        const f = (x) => (!x ? "—" : x.ok ? x.ms + " мс" : "✕ " + esc(x.err));
        return `интернет ${f(d.inet)} · CDN ${f(d.cdn)} · сайт ${f(d.site)}`;
      }
      case "sample":
        return `t=${d.ct} с · буфер ${d.ah} с · ${d.p ? "пауза" : "идёт"} · ${d.h || "?"}p · скорость ${d.tp ?? "—"} Мбит/с · кадров пропущено ${d.df ?? "—"} · память ${d.heap ?? "—"} МБ · rs ${d.rs}${d.vis ? "" : " · вкладка скрыта"}`;
      case "wr":
        return `${d.api ? "запрос сайта " : ""}${esc(d.h)}/${esc(d.p)} · HTTP ${d.st} · ${d.ms} мс${d.ip ? " · " + esc(d.ip) : ""}${d.cache ? " · из кэша" : ""}`;
      case "wr-err":
        return `${esc(d.h)}/${esc(d.p)} · <b>${esc(d.err)}</b> через ${d.ms} мс`;
      case "ip-change":
        return `${esc(d.h)}: ${esc(d.from)} → ${esc(d.to)}`;
      case "pf":
        return d.ev === "fail" ? `не скачался кусок ${d.idx}: <b>${esc(d.err)}</b>` : d.ev === "end" ? `конец серии: куска ${d.idx} на сервере нет` : d.ev === "config" ? (d.enabled ? `включена, ${d.ahead} наперёд` : "выключена") : esc(JSON.stringify(d));
      case "rescue": {
        const why = { pause: "на паузе", stall: "во время подвисания", seek: "при перемотке", timeout: "CDN жив уже минуту" };
        const fl = (a) => (a || []).map((x) => esc(x)).join(", ");
        switch (d.ev) {
          case "retry-ok": return `список кусков получен с ${d.tries}-й попытки за ${d.ms} мс (сбои: ${fl(d.fails)}) — плеер остался на загрузке кусками`;
          case "retry-fail": return `<b>список кусков не получен</b> за ${d.tries} попыток (${fl(d.fails)}) — плеер пробует сам`;
          case "mp4": return `<b>плеер ушёл на цельный mp4</b> на ${fmtSec(d.ct)} — проверим CDN через ${d.wait} с`;
          case "cdn-down": return `CDN пока не отвечает (проверка ${d.fails}${d.st ? `, HTTP ${d.st}` : d.err ? `, ${esc(d.err)}` : ""})`;
          case "cdn-ok": return `CDN снова отвечает (${d.ms} мс) — вернём загрузку кусками в удобный момент`;
          case "switched": return `<b>вернули загрузку кусками</b> ${why[d.why] || esc(d.why)}, на ${fmtSec(d.t)} (было ${fmtSec(d.ct)}), за ${d.ms} мс`;
          case "switch-fail": return `<b>не удалось вернуть загрузку кусками</b>: ${esc(d.err || "?")}`;
          case "skip-unknown": return "играет mp4 не из ссылок серии (реклама/трейлер) — не трогаем";
          case "mp4-end": return "плеер больше не на mp4";
        }
        return esc(JSON.stringify(d));
      }
      case "pf-stat":
        return `${d.n} кусков, ${d.mb} МБ · всего ${d.agg ?? "—"} Мбит/с · на запрос ${d.per ?? "—"} · одиночный ${d.solo ?? "—"}${d.gain ? ` · ×${d.gain}` : ""} · параллельно до ${d.peak} · из кэша ${d.hits} (ждали ${d.waited}, ~${d.waitMs ?? 0} мс), мимо ${d.misses}`;
      case "page":
        return `${esc(d.title)}${d.season ? ` · сезон ${esc(d.season)}` : ""}${d.episode ? ` серия ${esc(d.episode)}` : ""}${d.translator ? ` · ${esc(d.translator)}` : ""}`;
      case "video":
        return `${d.w}×${d.h}${d.dur ? ` · ${dur(d.dur * 1000)}` : ""}`;
      case "video-error":
        return `код ${d.code} ${esc(d.msg || "")}`;
      case "conn":
        return `${esc(d.eff)} · ${d.dl} Мбит/с · rtt ${d.rtt}`;
      case "vis":
        return d.v === "visible" ? "открыта" : "свёрнута / в фоне";
      case "pause":
      case "play":
      case "stalled":
        return `на ${fmt(d.ct)} с · буфер ${fmt(d.ahead)} с`;
      default:
        return esc(JSON.stringify(d));
    }
  }

  function cls(e) {
    const d = e.d || {};
    if (e.kind === "stall" && d.reason !== "seek") return "stall";
    if (e.kind === "video-error" || e.kind === "offline" || e.kind === "wr-err" || (e.kind === "req" && !d.ok && !isAbort(d.err)) || (e.kind === "wr" && d.st >= 400)) return "err";
    if (e.kind === "probe" && ((d.inet && !d.inet.ok) || (d.cdn && !d.cdn.ok))) return "err";
    if (e.kind === "pf" && d.ev === "fail") return "err";
    if (e.kind === "rescue") return /fail|mp4$|down/.test(d.ev) && d.ev !== "mp4-end" ? "err" : "info";
    if (e.kind === "pf" && d.ev === "config") return "info";
    if (e.kind === "page" || e.kind === "ip-change" || e.kind === "video" || (e.kind === "req" && d.k === "api")) return "info";
    return "";
  }

  function keep(e, mode) {
    const c = cls(e);
    if (mode === "all") return true;
    if (mode === "stall") return c === "stall";
    if (mode === "err") return c === "err";
    if (e.kind === "wr-err" && isAbort(e.d.err)) return false;
    return !!c || ["online", "conn", "stalled", "emptied"].includes(e.kind);
  }

  function renderTable() {
    const mode = $("#filter").value;
    let rows = cur.evs.filter((e) => keep(e, mode));
    const total = rows.length;
    if (rows.length > 3000) rows = rows.slice(-3000);
    $("#count").textContent = total > rows.length ? `показаны последние ${rows.length} из ${total}` : `${total} событий`;
    const sortedTs = (e) => (e.kind === "stall" ? e.d.t0 : e.ts);
    $("#events tbody").innerHTML = rows
      .map((e) => `<tr class="${cls(e)}" data-ts="${sortedTs(e)}"><td>${clock(sortedTs(e))}</td><td>${rel(sortedTs(e))}</td><td>${esc(KIND[e.kind] || e.kind)}</td><td>${describe(e)}</td></tr>`)
      .join("");
  }

  // ---------- лог ПК (CSV из netwatch.ps1) ----------
  function parseCsv(text) {
    const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter(Boolean);
    const head = lines.shift().split(",").map((s) => s.trim().toLowerCase());
    const col = (n) => head.indexOf(n);
    const ci = { t: col("time"), gw: col("gateway_ms"), i1: col("inet1_ms"), i2: col("inet2_ms"), cdn: col("cdn_ms"), wifi: col("wifi_pct") };
    if (ci.t < 0) throw new Error("это не CSV из netwatch.ps1 (нет колонки time)");
    const num = (v) => (v === undefined || v === "" ? null : +v);
    return lines
      .map((l) => {
        const c = l.split(",");
        return { ts: Date.parse(c[ci.t]), gw: num(c[ci.gw]), i1: num(c[ci.i1]), i2: num(c[ci.i2]), cdn: ci.cdn >= 0 ? num(c[ci.cdn]) : null, wifi: ci.wifi >= 0 ? num(c[ci.wifi]) : null };
      })
      .filter((r) => isFinite(r.ts));
  }
  $("#pcLoad").addEventListener("click", () => $("#pcFile").click());
  $("#pcFile").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      pc = parseCsv(await f.text());
      if (cur) {
        const n = pc.filter((r) => r.ts >= cur.A.t0 && r.ts <= cur.A.t1).length;
        if (!n) alert("Лог ПК загружен, но по времени не пересекается с выбранной сессией.");
        cur.A = analyze(cur.evs);
        render();
      }
      $("#pcLoad").textContent = "Лог ПК: " + f.name;
    } catch (err) {
      alert("Не получилось прочитать CSV: " + err.message);
    }
    e.target.value = "";
  });

  function updatePcCmd() {
    let cdn = "";
    const fromCur = cur && Object.entries(cur.A.hosts).sort((a, b) => b[1] - a[1])[0];
    if (fromCur) cdn = fromCur[0].split(":")[0];
    $("#pcCmd").textContent = `& "<папка расширения>\\tools\\netwatch.cmd"` + (cdn ? ` ${cdn}` : "");
  }
  $("#copyCmd").addEventListener("click", () => navigator.clipboard.writeText($("#pcCmd").textContent));

  // ---------- кнопки ----------
  $("#sess").addEventListener("change", (e) => loadSession(e.target.value).then(updatePcCmd));
  $("#allSess").addEventListener("change", () => loadSessions(false));
  $("#filter").addEventListener("change", () => cur && renderTable());
  $("#export").addEventListener("click", () => {
    if (!cur) return;
    const blob = new Blob([JSON.stringify({ session: cur.s, events: cur.evs, pc }, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rezka-log-${new Date(cur.s.start).toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $("#del").addEventListener("click", async () => {
    if (!cur || !confirm("Удалить эту сессию из журнала?")) return;
    await RZDB.deleteSession(cur.s.sid);
    cur = null;
    loadSessions(false);
  });
  $("#clearAll").addEventListener("click", async () => {
    if (!confirm("Стереть весь журнал? Это нельзя отменить.")) return;
    await RZDB.clearAll();
    cur = null;
    loadSessions(false);
  });

  function setLive() {
    clearInterval(liveTimer);
    if (!$("#live").checked) return;
    liveTimer = setInterval(async () => {
      if (document.hidden || $("#tab-log").hidden) return;
      const y = window.scrollY;
      const first = $("#sess").options[0];
      // Обновляем, только если открыта самая свежая сессия (её и пишет вкладка прямо сейчас).
      if (!first || $("#sess").value === first.value) {
        await loadSessions(true);
        window.scrollTo(0, y);
      }
    }, 5000);
  }
  $("#live").addEventListener("change", setLive);

  // ---------- модули ----------
  async function renderModules() {
    const raw = (await chrome.storage.local.get([S.SETTINGS_KEY]))[S.SETTINGS_KEY] || {};
    const vals = S.resolveSettings(raw);
    const box = $("#mods");
    box.innerHTML = "";
    const loc = await chrome.storage.local.get(["rz_offsets", "rz_dub_names"]);
    const offs = loc.rz_offsets || {}, dubNames = loc.rz_dub_names || {};
    for (const m of S.MODULES) {
      const v = vals[m.id];
      const el = document.createElement("div");
      el.className = "mod" + (v.enabled ? "" : " off");
      const rows = Object.entries(m.settings || {})
        .map(([k, d]) =>
          d.type === "bool"
            ? `<label class="row sw"><span>${esc(d.label)}</span><input type="checkbox" data-k="${k}" ${v[k] ? "checked" : ""}><i></i></label>`
            : `<label class="row"><span>${esc(d.label)}</span><input type="number" data-k="${k}" value="${esc(v[k])}" min="${d.min ?? ""}" max="${d.max ?? ""}"></label>`
        )
        .join("");
      let extra = "";
      if (m.id === "skip") {
        const ids = Object.keys(offs);
        extra =
          `<div class="sub"><div class="sub-t">Сдвиги озвучек (меняются в окне расширения на странице серии)</div>` +
          (ids.length
            ? ids.map((id) => {
                const ms = offs[id];
                const val = (ms > 0 ? "+" : "−") + Math.abs(ms / 1000) + " с";
                return `<span class="chip">${esc(dubNames[id] || "озвучка #" + id)} <b>${val}</b><button data-unoff="${esc(id)}" title="Сбросить">✕</button></span>`;
              }).join("")
            : `<span class="muted">Пока нет — все озвучки без сдвига.</span>`) +
          `</div>`;
      }
      el.innerHTML =
        `<label class="mod-head sw"><div><div class="mod-name">${esc(m.name)}</div><div class="desc">${esc(m.description)}</div></div>` +
        `<input type="checkbox" data-k="enabled" ${v.enabled ? "checked" : ""}><i></i></label>` +
        (rows || extra ? `<div class="mod-body">${rows}${extra}</div>` : "");
      el.addEventListener("click", async (e) => {
        const b = e.target.closest("button[data-unoff]");
        if (!b) return;
        const o = (await chrome.storage.local.get(["rz_offsets"])).rz_offsets || {};
        delete o[b.dataset.unoff];
        await chrome.storage.local.set({ rz_offsets: o });
        renderModules();
      });
      el.addEventListener("change", async (e) => {
        if (e.target.dataset.k === "enabled") el.classList.toggle("off", !e.target.checked);
        const k = e.target.dataset.k;
        if (!k) return;
        const cur = (await chrome.storage.local.get([S.SETTINGS_KEY]))[S.SETTINGS_KEY] || {};
        cur.modules = cur.modules || {};
        cur.modules[m.id] = cur.modules[m.id] || {};
        let val = e.target.type === "checkbox" ? e.target.checked : +e.target.value;
        if (e.target.type === "number") {
          const d = m.settings[k];
          if (!isFinite(val)) val = d.default;
          val = Math.max(d.min ?? -Infinity, Math.min(d.max ?? Infinity, val));
          e.target.value = val;
        }
        cur.modules[m.id][k] = val;
        await chrome.storage.local.set({ [S.SETTINGS_KEY]: cur });
      });
      box.append(el);
    }
  }

  renderModules();
  loadSessions(false).then(setLive);
})();
