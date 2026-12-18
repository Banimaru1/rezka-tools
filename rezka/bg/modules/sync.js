// Синхронизация между компьютерами через chrome.storage.sync (аккаунт Chrome).
// Рабочие данные живут в chrome.storage.local; этот модуль копирует ключи RZ_SHARED.SYNC_KEYS туда и обратно.
//   sync[key] = { t: время изменения, v: значение }
//   local["rz_sync_meta"] = { key: t } — когда ключ меняли здесь последний раз
// Настройки и сдвиги озвучек: побеждает более свежая запись целиком.
// Свои отметки и скорость сериалов: сливаются по записям (у каждой записи своё время t), чтобы отметки,
// сделанные на двух компьютерах, не затирали друг друга.
// У chrome.storage.sync лимит 8 КБ на ключ: из больших словарей в облако уходят самые свежие записи.
(() => {
  "use strict";
  const S = globalThis.RZ_SHARED;
  const KEYS = S.SYNC_KEYS;
  const MERGE = new Set([S.KEYS.marks, S.KEYS.series]);
  const META = "rz_sync_meta";
  const MAX_ITEM = 7800;
  const echo = new Map(); // key -> JSON, который мы сами только что записали в local из облака
  const pending = new Set();
  let timer = null;

  if (!chrome.storage || !chrome.storage.sync) return;

  async function enabled() {
    try {
      const raw = (await chrome.storage.local.get([S.SETTINGS_KEY]))[S.SETTINGS_KEY] || {};
      return !!S.resolveSettings(raw).sync.enabled;
    } catch {
      return false;
    }
  }

  const size = (o) => new Blob([JSON.stringify(o)]).size;

  // Словарь {k: {t, ...}} урезается до лимита: остаются самые свежие записи.
  function fit(key, v) {
    if (size({ t: 0, v }) <= MAX_ITEM) return v;
    if (!MERGE.has(key) || !v || typeof v !== "object") return undefined;
    const entries = Object.entries(v).sort((a, b) => ((b[1] && b[1].t) || 0) - ((a[1] && a[1].t) || 0));
    const out = {};
    for (const [k, e] of entries) {
      out[k] = e;
      if (size({ t: 0, v: out }) > MAX_ITEM) {
        delete out[k];
        break;
      }
    }
    return out;
  }

  function mergeEntries(a, b) {
    const out = Object.assign({}, a || {});
    for (const [k, e] of Object.entries(b || {})) {
      if (!out[k] || ((e && e.t) || 0) > ((out[k] && out[k].t) || 0)) out[k] = e;
    }
    return out;
  }

  async function writeLocal(key, v, t) {
    const meta = (await chrome.storage.local.get([META]))[META] || {};
    meta[key] = t;
    echo.set(key, JSON.stringify(v));
    await chrome.storage.local.set({ [key]: v, [META]: meta });
  }

  // Пришло из облака (при старте или от другого компьютера).
  async function pull(key, item) {
    if (!item || item.v === undefined) return;
    const loc = await chrome.storage.local.get([key, META]);
    const meta = loc[META] || {};
    const cur = loc[key];
    if (MERGE.has(key)) {
      const merged = mergeEntries(cur, item.v);
      if (JSON.stringify(merged) !== JSON.stringify(cur || {})) await writeLocal(key, merged, Math.max(item.t || 0, meta[key] || 0));
      // у нас были записи, которых нет в облаке — отправим объединённое
      if (JSON.stringify(merged) !== JSON.stringify(item.v)) schedule(key);
      return;
    }
    if ((item.t || 0) > (meta[key] || 0) && JSON.stringify(cur) !== JSON.stringify(item.v)) await writeLocal(key, item.v, item.t);
    else if ((meta[key] || 0) > (item.t || 0)) schedule(key);
  }

  function schedule(key) {
    pending.add(key);
    clearTimeout(timer);
    timer = setTimeout(push, 3000);
  }

  async function push() {
    timer = null;
    if (!(await enabled())) return pending.clear();
    const keys = [...pending];
    pending.clear();
    const loc = await chrome.storage.local.get(keys.concat(META));
    const meta = loc[META] || {};
    const out = {};
    for (const k of keys) {
      if (loc[k] === undefined) continue;
      const v = fit(k, loc[k]);
      if (v === undefined) continue;
      out[k] = { t: meta[k] || Date.now(), v };
    }
    if (Object.keys(out).length) await chrome.storage.sync.set(out).catch((e) => console.warn("[rz] sync", e));
  }

  chrome.storage.onChanged.addListener(async (ch, area) => {
    if (area === "local") {
      const keys = Object.keys(ch).filter((k) => KEYS.includes(k));
      if (!keys.length) return;
      const meta = (await chrome.storage.local.get([META]))[META] || {};
      let touched = false;
      for (const k of keys) {
        const nv = JSON.stringify(ch[k].newValue);
        if (echo.get(k) === nv) {
          echo.delete(k);
          continue;
        }
        meta[k] = Date.now();
        touched = true;
        schedule(k);
      }
      if (touched) await chrome.storage.local.set({ [META]: meta });
    } else if (area === "sync") {
      if (!(await enabled())) return;
      for (const k of Object.keys(ch)) if (KEYS.includes(k) && ch[k].newValue) await pull(k, ch[k].newValue);
    }
  });

  // При запуске фона: забрать свежее из облака и отправить то, что новее здесь.
  (async () => {
    if (!(await enabled())) return;
    const remote = await chrome.storage.sync.get(KEYS).catch(() => ({}));
    const loc = await chrome.storage.local.get(KEYS.concat(META));
    const meta = loc[META] || {};
    for (const k of KEYS) {
      if (remote[k]) await pull(k, remote[k]);
      else if (loc[k] !== undefined) {
        if (!meta[k]) {
          meta[k] = Date.now();
          await chrome.storage.local.set({ [META]: meta });
        }
        schedule(k);
      }
    }
  })();
})();
