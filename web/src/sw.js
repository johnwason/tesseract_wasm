// Service worker with two jobs:
//  1. Serve the documents the three.js viewer client polls for (scene, trajectory, markers) from a cache
//     that the page fills with the wasm module's output, in place of the viewer's C++ server.
//  2. Add the cross-origin isolation headers (COOP/COEP) that WebAssembly threads need, for hosts such as
//     GitHub Pages that cannot set response headers. Same-origin responses only; the site has no
//     cross-origin requests.
const CACHE = 'tesseract-viewer-state';
const SERVED = ['tesseract_scene.gltf', 'tesseract_trajectory.json', 'tesseract_markers.json'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

function isolated(response) {
  if (response.status === 0) return response; // opaque
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  const noBody = [101, 204, 205, 304].includes(response.status);
  return new Response(noBody ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function viewerDocument(request, name) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(name, { ignoreMethod: true, ignoreSearch: true });
  if (!hit) return new Response('', { status: 404 });
  if (request.method === 'HEAD') return new Response(null, { status: 200, headers: hit.headers });
  return hit;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

  const name = url.pathname.split('/').pop();
  if (SERVED.includes(name)) {
    event.respondWith(viewerDocument(request, name).then(isolated));
    return;
  }
  event.respondWith(fetch(request).then(isolated));
});
