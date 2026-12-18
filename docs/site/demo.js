// Модель плеера на странице проекта: показывает отметки, кнопку пропуска и переход к следующей серии.
(function () {
  "use strict";
  const P = document.querySelector(".player");
  if (!P) return;
  const T = JSON.parse(document.getElementById("demo-text").textContent);
  const LEN = 2580; // 43:00
  const SEG = [
    { k: "recap", a: 0, b: 150 },
    { k: "intro", a: 330, b: 500 },
    { k: "outro", a: 2290, b: 2460 },
    { k: "preview", a: 2460, b: 2580 },
  ];
  const WAIT = 8; // отсчёт до следующей серии, секунд
  const q = (s) => P.querySelector(s);
  const track = q(".track"), fill = q(".fill"), knob = q(".knob"), time = q(".time");
  const skip = q(".skip"), label = q(".skip span"), title = q(".title b"), ep = q(".ep"), toggle = q(".toggle");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let t = 330, n = 4, left = WAIT, run = false, want = !calm, seen = false, last = 0;

  for (const s of SEG) {
    const e = document.createElement("i");
    e.className = "seg";
    e.style.cssText = `left:${(s.a / LEN) * 100}%;width:${((s.b - s.a) / LEN) * 100}%;--c:var(--${s.k})`;
    track.insertBefore(e, knob);
  }
  const mm = (x) => Math.floor(x / 60) + ":" + String(Math.floor(x % 60)).padStart(2, "0");
  const at = () => SEG.find((s) => t >= s.a && t < s.b);
  const isEnd = (s) => !!s && (s.k === "outro" || s.k === "preview");

  function draw() {
    const s = at();
    fill.style.width = knob.style.left = (t / LEN) * 100 + "%";
    time.textContent = mm(t);
    track.setAttribute("aria-valuenow", Math.round(t));
    track.setAttribute("aria-valuetext", mm(t) + (s ? ", " + T.name[s.k] : ""));
    ep.textContent = T.ep.replace("{n}", n);
    skip.hidden = !s;
    if (!s) return void delete P.dataset.seg;
    P.dataset.seg = s.k;
    title.textContent = T.title[s.k];
    skip.style.setProperty("--c", `var(--${s.k})`);
    const txt = isEnd(s) ? T.next.replace("{n}", Math.max(1, Math.ceil(left))) : T.skip[s.k];
    if (label.textContent !== txt) label.textContent = txt;
  }
  function seek(x) {
    t = Math.min(LEN - 1, Math.max(0, x));
    left = WAIT;
    draw();
  }
  function nextEp() {
    n = n >= 9 ? 4 : n + 1;
    seek(0);
  }
  function act() {
    const s = at();
    if (s) isEnd(s) ? nextEp() : seek(s.b);
  }
  function tick(now) {
    if (!run) return;
    const dt = Math.min(0.1, (now - last) / 1000), s = at();
    last = now;
    // внутри отрезка — неспешно, чтобы успеть нажать; сама серия пролетает
    t = Math.min(LEN - 1, t + dt * (s ? 30 : 270));
    if (isEnd(s)) left -= dt;
    if (left <= 0) nextEp();
    else draw();
    requestAnimationFrame(tick);
  }
  function sync() {
    const go = want && seen && !document.hidden;
    toggle.setAttribute("aria-label", want ? T.pause : T.play);
    if (go === run) return;
    run = go;
    P.classList.toggle("run", run);
    if (run) {
      last = performance.now();
      requestAnimationFrame(tick);
    }
  }

  toggle.addEventListener("click", () => {
    want = !want;
    sync();
  });
  skip.addEventListener("click", act);
  const seekTo = (x) => {
    const r = track.getBoundingClientRect();
    seek(((x - r.left) / r.width) * LEN);
  };
  track.addEventListener("pointerdown", (e) => {
    track.setPointerCapture(e.pointerId);
    seekTo(e.clientX);
  });
  track.addEventListener("pointermove", (e) => track.hasPointerCapture(e.pointerId) && seekTo(e.clientX));
  track.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: -60, ArrowRight: 60 }[e.key];
    if (!d) return;
    e.preventDefault();
    seek(t + d);
  });
  // Enter — как в расширении: только когда кнопка видна и фокус не на другом элементе
  document.addEventListener("keydown", (e) => {
    const a = document.activeElement;
    if (e.key !== "Enter" || !seen || skip.hidden || (a && a !== document.body && a !== track)) return;
    e.preventDefault();
    act();
  });
  document.addEventListener("visibilitychange", sync);
  new IntersectionObserver((x) => {
    seen = x[x.length - 1].isIntersecting;
    sync();
  }, { threshold: 0.35 }).observe(P);
  sync();
  draw();
})();
