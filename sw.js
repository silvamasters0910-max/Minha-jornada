importScripts(
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"
);
importScripts(
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js"
);

const firebaseConfig = {
  apiKey: "AIzaSyC8FYUER0P2aGvXk1Vo6NstlU3tf5x3e5k",
  authDomain: "minha-jornada-7beb1.firebaseapp.com",
  projectId: "minha-jornada-7beb1",
  storageBucket: "minha-jornada-7beb1.firebasestorage.app",
  messagingSenderId: "562176346895",
  appId: "1:562176346895:web:22025613609424deac0c7a"
};

firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();

messaging.onBackgroundMessage(payload => {
  const title = payload.notification?.title || "Minha Jornada";
  const options = {
    body: payload.notification?.body ||
      "Está próximo o horário de conclusão da sua jornada.",
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    tag: "minha-jornada-alerta",
    renotify: false,
    data: {
      url: "https://silvamasters0910-max.github.io/Minha-jornada/"
    }
  };

  return self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", event => {
  event.notification.close();

  const url = event.notification.data?.url ||
    "https://silvamasters0910-max.github.io/Minha-jornada/";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true })
      .then(list => {
        for (const client of list) {
          if ("focus" in client) return client.focus();
        }
        return clients.openWindow(url);
      })
  );
});

const CACHE = "minha-jornada-v3";
const FILES = ["./", "./index.html", "./manifest.webmanifest"];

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
        keys.filter(key => key !== CACHE)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  event.respondWith(
    caches.match(event.request).then(cached =>
      cached || fetch(event.request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache =>
            cache.put(event.request, copy)
          );
        }
        return response;
      })
    )
  );
});
