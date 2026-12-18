// Приветствие и обучение во всплывающем окне: 4 шага. Открывается само при первом запуске, потом — по ссылке «Обучение».
// Шаг запоминается: окно закрывается, когда человек уходит на сайт базы за ключом, и должно открыться на том же месте.
(function (g) {
  "use strict";
  const K = g.RZ_SHARED.KEYS.onboard, T = g.RZ_I18N.t;
  const el = (tag, cls, ...kids) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.append(...kids.filter((k) => k != null));
    return e;
  };
  const kbd = (t) => el("kbd", null, t);
  // «нажмите {a} или {b}» с элементами вместо {…}
  const rich = (s, map) => s.split(/(\{\w+\})/).map((p) => (/^\{\w+\}$/.test(p) ? map[p.slice(1, -1)] : p));
  const ICON = {
    skip: '<path d="M5 5l9 7-9 7z"/><path d="M18 5v14"/>',
    bar: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 15h11"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
    key: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M12 10h.01M17 10h.01M8 14h8"/>',
    mark: '<path d="M7 4h10v16l-5-4-5 4z"/>',
  };
  function line(icon, title, ...text) {
    const i = el("span", "w-i");
    i.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICON[icon] + "</svg>";
    return el("div", "w-line", i, el("div", null, el("b", null, title), el("span", null, ...text)));
  }
  // плеер в миниатюре: кнопка пропуска и цветные отметки на полосе
  function mock() {
    const bar = el("div", "w-bar");
    for (const [l, w, c] of [[0, 5, "recap"], [12, 9, "intro"], [91, 9, "outro"]]) {
      const s = el("i");
      Object.assign(s.style, { left: l + "%", width: w + "%", background: "var(--c-" + c + ")" });
      bar.append(s);
    }
    return el("div", "w-mock", el("span", "w-skip", T("Пропустить заставку"), " ", kbd("Enter")), bar);
  }

  const STEPS = [
    () => {
      const img = el("img", "w-logo");
      img.src = "/icons/128.png";
      img.alt = "";
      return [
        el("div", "w-hero", img, el("h1", null, T("Привет! Это Rezka Tools")), el("p", null, T("Смотреть сериалы на rezka станет удобнее. Настраивать ничего не нужно."))),
        line("skip", T("Пропуск лишнего"), T("Заставки, пересказы и титры — одной кнопкой.")),
        line("bar", T("Прогресс серий"), T("На кнопках серий видно, что досмотрено и где вы остановились.")),
        line("moon", T("Удобства в плеере"), T("Таймер сна, ровная громкость, яркость и контраст.")),
      ];
    },
    () => [
      el("h1", null, T("Как пользоваться")),
      mock(),
      line("key", T("Клавиши"), ...rich(T("{e} или {s} — пропустить, {n} — следующая серия, {b} — скорость."), { e: kbd("Enter"), s: kbd("S"), n: kbd("N"), b: kbd("[ ]") })),
      line("gear", T("Шестерёнка плеера"), T("Таймер сна, громкость, картинка и свои отметки — внизу меню.")),
      line("mark", T("Нет кнопки пропуска?"), T("Отметьте начало и конец заставки сами: шестерёнка → «Мои отметки».")),
    ],
    () => {
      const box = el("div");
      g.RZ_ACCOUNTS.mount(box);
      return [
        el("h1", null, T("Помогите другим пропускать заставки")),
        el("p", null, T("Таймкоды в IntroDB и SkipDB собирают сами зрители. Подключите базу, и ваши отметки помогут всем, кто смотрит ту же серию.")),
        box,
        el("p", "w-note", T("Отправка — только по вашей кнопке. Уходят IMDb ID, серия, время отрезка и длина видео, больше ничего. Это можно пропустить и сделать позже.")),
      ];
    },
    () => [
      el("div", "w-hero", (() => { const c = el("div", "w-done"); c.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17.5 19.5 7"/></svg>'; return c; })(),
        el("h1", null, T("Готово — приятного просмотра!")), el("p", null, T("Откройте серию на rezka и запустите видео: кнопка пропуска появится сама."))),
      line("skip", T("Это окно"), T("Таймкоды текущей серии, сдвиг для озвучки и быстрые настройки.")),
      line("gear", T("Всё остальное"), T("Кнопка «Модули» внизу окна: там включается и выключается каждая функция.")),
    ],
  ];

  // box — куда рисовать; done() — закончили или пропустили
  function open(box, step, done) {
    let n = Math.max(0, Math.min(STEPS.length - 1, step || 0));
    const save = (o) => chrome.storage.local.set({ [K]: o });
    const finish = () => { save({ done: true }); box.replaceChildren(); done(); };
    async function go(i) {
      n = i;
      save({ done: false, step: n });
      draw();
    }
    function draw() {
      const last = n === STEPS.length - 1;
      const btn = (t, cls, act) => { const b = el("button", cls, t); b.type = "button"; b.addEventListener("click", act); return b; };
      const dots = el("div", "w-dots", ...STEPS.map((_, i) => el("i", i === n ? "on" : "")));
      dots.setAttribute("aria-label", T("Шаг {a} из {b}", { a: n + 1, b: STEPS.length }));
      dots.setAttribute("role", "img");
      const next = btn(last ? T("Начать") : n === 0 ? T("Показать, как это работает") : T("Дальше"), "w-next", () => (last ? finish() : go(n + 1)));
      box.replaceChildren(
        el("div", "w-body", ...STEPS[n]()),
        el("div", "w-foot", dots, el("div", "w-btns", n === 0 ? btn(T("Пропустить"), "w-back", finish) : btn(T("Назад"), "w-back", () => go(n - 1)), next))
      );
      if (n === 2) {
        // без подключённой базы шаг честно называется «пропустить»
        const label = async () => { const a = await g.RZ_ACCOUNTS.load(); if (n === 2) next.textContent = Object.keys(a).length ? T("Дальше") : T("Пока пропустить"); };
        label();
        box._rzLabel = label;
      }
    }
    chrome.storage.onChanged.addListener((ch, area) => area === "local" && ch[g.RZ_SHARED.KEYS.accounts] && n === 2 && box._rzLabel && box._rzLabel());
    draw();
  }
  g.RZ_WELCOME = { open };
})(globalThis);
