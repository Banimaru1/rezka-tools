// Модуль «Защита от сбоев CDN». Движок — rezka/page/rescue.js (там же описание обоих слоёв).
// Здесь: включение защиты и «возврат» — заметить, что плеер играет цельный mp4, проверять CDN (сначала раз в 4 с,
// потом реже) и вернуть загрузку кусками сразу, как он ожил. Проверка заранее скачивает куски вокруг текущей секунды,
// поэтому само переключение почти незаметно и удобного момента ждать не нужно.
RZ.define({
  id: "rescue",
  setup(ctx) {
    const st = ctx.settings;
    const D = globalThis.RZ_DOM;
    const send = (t, d) => window.postMessage({ __rz: "cmd", t, d }, location.origin);
    const cfg = () => send("rescue", { retry: !!st.retry });
    cfg();
    ctx.on("page:ready", cfg); // страничный скрипт внедрился позже модуля
    ctx.on("page:rescue", (d) => ctx.log("rescue", d));

    if (!st.restore) return;

    // запрос в мир страницы с ответом "rescue-res"
    let seq = 0;
    const waits = new Map();
    ctx.on("page:rescue-res", (d) => {
      const w = waits.get(d && d.id);
      if (w) {
        waits.delete(d.id);
        w(d);
      }
    });
    const ask = (t, d, ms) =>
      new Promise((res) => {
        const id = "rs" + ++seq;
        waits.set(id, res);
        send(t, Object.assign({ id }, d));
        ctx.timeout(() => {
          if (waits.has(id)) {
            waits.delete(id);
            res(null);
          }
        }, ms);
      });

    // K — ускорение для тестовой страницы (на rezka мир страницы сюда не дотягивается, всегда 1)
    const K = globalThis.__rzRescueTimeScale || 1;
    const FIRST_WAIT = 1000 * K;
    // пауза между проверками, пока CDN не ожил: 5 раз по 4 с, 10 раз по 10 с, дальше раз в 30 с
    const checkGap = (n) => (n <= 5 ? 4000 : n <= 15 ? 10000 : 30000) * K;

    const isMp4 = (v) => !!v && /^https?:/i.test(v.currentSrc || "") && /\.mp4$/i.test((v.currentSrc || "").split(/[?#]/)[0]);
    let src = ""; // mp4, на котором сейчас сидим
    let fails = 0, nextCheck = 0, busy = false, stalled = false;
    let switches = []; // времена переключений: если плеер сразу падает обратно — реже пробуем
    const ignore = new Set(); // чужие mp4 (реклама, трейлер)

    ctx.onVideo((v) => {
      const on = (e, f) => (v.addEventListener(e, f), () => v.removeEventListener(e, f));
      const offs = [on("waiting", () => (stalled = true)), on("playing", () => (stalled = false)), on("emptied", () => (stalled = false))];
      return () => offs.forEach((f) => f());
    });

    async function check(v) {
      busy = true;
      const r = await ask("rescue-check", { url: v.currentSrc }, 40000);
      busy = false;
      if (r && r.known === false) {
        ignore.add(src);
        ctx.log("rescue", { ev: "skip-unknown", from: r.from || null });
        return;
      }
      if (!r || !r.ok) {
        fails++;
        nextCheck = Date.now() + checkGap(fails);
        if (fails === 1 || fails % 5 === 0) ctx.log("rescue", { ev: "cdn-down", fails, st: r ? r.st : null, err: r ? r.err : "timeout" });
        return;
      }
      ctx.log("rescue", { ev: "cdn-ok", ms: r.ms, fails });
      // пока проверяли, плеер мог сам уйти с этого mp4 (другая серия, качество)
      const cur = ctx.video();
      if (cur !== v || !isMp4(v) || v.currentSrc.split(/[?#]/)[0] !== src || v.ended) return;
      await doSwitch(v, v.paused ? "pause" : v.seeking ? "seek" : stalled || v.readyState < 3 ? "stall" : "play");
    }

    // Если после наших переключений плеер снова и снова падает на mp4, ждём дольше: 0, 20 с, 1 мин, 2 мин 20 с … (до 15 мин).
    function backoff() {
      const recent = switches.filter((t) => Date.now() - t < 30 * 60000).length;
      return Math.min(45, Math.pow(2, recent) - 1) * 20000 * K;
    }

    async function doSwitch(v, why) {
      busy = true;
      const before = { t: v.currentTime, paused: v.paused, rate: v.playbackRate, muted: v.muted };
      const r = await ask("rescue-switch", before, 30000);
      busy = false;
      switches.push(Date.now());
      ctx.log("rescue", Object.assign({ ev: r && r.ok ? "switched" : "switch-fail", why, ct: Math.round(before.t) }, r || { err: "timeout" }));
      if (r && r.ok) {
        const nv = document.querySelector("#oframecdnplayer video") || ctx.video(); // ctx.video() узнаёт о новом <video> не сразу
        if (nv && D) D.osd(nv, globalThis.RZ_I18N.t("CDN снова отвечает — видео опять грузится кусками"), 3500);
        src = "";
      } else nextCheck = Date.now() + checkGap(1) + backoff();
    }

    ctx.interval(() => {
      if (busy) return;
      const v = ctx.video();
      if (v && !v.isConnected) return; // плеер только что заменил <video>
      if (!isMp4(v)) {
        if (src) ctx.log("rescue", { ev: "mp4-end" });
        src = "";
        return;
      }
      const cur = v.currentSrc.split(/[?#]/)[0];
      if (ignore.has(cur)) return;
      const t = Date.now();
      if (cur !== src) {
        src = cur;
        fails = 0;
        nextCheck = t + FIRST_WAIT + backoff(); // после неудачных возвратов — дольше
        ctx.log("rescue", { ev: "mp4", ct: Math.round(v.currentTime), wait: Math.round((nextCheck - t) / 1000) });
        return;
      }
      if (t >= nextCheck) check(v);
    }, 500);
  },
});
