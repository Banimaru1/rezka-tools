// IndexedDB журнала. Общий для фона (пишет) и страниц расширения (читают). Content-скрипты сюда не ходят:
// у них IndexedDB сайта, поэтому они шлют события в фон сообщениями.
(function (g) {
  "use strict";
  const NAME = "rz-log";
  const VER = 1;
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(NAME, VER);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains("sessions")) db.createObjectStore("sessions", { keyPath: "sid" });
        if (!db.objectStoreNames.contains("events")) {
          const s = db.createObjectStore("events", { autoIncrement: true });
          s.createIndex("sid", "sid");
        }
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => {
        dbp = null;
        rej(r.error);
      };
    });
    return dbp;
  }

  const req = (r) => new Promise((res, rej) => ((r.onsuccess = () => res(r.result)), (r.onerror = () => rej(r.error))));

  async function run(stores, mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(stores, mode);
      let out;
      Promise.resolve(fn(t)).then((v) => (out = v), rej);
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }

  const RZDB = {
    open,
    addEvents: (list) => run(["events"], "readwrite", (t) => { const s = t.objectStore("events"); for (const e of list) s.add(e); }),
    getSession: (sid) => run(["sessions"], "readonly", (t) => req(t.objectStore("sessions").get(sid))),
    putSession: (s) => run(["sessions"], "readwrite", (t) => { t.objectStore("sessions").put(s); }),
    listSessions: () => run(["sessions"], "readonly", (t) => req(t.objectStore("sessions").getAll())),
    eventsFor: (sid) => run(["events"], "readonly", (t) => req(t.objectStore("events").index("sid").getAll(sid))),
    deleteSession: (sid) =>
      run(["sessions", "events"], "readwrite", (t) => {
        t.objectStore("sessions").delete(sid);
        const c = t.objectStore("events").index("sid").openKeyCursor(IDBKeyRange.only(sid));
        c.onsuccess = () => {
          const cur = c.result;
          if (!cur) return;
          t.objectStore("events").delete(cur.primaryKey);
          cur.continue();
        };
      }),
    clearAll: () => run(["sessions", "events"], "readwrite", (t) => { t.objectStore("sessions").clear(); t.objectStore("events").clear(); }),
  };

  g.RZDB = RZDB;
})(globalThis);
