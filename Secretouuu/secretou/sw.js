const VERSAO = 'secretou-v5';
const ARQUIVOS = ['./', 'index.html', 'estilo.css', 'app.js', 'sorteio.mjs', 'manifest.webmanifest', 'icones/icon-192.png', 'icones/icon-512.png'];

self.addEventListener('install', function(evento) {
  evento.waitUntil(caches.open(VERSAO).then(function(cache) {
    return cache.addAll(ARQUIVOS);
  }));
  self.skipWaiting();
});

self.addEventListener('activate', function(evento) {
  evento.waitUntil(
    caches.keys().then(function(nomes) {
      return Promise.all(nomes.filter(function(n) { return n.startsWith('secretou-') && n !== VERSAO; }).map(function(n) { return caches.delete(n); }));
    }).then(function() { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(evento) {
  var pedido = evento.request;
  if (pedido.method !== 'GET' || new URL(pedido.url).origin !== location.origin) return;
  evento.respondWith(
    fetch(pedido).then(function(resposta) {
      if (resposta.ok) {
        var copia = resposta.clone();
        evento.waitUntil(caches.open(VERSAO).then(function(cache) { return cache.put(pedido, copia); }));
      }
      return resposta;
    }).catch(function() {
      return caches.match(pedido).then(function(guardado) {
        return guardado || (pedido.mode === 'navigate' ? caches.match('index.html') : Response.error());
      });
    })
  );
});
