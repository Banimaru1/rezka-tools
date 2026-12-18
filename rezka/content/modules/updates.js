// Модуль «Обновления» на странице: карточка в углу — «Вышла версия N» или «Обновлено до N» с ключевыми изменениями.
// Показывается один раз на версию; вверху справа, чтобы не закрывать управление плеером; в полноэкранном режиме её не видно.
// Данные — rezka/bg/modules/updates.js.
(function () {
  "use strict";
  const I18N = globalThis.RZ_I18N, T = I18N.t;
  const CSS = `
    :host { all: initial; }
    .c { position: fixed; right: 20px; top: 20px; z-index: 2147483646; width: 340px; box-sizing: border-box; padding: 16px 18px;
      background: #121817; color: #e8eceb; border: 1px solid #263230; border-radius: 14px; box-shadow: 0 14px 40px rgba(0, 0, 0, .45);
      font: 13px/1.45 "Segoe UI Variable Text", "Segoe UI", system-ui, Arial, sans-serif; animation: in .3s ease; }
    @keyframes in { from { opacity: 0; transform: translateY(-12px); } }
    @media (prefers-reduced-motion: reduce) { .c { animation: none; } }
    .h { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
    .h svg { flex: none; width: 28px; height: 28px; }
    .h b { font-size: 14px; font-weight: 600; }
    ul { margin: 0 0 14px; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; }
    li { position: relative; padding-left: 16px; }
    li::before { content: ""; position: absolute; left: 2px; top: 7px; width: 6px; height: 6px; border-radius: 50%; background: #1a9bd7; }
    li b { font-weight: 600; display: block; }
    li span { color: #8a9693; font-size: 12px; }
    .a { display: flex; gap: 8px; }
    button { font: inherit; border: 0; border-radius: 9px; padding: 7px 14px; cursor: pointer; background: #1f2928; color: #e8eceb; }
    button:hover { background: #2a3534; }
    button.p { background: #0079a8; color: #fff; }
    button.p:hover { background: #0a8dc0; }
    button:focus-visible { outline: 2px solid #1a9bd7; outline-offset: 2px; }
  `;
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  RZ.define({
    id: "updates",
    setup(ctx) {
      if (!ctx.settings.page) return;
      let host = null, stopped = false;
      const close = () => { if (host) host.remove(); host = null; };
      ctx.cleanup(() => { stopped = true; close(); });

      function card(title, items, buttons) {
        close();
        host = el("div");
        host.dataset.rzUpdate = "";
        const root = host.attachShadow({ mode: "open" });
        const c = el("div", "c"), h = el("div", "h"), ul = el("ul"), a = el("div", "a");
        c.setAttribute("role", "status");
        // знак рисуем здесь: файл иконки пришлось бы открывать для чтения всем сайтам
        h.innerHTML = '<svg viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="8" fill="#0079a8"/><path d="M9 8.5l8 5.5-8 5.5z" fill="#fff"/><path d="M19.5 8.5v11" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>';
        h.append(el("b", null, title));
        for (const n of items) {
          const li = el("li");
          li.append(el("b", null, n.t));
          if (n.d) li.append(el("span", null, n.d));
          ul.append(li);
        }
        for (const b of buttons) {
          const x = el("button", b.primary ? "p" : "", b.label);
          x.addEventListener("click", () => { b.act(); close(); });
          a.append(x);
        }
        c.append(h);
        if (items.length) c.append(ul);
        c.append(a);
        root.append(el("style", null, CSS), c);
        document.body.append(host);
      }

      async function look() {
        const r = await ctx.bg("update-state");
        if (!r || stopped || !document.body) return;
        if (r.news) {
          const items = (globalThis.RZ_NEWS || {})[r.news] || [];
          return card(T("Rezka Tools обновлён до {v}", { v: r.news }), items.map((n) => ({ t: T(n.t), d: n.d && T(n.d) })), [
            { label: T("Понятно"), primary: true, act: () => ctx.bg("news-seen") },
          ]);
        }
        const u = r.update;
        if (!u || u.dismissed) return;
        const dismiss = () => ctx.bg("update-dismiss", { v: u.v });
        card(T("Вышла новая версия — {v}", { v: u.v }), ((u.notes || {})[I18N.lang()] || []).slice(0, 4), [
          { label: T("Скачать"), primary: true, act: () => { window.open(u.url, "_blank", "noopener"); dismiss(); } },
          { label: T("Позже"), act: dismiss },
        ]);
      }
      ctx.timeout(look, 2500);
    },
  });
})();
