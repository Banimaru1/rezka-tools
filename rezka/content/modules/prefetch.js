// Модуль «Параллельная предзагрузка»: включает движок rezka/page/prefetch.js и пишет его итоги в журнал.
// Шлёт на шину prefetch:stat (раз в 10 с, пока что-то качается).
RZ.define({
  id: "prefetch",
  setup(ctx) {
    const send = (d) => window.postMessage({ __rz: "cmd", t: "prefetch", d }, location.origin);
    const on = () => send({ enabled: true, ahead: ctx.settings.ahead });

    on();
    ctx.on("page:ready", on); // скрипт страницы внедрился позже модуля
    ctx.on("page:pf", (d) => ctx.log("pf", d));
    ctx.on("page:pf-stat", (d) => {
      ctx.log("pf-stat", d);
      ctx.emit("prefetch:stat", d);
    });

    return () => send({ enabled: false });
  },
});
