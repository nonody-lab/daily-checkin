/*
 * 我要打卡 · PWA Service Worker
 *
 * 作用：
 *   1. 首次联网打开时，把整个应用缓存到手机本地。
 *   2. 之后没有网络时，从缓存打开同一份应用。
 *   3. 联网打开时优先取最新页面并更新缓存，下次离线仍可用。
 *
 * 以后修改了页面、图标，或重新部署了新版本，请把 CACHE_NAME 最后的 -1
 * 递增为 -2、-3……这样新 Service Worker 会建立新的缓存并清掉旧缓存。
 */
const CACHE_NAME = 'ywdk-pwa-v592-2';
const SCOPE = new URL('./', self.location.href).href;
const INDEX_URL = new URL('index.html', self.location.href).href;
const APP_SHELL = [
  SCOPE,
  INDEX_URL,
  new URL('manifest.webmanifest', self.location.href).href,
  new URL('icon-192.png', self.location.href).href,
  new URL('icon-512.png', self.location.href).href,
  new URL('icon-512-maskable.png', self.location.href).href,
  new URL('apple-touch-icon.png', self.location.href).href,
  new URL('favicon-32.png', self.location.href).href
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_SHELL.map(function (url) {
        return new Request(url, { cache: 'reload' });
      }));
    }).then(function () {
      // 激活新版本，不必让用户手动关闭所有窗口。
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf('ywdk-pwa-') === 0 && key !== CACHE_NAME) {
          return caches.delete(key);
        }
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
  } else {
    event.respondWith(cacheFirstAsset(request));
  }
});

/*
 * 页面：联网时取网络上的最新 index.html 并更新缓存；断网或网络超过 3.5 秒
 * 没有响应时，用上一次缓存的完整页面打开。应用是一个自包含的 HTML。
 */
async function networkFirstPage(request) {
  const cache = await caches.open(CACHE_NAME);
  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, 3500);

  try {
    const response = await fetch(request, { signal: controller.signal });
    clearTimeout(timer);
    if (response && response.ok) {
      try {
        await cache.put(INDEX_URL, response.clone());
      } catch (e) {
        /* 缓存写入失败不影响本次打开。 */
      }
      return response;
    }
    throw new Error('Bad HTTP status: ' + (response ? response.status : 'none'));
  } catch (e) {
    clearTimeout(timer);
    const cached =
      (await cache.match(INDEX_URL)) ||
      (await cache.match(request, { ignoreSearch: true })) ||
      (await cache.match(SCOPE));
    if (cached) return cached;
    return new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>我要打卡</title><body style="font-family:system-ui,sans-serif;padding:28px;line-height:1.8;color:#272b3a">' +
      '<h2>当前没有网络，应用还没有缓存</h2>' +
      '<p>请连接网络后再打开一次这个页面。成功打开一次后，以后断网也可以从桌面图标使用。</p></body>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

/* 图标、manifest 等小文件：优先读缓存，没有时再联网取。 */
async function cacheFirstAsset(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(CACHE_NAME);
      try { await cache.put(request, response.clone()); } catch (e) {}
    }
    return response;
  } catch (e) {
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}
