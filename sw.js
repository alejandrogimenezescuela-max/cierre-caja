'use strict';
// Service worker: guarda la app en el celular para que abra sin internet.
// Cuando cambies algún archivo, subí el número de VERSION para que todos reciban la actualización.

const VERSION = 'cierre-caja-v2';
const ARCHIVOS = [
  './',
  'index.html',
  'estilos.css',
  'logica.js',
  'ticket.js',
  'factura.js',
  'app.js',
  'facturero.js',
  'manifest.webmanifest',
  'iconos/icono-192.png',
  'iconos/icono-512.png',
  'iconos/apple-touch-icon.png',
];

self.addEventListener('install', evento => {
  evento.waitUntil(caches.open(VERSION).then(cache => cache.addAll(ARCHIVOS)));
  self.skipWaiting();
});

self.addEventListener('activate', evento => {
  evento.waitUntil(
    caches.keys()
      .then(claves => Promise.all(claves.filter(c => c !== VERSION).map(c => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

// Primero intenta internet (para tener lo último); si no hay, usa lo guardado.
self.addEventListener('fetch', evento => {
  if (evento.request.method !== 'GET') return;
  evento.respondWith(
    fetch(evento.request)
      .then(respuesta => {
        const copia = respuesta.clone();
        caches.open(VERSION).then(cache => cache.put(evento.request, copia));
        return respuesta;
      })
      .catch(() => caches.match(evento.request, { ignoreSearch: true })
        .then(r => r || caches.match('index.html')))
  );
});
