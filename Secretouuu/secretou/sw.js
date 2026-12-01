const VERSAO = 'secretou-v4';
const ARQUIVOS = ['./', 'index.html', 'estilo.css', 'app.js', 'manifest.webmanifest', 'icones/icon-192.png', 'icones/icon-512.png'];

self.addEventListener('install', function(evento) {
  evento.waitUntil(caches.open(VERSAO).then(function(cache) {
    return cache.addAll(ARQUIVOS);
  }));
  self.skipWaiting();
});

self.addEventListener('activate', function(evento) {
  evento.waitUntil(
    caches.keys().then(function(nomes) {
      return Promise.all(nomes.filter(function(n) { return n !== VERSAO; }).map(function(n) { return caches.delete(n); }));
    }).then(function() { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(evento) {
  var pedido = evento.request;
  if (pedido.method !== 'GET' || new URL(pedido.url).origin !== location.origin) return;
  evento.respondWith(
    fetch(pedido).then(function(resposta) {
      var copia = resposta.clone();
      caches.open(VERSAO).then(function(cache) { cache.put(pedido, copia); });
      return resposta;
    }).catch(function() {
      return caches.match(pedido).then(function(guardado) {
        return guardado || caches.match('index.html');
      });
    })
  );
});
