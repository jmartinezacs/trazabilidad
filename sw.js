// Service worker de Trazabilidad de materia prima · Pet's Table
// Habilita la instalación como app. No guarda caché ni funciona sin conexión: los registros siempre
// se leen y guardan en el servidor. Todo es relativo a su alcance: / cuando la app está sola y
// /trazabilidad/ dentro del Portal Pet's Table (allí trabaja el service worker del portal).
const enAlcance = (ruta) => new URL(String(ruta || '').replace(/^\//, ''), self.registration.scope).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* red directa */ });

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const destino = enAlcance(e.notification.data?.url || '');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
    for (const c of lista) {
      if (c.url.startsWith(self.registration.scope)) { c.navigate?.(destino); return c.focus(); }
    }
    return self.clients.openWindow(destino);
  }));
});
