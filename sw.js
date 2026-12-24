
"use strict";

/* Firebase Cloud Messaging */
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

/* Cache atualizado para forçar a renovação dos arquivos */
const CACHE = "minha-jornada-v5";

const FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest"
];

/* Instalação */
self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(async cache => {
        await Promise.allSettled(
          FILES.map(file => cache.add(file))
        );
      })
      .then(() => self.skipWaiting())
  );
});

/* Ativação e limpeza somente dos caches desta aplicação */
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key =>
            key.startsWith("minha-jornada-") &&
            key !== CACHE
          )
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

/* Atualização de páginas e arquivos */
self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  /* Não interceptar outros domínios */
  if (url.origin !== self.location.origin) return;

  const isPage =
    request.mode === "navigate" ||
    request.destination === "document" ||
    url.pathname.endsWith("/index.html");

  /*
    HTML: primeiro tenta buscar a versão atualizada.
    Se estiver sem internet, utiliza o cache.
  */
  if (isPage) {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response && response.ok) {
            const copia = response.clone();

            caches.open(CACHE)
              .then(cache => cache.put(request, copia))
              .catch(erro => {
                console.error("Erro ao atualizar cache:", erro);
              });
          }

          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          return await cache.match(request) ||
            await cache.match("./index.html") ||
            new Response(
              "Você está sem conexão. Conecte-se à internet e tente novamente.",
              {
                status: 503,
                headers: {
                  "Content-Type": "text/plain; charset=utf-8"
                }
              }
            );
        })
    );

    return;
  }

  /*
    Arquivos estáticos: cache primeiro.
    Caso não existam no cache, busca na rede.
  */
  event.respondWith(
    caches.match(request)
      .then(cached => {
        if (cached) return cached;

        return fetch(request).then(response => {
          if (response && response.ok) {
            const copia = response.clone();

            caches.open(CACHE)
              .then(cache => cache.put(request, copia))
              .catch(erro => {
                console.error("Erro ao armazenar arquivo:", erro);
              });
          }

          return response;
        });
      })
  );
});

/* Notificações recebidas com o aplicativo em segundo plano */
messaging.onBackgroundMessage(payload => {
  const dados = payload.data || {};

  const titulo =
    dados.title ||
    payload.notification?.title ||
    "Minha Jornada";

  const corpo =
    dados.body ||
    payload.notification?.body ||
    "Faltam 10 minutos para completar sua jornada.";

  const tag =
    dados.tag ||
    "minha-jornada-aviso";

  const destino = dados.url || "./";

  self.registration.showNotification(titulo, {
    body: corpo,
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    tag,
    renotify: false,
    data: {
      url: destino
    }
  });
});

/* Clique na notificação */
self.addEventListener("notificationclick", event => {
  event.notification.close();

  event.waitUntil(
    (async () => {
      const destinoInformado =
        event.notification.data?.url || "./";

      let destino;

      try {
        destino = new URL(
          destinoInformado,
          self.registration.scope
        );

        /* Impede abertura de endereços externos */
        if (destino.origin !== self.location.origin) {
          destino = new URL("./", self.registration.scope);
        }
      } catch {
        destino = new URL("./", self.registration.scope);
      }

      const janelas = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true
      });

      for (const janela of janelas) {
        if (janela.url.startsWith(self.location.origin)) {
          if ("navigate" in janela) {
            await janela.navigate(destino.href);
          }

          return janela.focus();
        }
      }

      return self.clients.openWindow(destino.href);
    })()
  );
});
