/**
 * sw.js – Service worker: tải trước (precache) TOÀN BỘ tài nguyên ở lần truy cập đầu,
 * sau đó phục vụ từ bộ nhớ đệm nên chạy được khi không có mạng.
 *
 * Danh sách tài nguyên được đọc tự động từ js/config.js (importScripts) nên khi thêm cảnh mới
 * không cần sửa file này. Khi THAY ẢNH/AUDIO cùng tên file, hãy tăng ASSET_VERSION trong config.js
 * để trình duyệt tải lại bản mới.
 */
importScripts("js/config.js"); // định nghĩa SITE, scenes, ASSET_VERSION (khai báo toàn cục)

const CACHE = "vr-tour-v" + (typeof ASSET_VERSION !== "undefined" ? ASSET_VERSION : "1");
const READY_KEY = "__offline-ready__";
const abs = (p) => new URL(p, self.registration.scope).href;

/** Mã nguồn & thư viện: bắt buộc phải tải được, và luôn được kiểm tra bản mới ở nền. */
const CORE = [
  "./", "index.html", "css/theme.css", "css/style.css", "manifest.webmanifest",
  "js/vendor/marzipano.js", "js/config.js", "js/scene-manager.js", "js/audio-player.js",
  "js/vr-tour.js", "js/bgm.js", "js/auto-tour.js", "js/offline.js", "js/content.js", "js/splash.js", "js/perf.js", "js/app.js",
  "qr.html", "js/vendor/qrcode.js", "js/gallery.js",
  "assets/vendor/fontawesome/css/fontawesome.min.css", "assets/vendor/fontawesome/css/solid.min.css",
  "assets/vendor/fontawesome/webfonts/fa-solid-900.woff2",
  "assets/icons/logo.svg", "assets/icons/icon-192.png", "assets/icons/icon-512.png",
].concat(DEBUG_ALLOWED ? ["js/debug.js"] : []).map(abs); // debug.js chỉ tải trước khi chạy ở máy nội bộ

/** Nội dung tham quan (ảnh, audio…): tải ở nền, lỗi một tệp không làm hỏng cả quá trình. */
function mediaList() {
  const list = [SITE.mapImage, SITE.logo];
  if (typeof BGM !== "undefined" && BGM.enabled !== false && BGM.src) list.push(BGM.src); // nhạc nền
  scenes.forEach((s) => {
    list.push(s.thumbnail, s.descriptionFile); // file chữ rất nhẹ: luôn tải trước, kể cả cảnh lazy
    (s.infoSpots || []).forEach((i) => i.textFile && list.push(i.textFile));
    if (s.lazy) return; // cảnh đánh dấu lazy:true: không tải trước, chỉ lưu khi khách xem tới (xem handle)
    list.push(s.panorama, s.audio);
    (s.images || []).forEach((m) => m && list.push(m.src));            // cảnh ảnh phẳng
    (s.infoSpots || []).forEach((i) => { i.image && list.push(i.image); (i.images || []).forEach((m) => m && list.push(m.src)); }); // ảnh trong thẻ thông tin
  });
  return [...new Set(list.filter(Boolean).map(abs))].filter((u) => !CORE.includes(u)); // logo đã nằm trong CORE
}
const CORE_SET = new Set(CORE);

async function broadcast(msg) {
  const all = await self.clients.matchAll({ includeUncontrolled: true });
  all.forEach((c) => c.postMessage(msg));
}

async function precache() {
  const cache = await caches.open(CACHE);
  const media = mediaList();
  const total = CORE.length + media.length;
  let done = 0;
  const failed = [];
  const step = () => broadcast({ type: "progress", done: ++done, total });

  const grab = async (url) => {
    const res = await fetch(url, { cache: "reload" }); // bỏ qua cache HTTP để lấy bản mới nhất
    if (!res.ok) throw new Error(res.status + " " + url);
    await cache.put(url, res);
  };

  await broadcast({ type: "progress", done: 0, total });
  // Mã nguồn: lỗi là dừng (không có mã thì không chạy được)
  await Promise.all(CORE.map((u) => grab(u).then(step)));
  // Nội dung: tải song song giới hạn 4 tệp một lúc để không nghẽn mạng
  const queue = media.slice();
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const u = queue.shift();
      try { await grab(u); } catch (e) { failed.push(u.replace(self.registration.scope, "")); }
      step();
    }
  }));

  // Ghi dấu "đã sẵn sàng offline" để các lần sau trang hỏi lại được
  await cache.put(READY_KEY, new Response(JSON.stringify({ failed, total, at: Date.now() }), { headers: { "Content-Type": "application/json" } }));
  await broadcast({ type: "done", fresh: true, failed, total });
}

self.addEventListener("install", (e) => {
  e.waitUntil(precache());
  //self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("vr-tour-") && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", async (e) => {
  if (e.data === "SKIP_WAITING") { self.skipWaiting(); return; }
  if (!e.data || e.data.type !== "status") return;
  const cache = await caches.open(CACHE);
  const r = await cache.match(READY_KEY);
  if (r) { const info = await r.json(); e.source && e.source.postMessage({ type: "done", fresh: false, failed: info.failed, total: info.total }); }
});

/** Trả về một đoạn (206) từ tệp đã cache. Cần cho audio: trình duyệt (nhất là Safari) tua bằng Range request. */
async function rangeResponse(res, rangeHeader) {
  const m = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
  if (!m) return res;
  const buf = await res.arrayBuffer();
  const size = buf.byteLength;
  const start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  const end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
  return new Response(buf.slice(start, end + 1), {
    status: 206, statusText: "Partial Content",
    headers: {
      "Content-Type": res.headers.get("Content-Type") || "application/octet-stream",
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Accept-Ranges": "bytes",
    },
  });
}

/** Máy nội bộ (localhost/LAN): ưu tiên bản mới nhất từ server cho mã nguồn, để sửa file xong tải lại là thấy ngay (không phải mở 2 lần). */
async function networkFirst(req, cache) {
  const url = req.url.split("?")[0].split("#")[0];
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 2500);
    const res = await fetch(req, { cache: "no-cache", signal: ctl.signal });
    clearTimeout(t);
    if (res && res.ok && res.status === 200) { cache.put(req.mode === "navigate" ? abs("index.html") : url, res.clone()); return res; }
  } catch (e) { /* mất mạng / server chậm → dùng bản đã lưu */ }
  return null;
}

async function handle(req) {
  const cache = await caches.open(CACHE);
  if (DEBUG_ALLOWED && !req.headers.get("range") && (req.mode === "navigate" || CORE_SET.has(req.url.split("?")[0].split("#")[0]))) {
    const fresh = await networkFirst(req, cache);
    if (fresh) return fresh;
  }
  let hit = await cache.match(req, { ignoreSearch: true });
  // Mở trang bất kỳ (kể cả ?debug=1 hay #hash) khi offline → trả về index.html
  if (!hit && req.mode === "navigate") hit = await cache.match(abs("index.html"));

  if (hit) {
    // Mã nguồn: trả bản cache ngay, đồng thời kiểm tra bản mới ở nền (sửa code là thấy ở lần tải sau)
    const url = req.url.split("?")[0].split("#")[0];
    if (CORE_SET.has(url) || req.mode === "navigate") {
      fetch(req, { cache: "no-cache" }).then((r) => { if (r && r.ok && r.status === 200) cache.put(url, r.clone()); }).catch(() => {});
    }
    const range = req.headers.get("range");
    return range ? rangeResponse(hit, range) : hit;
  }
  try {
    const res = await fetch(req);
    // Tài nguyên chưa tải trước (cảnh lazy): xem lần nào lưu lần đó để lần sau chạy offline được
    if (res.ok && res.status === 200 && new URL(req.url).pathname.includes("/assets/")) cache.put(req.url.split("#")[0], res.clone());
    return res;
  }
  catch (err) { return new Response("Không có mạng và tệp này chưa được lưu offline.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(handle(req));
});
