// Ядро фона: маршрутизация сообщений {rz: "<тип>"} к обработчикам, запись журнала в IndexedDB,
// учёт вкладок с rezka, внедрение hook.js в мир страницы.
// Фоновые модули регистрируют обработчики через RZB.handle(type, fn).
const RZB = (() => {
  "use strict";
  const handlers = {};
  const tabSid = new Map(); // tabId -> sid текущей сессии журнала
  const KEEP_DAYS = 14;
  const KEEP_SESSIONS = 150;
  // Скрипты мира страницы: hook.js первым (даёт window.__rzPage), дальше страничные части модулей.
  const PAGE_FILES = ["rezka/page/hook.js", "rezka/page/prefetch.js", "rezka/page/player.js", "rezka/page/rescue.js"];

  function handle(type, fn) {
    handlers[type] = fn;
  }

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || typeof msg.rz !== "string") return;
    const h = handlers[msg.rz];
    if (!h) return;
    if (sender.tab && msg.sid) tabSid.set(sender.tab.id, msg.sid);
    Promise.resolve()
      .then(() => h(msg, sender))
      .then(
        (r) => reply({ ok: true, r }),
        (e) => reply({ ok: false, e: String(e) })
      );
    return true;
  });

  chrome.tabs.onRemoved.addListener((id) => tabSid.delete(id));

  // ---- запись: все изменения БД идут по очереди, чтобы обновления сессии не затирали друг друга ----
  let chain = Promise.resolve();
  const serial = (fn) => (chain = chain.then(fn).catch((e) => console.warn("[rz] db", e)));

  const buf = new Map();
  let timer = null;

  function add(sid, events) {
    if (!sid || !events || !events.length) return;
    let a = buf.get(sid);
    if (!a) buf.set(sid, (a = []));
    for (const e of events) a.push(Object.assign(e, { sid }));
    if (!timer) timer = setTimeout(flush, 1500);
  }

  function flush() {
    timer = null;
    const batches = [...buf];
    buf.clear();
    for (const [sid, evs] of batches) {
      serial(async () => {
        await RZDB.addEvents(evs);
        const s = (await RZDB.getSession(sid)) || { sid, start: evs[0].ts, stalls: 0, errors: 0 };
        s.last = Math.max(s.last || 0, evs[evs.length - 1].ts);
        for (const e of evs) {
          if (e.kind === "stall" && e.d.reason !== "seek" && e.d.reason !== "start") s.stalls = (s.stalls || 0) + 1;
          if (e.kind === "video") s.hasVideo = 1;
          if (isError(e)) s.errors = (s.errors || 0) + 1;
        }
        await RZDB.putSession(s);
      });
    }
  }

  function isError(e) {
    if (e.kind === "req") return !e.d.ok && e.d.err !== "abort";
    if (e.kind === "wr-err") return e.d.err !== "net::ERR_ABORTED";
    if (e.kind === "wr") return e.d.st >= 400;
    return e.kind === "video-error";
  }

  function upsertSession(sid, meta) {
    return serial(async () => {
      const s = (await RZDB.getSession(sid)) || { sid, start: Date.now(), stalls: 0, errors: 0 };
      Object.assign(s, meta, { sid, start: s.start });
      s.last = Math.max(s.last || 0, Date.now());
      await RZDB.putSession(s);
    });
  }

  function prune() {
    serial(async () => {
      const list = (await RZDB.listSessions()).sort((a, b) => (b.last || 0) - (a.last || 0));
      const cutoff = Date.now() - KEEP_DAYS * 864e5;
      for (let i = 0; i < list.length; i++) {
        if (i >= KEEP_SESSIONS || (list[i].last || 0) < cutoff) await RZDB.deleteSession(list[i].sid);
      }
    });
  }
  prune();

  // ---- общие обработчики ----
  handle("session", (m, sender) => upsertSession(m.sid, Object.assign({}, m.meta, { tabId: sender.tab && sender.tab.id })).then(() => true));
  handle("log", (m) => (add(m.sid, m.events), true));
  handle("inject-hook", async (m, sender) => {
    await chrome.scripting.executeScript({
      target: { tabId: sender.tab.id, frameIds: [sender.frameId || 0] },
      files: PAGE_FILES,
      world: "MAIN",
      injectImmediately: true,
    });
    return true;
  });

  return {
    handle,
    log: (sid, mod, kind, d) => add(sid, [{ ts: Date.now(), mod, kind, d }]),
    sidForTab: (tabId) => tabSid.get(tabId),
  };
})();
