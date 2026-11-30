/* ============================================================
   Service Worker — офлайн-кэш
   ------------------------------------------------------------
   Стратегия: cache-first для статики и аудио.
   При первом визите всё складывается в кэш; дальше приложение
   работает без интернета.
   При обновлении файлов — поднимите версию CACHE_VERSION.
   ============================================================ */

const CACHE_VERSION = "v1";
const CACHE_NAME = "driver-assistant-" + CACHE_VERSION;

// Что кэшируем сразу при установке
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./audio-config.js",
  "./manifest.json",
  "./audio/start.mp3",
  "./audio/soon.mp3",
  "./audio/end.mp3",
  "./audio/test.mp3",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png"
];

// Установка: складываем всё в кэш
self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      // addAll падает, если хоть один файл недоступен.
      // Кэшируем по одному, чтобы отсутствие иконки не ломало всё.
      return Promise.all(
        PRECACHE_URLS.map(function (url) {
          return cache.add(url).catch(function (err) {
            console.warn("Не удалось закэшировать:", url, err);
          });
        })
      );
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

// Активация: удаляем старые кэши
self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

// Запросы: cache-first, при промахе — сеть и кладём в кэш
self.addEventListener("fetch", function (event) {
  // Кэшируем только GET
  if (event.request.method !== "GET") return;

  event.respondWith(
    caches.match(event.request).then(function (cached) {
      if (cached) return cached;

      return fetch(event.request).then(function (response) {
        // Не кэшируем ответы с ошибкой и сторонние запросы
        if (!response || response.status !== 200 || response.type === "opaque") {
          return response;
        }
        const responseClone = response.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(event.request, responseClone);
        });
        return response;
      }).catch(function () {
        // Офлайн и нет в кэше — для навигации отдаём index.html
        if (event.request.mode === "navigate") {
          return caches.match("./index.html");
        }
        // Иначе — ничего не поделать
        return new Response("", { status: 504, statusText: "Offline" });
      });
    })
  );
});