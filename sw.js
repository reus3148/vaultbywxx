// 앱 파일(html·js·css·아이콘)을 기기에 둔다: 인터넷이 없어도 앱이 열린다.
// 온라인이면 늘 새 파일을 받아 쓰고(받은 것은 기기에 덮어 둔다), 못 받거나 3초 넘게 걸리면 기기에 둔 것을 낸다.
// 글·그림은 여기서 다루지 않는다 — 앱이 내용(sha)으로 따로 둔다('mdv-blob'). GitHub로 가는 요청은 건드리지 않는다.
const SHELL = "mdv-shell-2";
const FONT = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("mdv-shell-") && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (FONT.test(req.url)) { e.respondWith(cacheFirst(req)); return; }
  if (url.origin !== location.origin || /\/(__gh|api)\//.test(url.pathname)) return;   // 로그인 창구(api/)는 늘 서버로
  e.respondWith(netFirst(req));
});

async function cacheFirst(req) {
  const c = await caches.open(SHELL), hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok || r.type === "opaque") c.put(req, r.clone()).catch(() => {});
  return r;
}

async function netFirst(req) {
  const c = await caches.open(SHELL);
  const key = req.mode === "navigate" ? new URL("./", self.registration.scope).href : req.url;   // 앱은 한 장이다
  const net = fetch(req, { cache: "no-cache" }).then(r => { if (r.ok) c.put(key, r.clone()).catch(() => {}); return r; });
  const hit = await c.match(key);
  if (!hit) return net;
  net.catch(() => {});
  const late = new Promise(ok => setTimeout(ok, 3000, null));
  const r = await Promise.race([net.catch(() => null), late]);
  return r && r.ok ? r : hit;
}
