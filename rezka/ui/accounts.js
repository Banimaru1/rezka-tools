// Подключение баз IntroDB и SkipDB для отправки своих отметок: используется в обучении, всплывающем окне и «Модулях».
//   RZ_ACCOUNTS.mount(box) — рисует карточки баз и сам перерисовывается при смене ключей.
// Ключи хранятся только на этом компьютере (chrome.storage.local "rz_accounts") и уходят только в свою базу.
(function (g) {
  "use strict";
  const K = g.RZ_SHARED.KEYS.accounts, T = g.RZ_I18N.t;
  const BASES = [
    { id: "introdb", name: "IntroDB", prefix: "idb_", url: "https://introdb.app/account" },
    { id: "skipdb", name: "SkipDB", prefix: "skdb_", url: "https://skipdb.tv/account", anon: true },
  ];
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const load = async () => (await chrome.storage.local.get([K]))[K] || {};
  async function save(id, v) {
    const a = await load();
    if (v) a[id] = v;
    else delete a[id];
    await chrome.storage.local.set({ [K]: a });
  }

  function card(b, acc) {
    const c = el("div", "acc" + (acc ? " on" : ""));
    c.dataset.base = b.id;
    const head = el("div", "acc-h");
    head.append(el("b", null, b.name), el("span", "acc-st", acc ? T("подключено") : T("не подключено")));
    c.append(head);
    const msg = el("div", "acc-msg");
    msg.setAttribute("role", "status");

    if (acc) {
      const row = el("div", "acc-row");
      row.append(el("span", "acc-key", acc.anon ? T("Ключ без регистрации") : T("Ключ {k}…", { k: acc.key.slice(0, b.prefix.length + 4) })));
      const off = el("button", "ghost", T("Отключить"));
      off.type = "button";
      let sure = false;
      off.addEventListener("click", () => {
        if (sure) return save(b.id, null);
        sure = true;
        off.textContent = T("Точно отключить?");
        if (acc.anon) msg.textContent = T("Этот ключ нельзя будет восстановить, но отправленные отметки останутся в базе.");
      });
      row.append(off);
      c.append(row, msg);
      return c;
    }

    if (b.anon) {
      const q = el("button", "primary", T("Подключить без регистрации"));
      q.type = "button";
      q.addEventListener("click", async () => {
        q.disabled = true;
        msg.className = "acc-msg";
        msg.textContent = T("Получаю ключ…");
        const r = await chrome.runtime.sendMessage({ rz: "share-anon-key" }).catch(() => null);
        const v = r && r.ok && r.r;
        if (v && v.ok) return; // карточка перерисуется сама
        q.disabled = false;
        msg.className = "acc-msg bad";
        msg.textContent = T("Не получилось: {e}", { e: T((v && v.error) || "нет связи") });
      });
      c.append(q);
    }
    const link = el("a", "acc-link", b.anon ? T("или войти в аккаунт и взять ключ ↗") : T("1. Войти или зарегистрироваться и создать ключ ↗"));
    link.href = b.url;
    link.addEventListener("click", (e) => {
      e.preventDefault();
      chrome.tabs.create({ url: b.url });
    });
    const f = el("form", "acc-row"), inp = el("input"), ok = el("button", null, T("Сохранить"));
    inp.type = "password";
    inp.autocomplete = "off";
    inp.spellcheck = false;
    inp.placeholder = b.anon ? T("ключ {p}…", { p: b.prefix }) : T("2. Вставьте ключ {p}…", { p: b.prefix });
    inp.setAttribute("aria-label", T("Ключ {b}", { b: b.name }));
    f.append(inp, ok);
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const key = inp.value.trim();
      if (!key.startsWith(b.prefix) || key.length < b.prefix.length + 8 || /\s/.test(key)) {
        msg.className = "acc-msg bad";
        msg.textContent = T("Это не похоже на ключ {b}: он начинается с {p}", { b: b.name, p: b.prefix });
        return;
      }
      save(b.id, { key, t: Date.now() });
    });
    c.append(link, f, msg);
    return c;
  }

  function mount(box) {
    const draw = async () => {
      const a = await load();
      box.classList.add("accs");
      box.replaceChildren(...BASES.map((b) => card(b, a[b.id])));
    };
    chrome.storage.onChanged.addListener((ch, area) => area === "local" && ch[K] && box.isConnected && draw());
    return draw();
  }
  g.RZ_ACCOUNTS = { mount, load };
})(globalThis);
