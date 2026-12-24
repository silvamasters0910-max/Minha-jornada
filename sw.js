
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyC8FYUER0P2aGvXk1Vo6NstlU3tf5x3e5k",
  authDomain: "minha-jornada-7beb1.firebaseapp.com",
  projectId: "minha-jornada-7beb1",
  storageBucket: "minha-jornada-7beb1.firebasestorage.app",
  messagingSenderId: "562176346895",
  appId: "1:562176346895:web:22025613609424deac0c7a"
});

const messaging = firebase.messaging();
const CACHE = "minha-jornada-v4";
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./okr-plan.csv"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;

      return fetch(event.request).then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(event.request, copy));
        }
        return response;
      });
    })
  );
});

messaging.onBackgroundMessage(payload => {
  const title = payload.data?.title || "Minha Jornada";
  const body = payload.data?.body ||
    "Faltam 10 minutos para completar sua jornada.";

  self.registration.showNotification(title, {
    body,
    tag: payload.data?.tag || "minha-jornada-aviso",
    data: { url: "./" }
  });
});

self.addEventListener("notificationclick", event => {
  event.notification.close();

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true })
      .then(clientList => {
        for (const client of clientList) {
          if ("focus" in client) return client.focus();
        }
        return clients.openWindow("./");
      })
  );
});
