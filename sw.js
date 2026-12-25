/* Service worker do Financeiro: permite instalar como app e abrir mesmo sem internet.
   A página vem sempre da rede quando há conexão (o app tem o próprio aviso de versão nova);
   a cópia guardada só é usada offline. Dados (Supabase) e bibliotecas externas não passam por aqui. */
const CACHE = "financeiro-v2";
const COMPART = "financeiro-compartilhado"; // arquivos vindos do "Compartilhar" do Android (o app lê e apaga)
const BASE = ["./", "./index.html", "./manifest.webmanifest", "./icones/icone-192.png", "./icones/icone-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== COMPART).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  // "Compartilhar" do Android (share_target do manifesto): guarda os arquivos e abre o app, que importa sozinho
  if (req.method === "POST" && url.origin === self.location.origin && url.searchParams.has("compartilhar")) {
    e.respondWith((async () => {
      try {
        const form = await req.formData(), cache = await caches.open(COMPART);
        const arqs = form.getAll("arquivos").filter(f => f && typeof f === "object" && "size" in f);
        let i = 0;
        for (const f of arqs) {
          await cache.put("./compartilhado/" + Date.now() + "-" + (i++), new Response(f, { headers: {
            "content-type": f.type || "application/octet-stream", "x-nome": encodeURIComponent(f.name || "arquivo") } }));
        }
      } catch (err) {}
      return Response.redirect(new URL("./?compartilhado=1", self.registration.scope).href, 303);
    })());
    return;
  }
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(r => {
      const copia = r.clone(); caches.open(CACHE).then(c => c.put("./index.html", copia)); return r;
    }).catch(() => caches.match("./index.html")));
    return;
  }
  if (url.pathname.includes("/icones/") || url.pathname.endsWith(".webmanifest")) {
    e.respondWith(caches.match(req).then(r => r || fetch(req)));
  }
});
