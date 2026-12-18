// Модуль «Защита от сбоев CDN». Движок — rezka/page/rescue.js (там же описание обоих слоёв).
// Здесь: включение повтора запросов и «возврат» — заметить, что плеер играет цельный mp4, раз в 30 с проверять CDN
// и, когда он ожил, вернуть загрузку кусками в удобный момент: на паузе, во время подвисания или перемотки,
// а если такого момента нет — через минуту после того, как CDN ожил.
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
    const CHECK_EVERY = 30000 * K; // пока CDN не ожил
    const SLOW_AFTER = 10; // после 10 неудачных проверок — раз в 2 минуты
    const FORCE_AFTER = 60000 * K; // CDN жив минуту, а удобного момента нет — переключаем всё равно
    const FRESH = 35000 * K; // проверка старше — перед переключением проверяем заново
    const FIRST_WAIT = 5000 * K; // дать CDN пару секунд после сбоя

    const isMp4 = (v) => !!v && /^https?:/i.test(v.currentSrc || "") && /\.mp4$/i.test((v.currentSrc || "").split(/[?#]/)[0]);
    let src = ""; // mp4, на котором сейчас сидим
    let fails = 0, okFirst = 0, okLast = 0, nextCheck = 0, busy = false, stalled = false;
    let switches = []; // времена переключений: если плеер сразу падает обратно — реже пробуем
    const ignore = new Set(); // чужие mp4 (реклама, трейлер)

    ctx.onVideo((v) => {
      const on = (e, f) => (v.addEventListener(e, f), () => v.removeEventListener(e, f));
      const offs = [on("waiting", () => (stalled = true)), on("playing", () => (stalled = false)), on("emptied", () => (stalled = false))];
      return () => offs.forEach((f) => f());
    });

    async function check(v) {
      busy = true;
      const r = await ask("rescue-check", { url: v.currentSrc }, 15000);
      busy = false;
      const t = Date.now();
      if (r && r.known === false) {
        ignore.add(src);
        ctx.log("rescue", { ev: "skip-unknown", from: r.from || null });
        return;
      }
      if (r && r.ok) {
        if (!okFirst) {
          okFirst = t;
          ctx.log("rescue", { ev: "cdn-ok", ms: r.ms, fails });
        }
        okLast = t;
        nextCheck = t + CHECK_EVERY;
      } else {
        fails++;
        okFirst = okLast = 0;
        nextCheck = t + CHECK_EVERY * (fails >= SLOW_AFTER ? 4 : 1);
        if (fails === 1 || fails % 5 === 0) ctx.log("rescue", { ev: "cdn-down", fails, st: r ? r.st : null, err: r ? r.err : "timeout" });
      }
    }

    // Если после наших переключений плеер снова и снова падает на mp4, ждём дольше: 0, 1, 3, 7 … минут (до 15).
    function backoff() {
      const recent = switches.filter((t) => Date.now() - t < 30 * 60000).length;
      return Math.min(15, Math.pow(2, recent) - 1) * 60000 * K;
    }

    async function doSwitch(v, why) {
      busy = true;
      const before = { t: v.currentTime, paused: v.paused, rate: v.playbackRate, muted: v.muted };
      const r = await ask("rescue-switch", before, 30000);
      busy = false;
      switches.push(Date.now());
      okFirst = okLast = 0;
      ctx.log("rescue", Object.assign({ ev: r && r.ok ? "switched" : "switch-fail", why, ct: Math.round(before.t) }, r || { err: "timeout" }));
      if (r && r.ok) {
        const nv = ctx.video();
        if (nv && D) D.osd(nv, globalThis.RZ_I18N.t("CDN снова отвечает — видео опять грузится кусками"), 3500);
        src = "";
      } else nextCheck = Date.now() + CHECK_EVERY + backoff();
    }

    ctx.interval(() => {
      if (busy) return;
      const v = ctx.video();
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
        okFirst = okLast = 0;
        nextCheck = t + FIRST_WAIT + backoff(); // после неудачных возвратов — дольше
        ctx.log("rescue", { ev: "mp4", ct: Math.round(v.currentTime), wait: Math.round((nextCheck - t) / 1000) });
        return;
      }
      if (t >= nextCheck) return void check(v);
      if (!okFirst) return;
      // CDN жив: переключаемся в удобный момент
      const moment = v.paused ? "pause" : v.seeking ? "seek" : stalled || v.readyState < 3 ? "stall" : t - okFirst >= FORCE_AFTER ? "timeout" : null;
      if (!moment) return;
      if (t - okLast > FRESH) return void check(v); // проверка устарела — сначала проверить
      doSwitch(v, moment);
    }, 1000);
  },
});
