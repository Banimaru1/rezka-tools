// Модуль «Журнал сети и плеера».
// Пишет: буферизации (начало/конец/длительность/причина), каждый запрос плеера (из hook.js),
// снимок плеера раз в N секунд, пинг интернета/CDN/сайта (делает фон), события сети браузера.
// Шлёт на шину для других модулей: netlog:sample, netlog:probe, netlog:stall-start, netlog:stall-end, netlog:error.
RZ.define({
  id: "netlog",
  setup(ctx) {
    const cfg = ctx.settings;
    const st = {
      segs: [], // последние сегменты для расчёта скорости
      cdn: null, // хост CDN, с которого идут сегменты
      heap: null,
      stall: null,
      stalls: 0,
      stallMs: 0,
      lastCt: null,
      frozenTicks: 0,
      pausedAt: 0,
      probe: null,
      infoKey: "",
      tick: 0,
      started: false,
    };
    let video = null;

    const r1 = (n) => Math.round(n * 10) / 10;

    function ahead(v) {
      const t = v.currentTime;
      const b = v.buffered;
      for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.5 && b.end(i) >= t) return r1(b.end(i) - t);
      return 0;
    }

    function throughput(windowMs) {
      const now = Date.now();
      st.segs = st.segs.filter((s) => now - s.ts < 300000);
      let b = 0;
      let ms = 0;
      let n = 0;
      for (const s of st.segs) if (now - s.ts < windowMs) (b += s.b), (ms += s.ms), n++;
      return n ? { mbps: Math.round((b * 8) / ms / 10) / 100, n } : null;
    }

    // ---- запросы плеера ----
    ctx.on("page:req", (r) => {
      if (r.k === "seg" || r.k === "pl") st.cdn = r.h;
      ctx.log("req", r);
      // r.pf — кусок отдан плееру из кэша предзагрузки; его настоящая загрузка придёт отдельно с via:"prefetch".
      if (r.k === "seg" && r.ok && r.b > 0 && r.ms > 0 && !r.partial && !r.pf) st.segs.push({ ts: Date.now(), b: r.b, ms: r.ms });
      if (!r.ok && r.err !== "abort") ctx.emit("netlog:error", r);
    });
    ctx.on("page:mem", (m) => (st.heap = m));

    // ---- буферизации ----
    function stallStart(v, reason) {
      if (st.stall) return;
      st.stall = { t0: Date.now(), ct: r1(v.currentTime), ahead: ahead(v), reason, tp: throughput(30000), probe: st.probe, rs: v.readyState };
      ctx.log("stall-start", { reason, ct: st.stall.ct, ahead: st.stall.ahead });
      ctx.emit("netlog:stall-start", st.stall);
    }
    function stallEnd(how) {
      const s = st.stall;
      if (!s) return;
      st.stall = null;
      const dur = Date.now() - s.t0;
      if (s.reason !== "seek") (st.stalls += 1), (st.stallMs += dur);
      const rec = Object.assign({}, s, { dur, end: how, total: st.stalls });
      ctx.log("stall", rec);
      ctx.emit("netlog:stall-end", rec);
    }

    function attach(v) {
      video = v;
      start();
      ctx.log("video", { w: v.videoWidth, h: v.videoHeight, dur: r1(v.duration || 0), src: v.currentSrc ? v.currentSrc.split(":")[0] : null });
      const off = [];
      const ev = (t, fn) => (v.addEventListener(t, fn), off.push(() => v.removeEventListener(t, fn)));
      let seekingAt = 0;
      ev("seeking", () => (seekingAt = Date.now()));
      ev("waiting", () => stallStart(v, v.seeking || Date.now() - seekingAt < 1500 ? "seek" : v.currentTime < 1 ? "start" : "buffer"));
      ev("playing", () => stallEnd("playing"));
      ev("canplay", () => v.paused && stallEnd("canplay"));
      ev("stalled", () => ctx.log("stalled", { ct: r1(v.currentTime), ahead: ahead(v) }));
      ev("pause", () => ((st.pausedAt = Date.now()), ctx.log("pause", { ct: r1(v.currentTime), ahead: ahead(v) })));
      ev("play", () => ((st.pausedAt = 0), ctx.log("play", { ct: r1(v.currentTime), ahead: ahead(v) })));
      ev("error", () => ctx.log("video-error", { code: v.error && v.error.code, msg: v.error && v.error.message }));
      ev("loadedmetadata", () => ctx.log("video", { w: v.videoWidth, h: v.videoHeight, dur: r1(v.duration || 0) }));
      ev("emptied", () => ctx.log("emptied", {}));
      return () => {
        off.forEach((f) => f());
        if (video === v) video = null;
      };
    }
    ctx.onVideo(attach);

    // ---- снимок состояния ----
    function sample() {
      const v = video;
      if (!v) return;
      // На долгой паузе пишем в 6 раз реже.
      if (v.paused && st.pausedAt && Date.now() - st.pausedAt > 300000 && st.tick++ % 6) return;

      const ah = ahead(v);
      // Видео не идёт, хотя не на паузе и события waiting не было.
      if (!v.paused && !v.seeking && st.lastCt != null && Math.abs(v.currentTime - st.lastCt) < 0.05) {
        if (++st.frozenTicks >= 2 && !st.stall) stallStart(v, v.readyState < 3 ? "buffer" : "frozen");
      } else st.frozenTicks = 0;
      // Страховка: событие playing могло потеряться.
      if (st.stall && !v.paused && v.readyState >= 3 && v.currentTime > st.stall.ct + 0.5) stallEnd("watchdog");
      st.lastCt = v.currentTime;

      const q = v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
      const c = navigator.connection;
      const tp = throughput(60000);
      const s = {
        ct: r1(v.currentTime),
        ah,
        rs: v.readyState,
        ns: v.networkState,
        p: v.paused ? 1 : 0,
        h: v.videoHeight,
        df: q ? q.droppedVideoFrames : null,
        tf: q ? q.totalVideoFrames : null,
        on: navigator.onLine ? 1 : 0,
        eff: c ? c.effectiveType : null,
        dl: c ? c.downlink : null,
        rtt: c ? c.rtt : null,
        heap: st.heap ? st.heap.used : null,
        vis: document.visibilityState === "visible" ? 1 : 0,
        tp: tp ? tp.mbps : null,
        stall: st.stall ? 1 : 0,
        cdn: st.cdn,
      };
      ctx.log("sample", s);
      ctx.emit("netlog:sample", Object.assign({ stalls: st.stalls, stallMs: st.stallMs, stallNow: st.stall }, s));

      const i = ctx.pageInfo();
      const key = [i.title, i.season, i.episode, i.translator].join("|");
      if (key !== st.infoKey) {
        st.infoKey = key;
        ctx.log("page", i);
      }
    }

    // ---- пинг (делает фон: у него нет ограничений CORS) ----
    let probing = false;
    async function probe() {
      const v = video;
      if (!v || probing) return;
      if (v.paused && st.pausedAt && Date.now() - st.pausedAt > 300000) return;
      probing = true;
      const r = await ctx.bg("probe", { cdn: st.cdn, site: location.origin });
      probing = false;
      if (!r) return;
      st.probe = r;
      ctx.log("probe", r);
      ctx.emit("netlog:probe", r);
    }

    // ---- сеть браузера ----
    ctx.listen(window, "online", () => ctx.log("online", {}));
    ctx.listen(window, "offline", () => ctx.log("offline", {}));
    ctx.listen(document, "visibilitychange", () => ctx.log("vis", { v: document.visibilityState }));
    if (navigator.connection) {
      ctx.listen(navigator.connection, "change", () => {
        const c = navigator.connection;
        ctx.log("conn", { eff: c.effectiveType, dl: c.downlink, rtt: c.rtt });
      });
    }

    function start() {
      if (st.started) return;
      st.started = true;
      ctx.interval(sample, Math.max(1, cfg.sampleSec) * 1000);
      ctx.interval(probe, Math.max(5, cfg.probeSec) * 1000);
      ctx.timeout(probe, 1500);
    }

    return () => stallEnd("module-stop");
  },
});
