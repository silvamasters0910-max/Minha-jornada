"use strict";

importScripts(
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"
);
importScripts(
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js"
);

firebase.initializeApp({
  apiKey: "AIzaSyC8FYUER0P2aGvXk1Vo6NstlU3tf5x3e5k",
  authDomain: "minha-jornada-7beb1.firebaseapp.com",
  projectId: "minha-jornada-7beb1",
  storageBucket: "minha-jornada-7beb1.firebasestorage.app",
  messagingSenderId: "562176346895",
  appId: "1:562176346895:web:22025613609424deac0c7a"
});

const messaging = firebase.messaging();
const CACHE = "minha-jornada-v11";
const FILES = ["./", "./index.html", "./manifest.webmanifest"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(async cache => {
        await Promise.allSettled(FILES.map(file => cache.add(file)));
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith("minha-jornada-") && key !== CACHE)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isPage = request.mode === "navigate" ||
    request.destination === "document" ||
    url.pathname.endsWith("/index.html");

  if (isPage) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      } catch {
        const cache = await caches.open(CACHE);
        return await cache.match(request) ||
          await cache.match("./index.html") ||
          new Response(
            "Você está sem conexão. Conecte-se à internet e tente novamente.",
            {status: 503, headers: {"Content-Type": "text/plain; charset=utf-8"}}
          );
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  })());
});

// As mensagens do servidor são enviadas como data-only.
// O Service Worker é responsável por exibir o aviso quando o PWA está fechado.
messaging.onBackgroundMessage(payload => {
  const dados = payload?.data || {};
  const titulo = dados.title || "Minha Jornada";
  const corpo = dados.body || "Aviso de jornada.";

  return self.registration.showNotification(titulo, {
    body: corpo,
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    tag: dados.tag || "minha-jornada-aviso",
    renotify: dados.eventType === "alarm",
    // Android/Chrome usa o som padrão do canal; o PWA não pode impor
    // ringtone nem áudio contínuo como o despertador nativo.
    silent: false,
    vibrate: dados.eventType === "alarm"
      ? [500, 250, 500, 250, 900]
      : [250, 150, 250],
    requireInteraction: dados.eventType === "alarm",
    timestamp: Date.now(),
    data: {
      url: dados.url || "./",
      eventType: dados.eventType || "notification"
    }
  });
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    let destination;
    try {
      destination = new URL(
        event.notification.data?.url || "./",
        self.registration.scope
      );
      if (destination.origin !== self.location.origin) {
        destination = new URL("./", self.registration.scope);
      }
    } catch {
      destination = new URL("./", self.registration.scope);
    }

    const windows = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true
    });

    for (const client of windows) {
      if (client.url.startsWith(self.location.origin)) {
        if ("navigate" in client) await client.navigate(destination.href);
        return client.focus();
      }
    }

    return self.clients.openWindow(destination.href);
  })());
});
