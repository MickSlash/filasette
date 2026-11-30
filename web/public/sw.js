// Service worker minimo per il sito installabile (Android lo richiede per proporre "Installa app").
// Non mette in cache le pagine né i dati, così non si vedono mai versioni vecchie del sito:
// solo, senza connessione, una pagina che lo spiega invece dell'errore del browser.

const OFFLINE_HTML = `<!doctype html><html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Sei offline · Filasette</title>
<style>body{margin:0;min-height:100svh;display:grid;place-items:center;background:#0a0a0b;color:#fff;
font:16px/1.5 system-ui,-apple-system,sans-serif;text-align:center;padding:24px}
p{color:rgba(255,255,255,.6);margin:8px 0 24px}button{background:#fff;color:#0a0a0b;border:0;border-radius:12px;
padding:12px 20px;font-weight:600;font-size:15px}</style></head><body><div>
<h1 style="font-size:22px;margin:0">Sei offline</h1><p>Controlla la connessione e riprova.</p>
<button onclick="location.reload()">Riprova</button></div></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  // Solo le pagine: immagini, video e API passano direttamente
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(
      () => new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }),
    ),
  );
});
