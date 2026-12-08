/* Offline support: keeps the app shell and the recitation files on the device, so the site opens
   and plays with no connection. The page (offline.js) asks for a surah to be kept; everything
   else the worker sees going past is kept on the way through. */

const VERSION = 'ad-shell-v3';
const SHELL = VERSION;
const AUDIO = 'ad-audio';

const SHELL_FILES = [
  './index.html',
  './main.js',
  './main.css',
  './offline.js',
  './quran.csv',
  './asma.csv',
  './hadith.csv',
  './adhkar.csv',
  './hero.jpg',
  './site.webmanifest',
  './favicon.ico',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './404.html',
  './CN7RSYWP.woff2',
  './DCUCO6EG.woff2',
  './E34RMFMI.woff2',
  './EDUFJISK.woff2',
  './ESVYJHOG.woff2',
  './KZYIEKM3.woff2',
  './PQNVRRKH.otf',
  './RK4X2PXO.woff2',
  './WM77GZQE.ttf',
];

const AUDIO_HOSTS = ['everyayah.com', 'cdn.mp3quran.net', 'archive.org'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await Promise.all(SHELL_FILES.map((file) => cache.add(new Request(file, { cache: 'reload' })).catch(() => undefined)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name !== SHELL && name !== AUDIO).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

function isAudio(url) {
  if (/\.mp3$/i.test(url.pathname)) return true;
  return AUDIO_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith('.' + host));
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate') {
      event.respondWith(navigate(request));
      return;
    }
    event.respondWith(asset(request));
    return;
  }

  if (isAudio(url)) {
    event.respondWith(audio(request));
  }
});

async function navigate(request) {
  const cache = await caches.open(SHELL);
  const cached = (await cache.match('./index.html')) || (await cache.match('./'));
  const network = fetch(request).then((response) => {
    if (response && response.ok) cache.put('./index.html', response.clone());
    return response;
  }).catch(() => null);
  if (cached) {
    // The copy on the device answers at once; a fresh copy is fetched behind it for the next visit.
    network.catch(() => undefined);
    return cached;
  }
  const fresh = await network;
  return fresh || new Response('', { status: 503, statusText: 'Offline' });
}

async function asset(request) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  try {
    const response = await fetch(request);
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

async function audio(request) {
  const cache = await caches.open(AUDIO);
  const hit = await cache.match(request.url);
  if (hit) return withRange(hit, request);
  // A streaming player asking for a byte range of something not kept here goes straight to the network.
  if (request.headers.get('range')) return fetch(request);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type !== 'opaque') {
      await cache.put(request.url, response.clone());
    }
    return response;
  } catch (error) {
    const again = await cache.match(request.url);
    if (again) return withRange(again, request);
    throw error;
  }
}

async function withRange(cached, request) {
  const range = request.headers.get('range');
  if (!range) return cached;
  const total = Number(cached.headers.get('content-length') || 0);
  const match = /bytes=(\d*)-(\d*)/.exec(range);
  if (!total || !match) return cached;
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
  if (!(end >= start)) return cached;
  const blob = await cached.blob();
  const slice = blob.slice(start, end + 1, blob.type || 'audio/mpeg');
  return new Response(slice, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': slice.type || 'audio/mpeg',
      'Content-Length': String(slice.size),
      'Content-Range': 'bytes ' + start + '-' + end + '/' + total,
      'Accept-Ranges': 'bytes',
    },
  });
}

let held = false;

async function keepSurah(data, client) {
  const cache = await caches.open(AUDIO);
  const queue = (data.urls || []).slice();
  const total = queue.length;
  let done = 0;
  let bytes = 0;
  let last = 0;
  let outOfSpace = false;

  const report = (force) => {
    const now = Date.now();
    if (!client) return;
    if (!force && now - last < 400) return;
    last = now;
    try {
      client.postMessage({ type: 'progress', id: data.id, key: data.key, done, total, bytes });
    } catch (error) {
      // the page went away; the work carries on
    }
  };

  const worker = async () => {
    while (queue.length) {
      // While a surah is playing on the page, the background job stands still.
      while (held && queue.length) await new Promise((resolve) => setTimeout(resolve, 600));
      if (!queue.length) break;
      const url = queue.shift();
      try {
        const hit = await cache.match(url);
        if (hit) {
          bytes += Number(hit.headers.get('content-length') || 0);
        } else {
          const response = await fetch(url, { cache: 'no-store', credentials: 'omit' });
          if (!response.ok) throw new Error(String(response.status));
          await cache.put(url, response.clone());
          bytes += Number(response.headers.get('content-length') || 0);
        }
      } catch (error) {
        // A full device ends the job cleanly; anything else leaves the surah incomplete and the count shows it.
        if (error && (error.name === 'QuotaExceededError' || /quota/i.test(String(error.message || '')))) {
          outOfSpace = true;
          queue.length = 0;
        }
      }
      done += 1;
      report(false);
    }
  };

  await Promise.all([worker(), worker(), worker()]);
  report(true);
  if (client) {
    try {
      client.postMessage({ type: 'done', id: data.id, key: data.key, done, total, bytes, outOfSpace });
    } catch (error) {
      // nothing left to tell
    }
  }
}

async function inventory() {
  const cache = await caches.open(AUDIO);
  const keys = await cache.keys();
  const items = [];
  for (const request of keys) {
    const response = await cache.match(request);
    if (!response) continue;
    let bytes = Number(response.headers.get('content-length') || 0);
    if (!bytes) {
      try {
        bytes = (await response.blob()).size;
      } catch (error) {
        bytes = 0;
      }
    }
    items.push({ url: request.url, bytes });
  }
  return items;
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  const client = event.source;
  if (data.type === 'keep') {
    event.waitUntil(keepSurah(data, client));
    return;
  }
  if (data.type === 'hold') {
    held = Boolean(data.on);
    return;
  }
  if (data.type === 'stats') {
    event.waitUntil(inventory().then((items) => {
      if (client) client.postMessage({ type: 'stats', id: data.id, items });
    }));
    return;
  }
  if (data.type === 'drop') {
    event.waitUntil((async () => {
      const cache = await caches.open(AUDIO);
      for (const url of data.urls || []) await cache.delete(url);
      if (client) client.postMessage({ type: 'dropped', id: data.id, key: data.key });
    })());
  }
});
