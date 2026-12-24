// Всплывающее окно Rezka Tools: таймкоды текущей серии, сдвиг для озвучки, настройки пропуска, ссылки на журнал.
(function () {
  "use strict";
  const S = globalThis.RZ_SHARED;
  const I18N = globalThis.RZ_I18N, T = I18N.t;
  const OFF_KEY = "rz_offsets";
  const NAMES = { recap: "Пересказ", intro: "Заставка", outro: "Титры", preview: "Анонс" };
  const ORDER = ["recap", "intro", "outro", "preview"];
  const $ = (s) => document.querySelector(s);
  let tab = null, status = null, offsets = {}, raw = {};

  // Статусы источников приходят из фона по-русски («есть: 3», «ошибка: …») — переводим при показе.
  function tStatus(v) {
    let m;
    if ((m = /^есть: (.+)$/.exec(v))) return T("есть: {n}", { n: m[1] });
    if ((m = /^ошибка: (.+)$/.exec(v))) return T("ошибка: {e}", { e: T(m[1]) });
    return T(v);
  }

  const fmt = (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = String(s % 60).padStart(2, "0");
    return h ? h + ":" + String(m).padStart(2, "0") + ":" + sec : m + ":" + sec;
  };
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function pill(cls, text) {
    const p = $("#pill");
    p.className = "pill " + (cls || "");
    p.lastChild.textContent = text;
  }

  function empty(title, text) {
    $("#ep-full").hidden = true;
    const e = $("#ep-empty");
    e.hidden = false;
    e.replaceChildren(el("b", null, title), document.createTextNode(text));
  }

  function renderEpisode() {
    renderShare();
    const isRezka = !!(tab && tab.url) && (() => { try { return S.isRezkaHost(new URL(tab.url).hostname); } catch { return false; } })();
    $("#offset").hidden = true;
    if (!isRezka) {
      pill("", T("не rezka"));
      return empty(T("Откройте серию на rezka"), T("Здесь появятся таймкоды заставки и титров."));
    }
    if (!status) {
      pill("warn", T("ждёт видео"));
      return empty(T("Запустите серию"), T("Таймкоды найдутся, когда плеер загрузит видео."));
    }

    $("#ep-empty").hidden = true;
    $("#ep-full").hidden = false;
    $("#ep-title").textContent = status.title || T("Без названия");
    const sub = [];
    if (status.season != null) sub.push(T("Сезон {s} · серия {e}", { s: status.season, e: status.episode }));
    if (status.dubName) sub.push(status.dubName);
    $("#ep-sub").textContent = sub.join(" · ");

    const off = offsets[status.dub] || 0;
    const segs = status.segs || {};
    const list = ORDER.filter((t) => segs[t]);
    const tl = $("#tl"), box = $("#segs");
    tl.replaceChildren();
    box.replaceChildren();

    if (status.error) {
      pill("warn", T("нет IMDb"));
      tl.hidden = true;
      box.append(el("div", "err", T(status.error)));
    } else {
      pill(list.length ? "ok" : "warn", list.length ? T("активно") : T("нет отметок"));
      const durMs = (status.duration || 0) * 1000;
      tl.hidden = !durMs || !list.length;
      for (const t of list) {
        const s = segs[t];
        const o = s.own ? 0 : off; // свои отметки сняты с этой озвучки — сдвиг к ним не применяется
        const a = s.start + o, b = s.end + o;
        if (durMs) {
          const sp = el("span");
          sp.style.left = Math.max(0, (a / durMs) * 100) + "%";
          sp.style.width = Math.max(0, ((b - a) / durMs) * 100) + "%";
          sp.style.background = "var(--c-" + t + ")";
          tl.append(sp);
        }
        const row = el("div", "seg");
        const dot = el("span", "dot");
        dot.style.background = "var(--c-" + t + ")";
        const src = el("span", "src" + (s.guess ? " guess" : ""), (s.guess ? "≈ " : "") + T(s.src));
        if (s.guess) src.title = T("Примерно: отметка серии {ep}, без автопропуска", { ep: s.from || T("по соседству") });
        row.append(dot, el("span", "name", T(NAMES[t])), el("span", "time", fmt(a) + " – " + fmt(b)), src);
        box.append(row);
      }
      if (!list.length) box.append(el("div", "none", T("Для этой серии в базах пока нет отметок.")));
    }

    const src = $("#sources");
    src.replaceChildren();
    for (const [k, v] of Object.entries(status.status || {})) {
      const cls = /ошибка/.test(v) ? "bad" : /есть/.test(v) ? "ok" : /нет/.test(v) ? "none" : "";
      const s = el("span", "s " + cls);
      s.title = T(k) + ": " + tStatus(v);
      s.append(el("i"), document.createTextNode(T(k)));
      src.append(s);
    }
    const im = $("#imdb");
    im.hidden = !status.imdb;
    if (status.imdb) {
      im.textContent = "IMDb ↗";
      im.href = "https://www.imdb.com/title/" + status.imdb + "/";
      im.title = status.imdb;
    }

    if (status.dub && !status.error) {
      $("#offset").hidden = false;
      $("#dub-name").textContent = status.dubName || T("эта озвучка");
      const o = $("#off-val");
      o.textContent = (off > 0 ? "+" : off < 0 ? "−" : "") + T("{n} с", { n: Math.abs(off / 1000) });
      o.classList.toggle("set", off !== 0);
      o.title = off ? T("Сбросить сдвиг") : "";
    }
  }

  // ---------- свои отметки: отправка в базы ----------
  let shareOpen = false, shareNote = "";
  const shareQ = () => ({ imdb: status.imdb, season: status.season, episode: status.episode, dub: status.dub, duration: status.duration });
  const ask = (rz, o) => chrome.runtime.sendMessage(Object.assign({ rz }, o)).then((r) => (r && r.ok ? r.r : null), () => null);

  async function renderShare() {
    const box = $("#share"), mine = Object.values((status && status.segs) || {}).some((s) => s.own && !s.guess);
    const st = status && status.imdb && mine ? await ask("share-state", { q: shareQ() }) : null;
    const has = !!(st && st.on && st.marks);
    box.hidden = !has && !shareOpen;
    if (box.hidden) return;
    const go = $("#share-go");
    const connected = st ? st.bases.length : Object.keys(await RZ_ACCOUNTS.load()).length;
    if (has) {
      $("#share-t").textContent = T("Свои отметки: {n}", { n: st.marks });
      $("#share-s").textContent = shareNote || (!connected ? T("Отправьте их в базу — поможете другим") : st.fresh ? T("Ещё не отправлены в базы") : T("Отправлены в базы — спасибо!"));
      go.hidden = connected && !st.fresh;
      go.textContent = connected ? T("Отправить") : shareOpen ? T("Скрыть") : T("Подключить");
    } else {
      $("#share-t").textContent = T("Помочь другим");
      $("#share-s").textContent = T("Отправляйте свои отметки в открытые базы");
      go.hidden = false;
      go.textContent = T("Скрыть");
    }
    go.onclick = async () => {
      if (!has || !connected) {
        shareOpen = !shareOpen;
        return renderShare();
      }
      go.disabled = true;
      shareNote = T("Отправляю…");
      $("#share-s").textContent = shareNote;
      shareNote = S.shareSummary(await ask("share-send", { q: shareQ() }), T);
      go.disabled = false;
      renderShare();
    };
    const acc = $("#share-acc");
    acc.hidden = !shareOpen;
    if (shareOpen && !acc.firstChild) RZ_ACCOUNTS.mount(acc);
  }
  $("#help").addEventListener("click", async () => {
    shareOpen = true;
    await renderShare();
    $("#share").scrollIntoView({ block: "center" });
  });

  // ---------- новые серии ----------
  // rz_follow: { "<id>": { title, url, dubName, last: "2-5", seen } }; last новее seen — есть новая серия
  async function renderFollow(note) {
    const o = await chrome.storage.local.get([S.KEYS.follow, S.KEYS.followMeta]);
    const meta = o[S.KEYS.followMeta] || {}, list = Object.entries(o[S.KEYS.follow] || {});
    $("#follow").hidden = !list.length || !S.resolveSettings(raw).follow.enabled;
    const isNew = (f) => f.last !== f.seen;
    list.sort((a, b) => isNew(b[1]) - isNew(a[1]) || (b[1].t || 0) - (a[1].t || 0));
    $("#fl-list").replaceChildren(...list.map(([id, f]) => {
      const [s, e] = f.last.split("-");
      const row = el("div", "fl"), a = el("a", null, f.title), del = el("button", "fl-x", "✕");
      let path = "/";
      try { path = new URL(f.url).pathname; a.href = (meta.origin || new URL(f.url).origin) + path; } catch {}
      a.dataset.url = "";
      a.title = f.title;
      const sub = el("div", "fl-s", T("Сезон {s} · серия {e}", { s, e }) + (f.dubName ? " · " + f.dubName : ""));
      if (isNew(f)) sub.prepend(el("b", null, T("новая")));
      const text = el("div", "fl-t");
      text.append(a, sub);
      del.title = T("Не следить");
      del.setAttribute("aria-label", T("Не следить") + ": " + f.title);
      del.addEventListener("click", async () => { await ask("follow-del", { p: { id } }); renderFollow(); });
      row.append(text, del);
      return row;
    }));
    const err = note || (meta.err === "login" ? T("rezka просит войти на сайт — проверить серии не получилось") : meta.err ? T("rezka не ответила — попробую позже") : "");
    $("#fl-err").textContent = err;
    $("#fl-err").hidden = !err;
  }
  $("#fl-check").addEventListener("click", async () => {
    const b = $("#fl-check");
    b.disabled = true;
    b.textContent = T("Проверяю…");
    const r = await ask("follow-check");
    b.disabled = false;
    b.textContent = T("Проверить сейчас");
    renderFollow(r && !r.err && !r.n ? T("Новых серий пока нет") : "");
  });

  // ---------- приветствие ----------
  function welcome(on, step) {
    $("#welcome").hidden = !on;
    for (const id of ["#main", "#foot", "#pill"]) $(id).hidden = on;
    if (on) RZ_WELCOME.open($("#welcome"), step, () => welcome(false));
    else { renderEpisode(); renderNotice(); renderFollow(); window.scrollTo(0, 0); }
  }
  $("#tour").addEventListener("click", () => welcome(true, 0));

  // ---------- новая версия / что нового ----------
  async function renderNotice() {
    const box = $("#notice"), r = await ask("update-state");
    const u = r && r.update, news = r && r.news;
    box.hidden = !u && !news;
    if (box.hidden) return;
    const items = news ? (globalThis.RZ_NEWS[news] || []).map((n) => ({ t: T(n.t), d: n.d && T(n.d) })) : (u.notes[I18N.lang()] || []).slice(0, 4);
    const ul = el("ul");
    for (const n of items) {
      const li = el("li");
      li.append(el("b", null, n.t));
      if (n.d) li.append(el("span", null, n.d));
      ul.append(li);
    }
    const row = el("div", "n-btns");
    const add = (text, cls, act) => { const b = el("button", "act " + cls, text); b.addEventListener("click", act); row.append(b); };
    const link = (url) => () => chrome.tabs.create({ url });
    if (news) add(T("Понятно"), "p", async () => { await ask("news-seen"); renderNotice(); });
    else {
      add(T("Скачать"), "p", link(u.zip || u.url));
      add(T("Подробнее"), "", link(u.url));
    }
    box.replaceChildren(el("div", "n-t", news ? T("Обновлено до {v} — что нового", { v: news }) : T("Вышла новая версия — {v}", { v: u.v })), ul);
    if (!news) {
      const how = el("p", "n-how", T("Распакуйте архив в папку расширения поверх старых файлов и нажмите «Обновить» на странице расширений. Настройки сохранятся."));
      add(T("Расширения"), "", link("chrome://extensions"));
      box.append(how);
    }
    box.append(row);
  }

  function renderSettings() {
    const all = S.resolveSettings(raw);
    for (const cb of document.querySelectorAll("input[data-k]")) cb.checked = !!(all[cb.dataset.m || "skip"] || {})[cb.dataset.k];
  }

  async function setOffset(fn) {
    if (!status || !status.dub) return;
    const o = (await chrome.storage.local.get([OFF_KEY]))[OFF_KEY] || {};
    const v = fn(o[status.dub] || 0);
    if (v) o[status.dub] = v;
    else delete o[status.dub];
    const names = (await chrome.storage.local.get(["rz_dub_names"])).rz_dub_names || {};
    if (status.dubName) names[status.dub] = status.dubName;
    await chrome.storage.local.set({ [OFF_KEY]: o, rz_dub_names: names });
  }

  document.querySelectorAll(".stepper button[data-d]").forEach((b) =>
    b.addEventListener("click", () => setOffset((v) => Math.max(-600000, Math.min(600000, v + +b.dataset.d))))
  );
  $("#off-val").addEventListener("click", () => setOffset(() => 0));

  document.querySelectorAll("input[data-k]").forEach((cb) =>
    cb.addEventListener("change", async () => {
      const cur = (await chrome.storage.local.get([S.SETTINGS_KEY]))[S.SETTINGS_KEY] || {};
      cur.modules = cur.modules || {};
      const mod = cb.dataset.m || "skip";
      cur.modules[mod] = Object.assign({}, cur.modules[mod], { [cb.dataset.k]: cb.checked });
      await chrome.storage.local.set({ [S.SETTINGS_KEY]: cur });
    })
  );

  document.querySelectorAll("button[data-open]").forEach((b) =>
    b.addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("rezka/ui/log.html") + "#" + b.dataset.open }))
  );
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-url]");
    if (!a) return;
    e.preventDefault();
    chrome.tabs.create({ url: a.href });
  });

  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === "local" && ch[OFF_KEY]) { offsets = ch[OFF_KEY].newValue || {}; renderEpisode(); }
    if (area === "local" && ch[S.SETTINGS_KEY]) {
      raw = ch[S.SETTINGS_KEY].newValue || {};
      if (I18N.pick(raw.lang) !== I18N.lang()) return location.reload(); // сменили язык интерфейса
      renderSettings();
    }
    if (area === "local" && (ch[S.KEYS.accounts] || ch[S.KEYS.sent])) { if (ch[S.KEYS.accounts]) shareNote = ""; renderShare(); }
    if (area === "local" && ch[S.KEYS.follow]) renderFollow();
    if (area === "session" && tab && ch["rz_skip_tab_" + tab.id]) { status = ch["rz_skip_tab_" + tab.id].newValue || null; renderEpisode(); }
  });

  (async () => {
    await I18N.ready;
    I18N.localize(document);
    $("#ver").textContent = T("версия {v}", { v: chrome.runtime.getManifest().version });
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const loc = await chrome.storage.local.get([OFF_KEY, S.SETTINGS_KEY]);
    offsets = loc[OFF_KEY] || {};
    raw = loc[S.SETTINGS_KEY] || {};
    if (tab) status = (await chrome.storage.session.get(["rz_skip_tab_" + tab.id]))["rz_skip_tab_" + tab.id] || null;
    const ob = (await chrome.storage.local.get([S.KEYS.onboard]))[S.KEYS.onboard];
    renderSettings();
    if (!ob || !ob.done) welcome(true, ob && ob.step);
    else { renderEpisode(); renderNotice(); renderFollow(); }
    document.body.classList.add("ready");
    if (globalThis.RZDB) {
      RZDB.listSessions().then((list) => {
        const s = list.filter((x) => x.hasVideo).sort((a, b) => b.last - a.last)[0];
        if (!s) return;
        const min = Math.round((s.last - s.start) / 60000);
        const st = s.stalls || 0;
        $("#last").textContent = T("Последний просмотр {n} мин", { n: min }) + " · " + (st ? T("подвисаний {n}", { n: st }) : T("без подвисаний"));
      }).catch(() => {});
    }
  })();
})();
