// Модуль «Без рекламы», баннеры. Мир страницы, document_start: фон регистрирует файл через chrome.scripting
// (rezka/bg/modules/ads.js), поэтому он успевает раньше скриптов сайта.
//   1. Все баннеры rezka (фон сайта, колонка справа, полосы под плеером и внизу экрана) показывает один загрузчик —
//      глобальный AMSP с методом loadAsset(). Занимаем это имя пустышкой: загрузчик сайта её не перезапишет.
//   2. Снимаем с body классы брендирования — сайт сам возвращает обычные отступы и шапку.
//   3. Прячем опустевшие места под баннеры.
(function () {
  "use strict";
  if (!/(^|\.)(hd)?rezka[a-z0-9-]*\./i.test(location.hostname) || window.__rzAdsBanners) return;
  window.__rzAdsBanners = 1;

  const noop = function () {};
  const stub = new Proxy({}, { get: (t, k) => (typeof k === "symbol" ? undefined : noop), set: () => true });
  try {
    Object.defineProperty(window, "AMSP", { get: () => stub, set: noop, configurable: false });
  } catch {}

  const HIDE = "data-rz-ad";
  const css = document.createElement("style");
  css.textContent = `[${HIDE}], .ad-branding, .active-brand-link, div[id^="bn_"] { display: none !important; }`;
  (document.head || document.documentElement).append(css);

  const BRAND = ["active-brand", "has-brand"];
  function unbrand() {
    const b = document.body;
    if (b && BRAND.some((c) => b.classList.contains(c))) b.classList.remove(...BRAND);
  }

  // Место под баннер — либо блок, где лежит только вызов загрузчика (ни текста, ни картинок, ни полей),
  // либо пустой <div> с заданной высотой прямо перед этим вызовом. Прямо в body пустые блоки служебные — их не трогаем.
  function hideSlot(script) {
    const p = script.parentElement;
    if (!p || p === document.body || p === document.head || p.hasAttribute(HIDE)) return;
    for (let e = script.previousElementSibling; e && e.tagName === "DIV" && !e.className && !e.firstElementChild && !e.textContent.trim(); e = e.previousElementSibling) {
      if (e.style.height) e.setAttribute(HIDE, "");
    }
    if (p.querySelector("img, iframe, video, input, button, a, ul, table, #player")) return;
    for (const n of p.childNodes) {
      if (n.nodeType === 3 ? n.data.trim() : n.nodeType === 1 && !/^(SCRIPT|STYLE)$/.test(n.tagName) && n.textContent.trim()) return;
    }
    p.setAttribute(HIDE, "");
  }
  function scan() {
    unbrand();
    for (const s of document.querySelectorAll("script:not([src])")) if (s.textContent.includes("AMSP.loadAsset")) hideSlot(s);
  }

  const mo = new MutationObserver(scan);
  mo.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", () => {
    mo.disconnect();
    scan();
    if (document.body) new MutationObserver(unbrand).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  });
})();
