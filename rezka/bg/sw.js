// Точка входа service worker'а. Новый фоновый модуль — ещё одна строка в importScripts.
importScripts(
  "/rezka/shared/registry.js",
  "/rezka/shared/db.js",
  "/rezka/bg/core.js",
  "/rezka/bg/modules/netlog.js",
  "/rezka/bg/modules/skip.js",
  "/rezka/bg/modules/share.js",
  "/rezka/bg/modules/updates.js",
  "/rezka/bg/modules/ads.js",
  "/rezka/bg/modules/follow.js",
  "/rezka/bg/modules/sync.js"
);
