/**
 * splash.js – Màn hình chào + thanh tiến trình tải lần đầu.
 * Tải thật ảnh của cảnh mở đầu (đếm byte) rồi mới cho vào; có nút "Bắt đầu tham quan".
 * Phần tải offline (30 cảnh…) chạy tiếp ở nền, tiến trình hiện ngay trên màn hình này và ở chip phía trên.
 * Tắt: SPLASH.enabled=false trong config.js, hoặc mở với ?splash=0.
 */
const Splash = (function () {
  const $ = (id) => document.getElementById(id);
  const el = $("splash");
  const on = typeof SPLASH !== "undefined" && SPLASH.enabled !== false && !!el && !/[?&]splash=0\b/.test(location.search);
  let visible = on, retryFn = null;

  if (!on && el) el.remove();
  if (on) {
    $("splash-logo").src = SITE.logo;
    $("splash-name").textContent = SITE.name;
    $("splash-tagline").textContent = SITE.tagline;
    document.body.classList.add("is-splash");
  }

  const setProgress = (frac, text) => {
    if (!on) return;
    const pct = Math.max(0, Math.min(1, frac)) * 100;
    $("splash-fill").style.width = pct + "%";
    $("splash-bar").setAttribute("aria-valuenow", Math.round(pct));
    if (text) $("splash-status").textContent = text;
  };

  /** Tải một tệp và báo tỉ lệ 0..1 (không có Content-Length thì chỉ báo khi xong). Kết quả nằm trong cache HTTP/service worker. */
  async function download(url, onFrac) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(r.status + " " + url);
    const len = Number(r.headers.get("content-length")) || 0;
    if (!r.body || !len) { await r.arrayBuffer(); onFrac && onFrac(1); return; }
    const rd = r.body.getReader();
    let got = 0;
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      got += value.length;
      onFrac && onFrac(Math.min(1, got / len));
    }
  }

  function hide() {
    if (!visible) return;
    visible = false;
    el.classList.add("is-hidden");
    document.body.classList.remove("is-splash");
    setTimeout(() => el.remove(), 800);
  }

  /** Đang dựng cảnh: nút Bắt đầu hiện sẵn nhưng khóa, có vòng quay bên trong. */
  function busy(text) {
    if (!on) return;
    const btn = $("splash-start");
    btn.hidden = false; btn.disabled = true; btn.classList.add("is-busy");
    btn.innerHTML = '<span class="splash__spin" aria-hidden="true"></span><span></span>';
    btn.lastChild.textContent = text || "Đang tải…";
  }

  /** Tải xong: hiện nút bắt đầu (hoặc tự vào nếu requireClick=false). */
  function ready(onStart) {
    if (!on) return onStart && onStart();
    setProgress(1, "Sẵn sàng");
    const btn = $("splash-start");
    if (SPLASH.requireClick === false) { setTimeout(() => { hide(); onStart && onStart(); }, 350); return; }
    btn.disabled = false; btn.classList.remove("is-busy");
    btn.textContent = "Bắt đầu tham quan";
    btn.hidden = false; btn.focus({ preventScroll: true });
    btn.onclick = () => { hide(); onStart && onStart(); };
  }

  function fail(msg, retry) {
    if (!on) return;
    retryFn = retry;
    $("splash-status").textContent = msg;
    el.classList.add("is-error");
    const btn = $("splash-start");
    btn.disabled = false; btn.classList.remove("is-busy");
    btn.textContent = "Thử lại"; btn.hidden = false;
    btn.onclick = () => { el.classList.remove("is-error"); btn.hidden = true; setProgress(0.02, "Đang thử lại…"); retryFn && retryFn(); };
  }

  // Tiến trình tải gói offline (từ offline.js)
  window.addEventListener("offline-progress", (e) => {
    if (!visible) return;
    const { done, total } = e.detail, line = $("splash-offline");
    line.hidden = false;
    line.textContent = `Đang lưu để dùng offline: ${done}/${total} tệp (${total ? Math.round((done / total) * 100) : 0}%). Bạn có thể vào xem ngay, phần còn lại tải ở nền.`;
  });
  window.addEventListener("offline-done", () => { const l = $("splash-offline"); if (l) l.hidden = true; });

  return { get enabled() { return on; }, get active() { return visible; }, setProgress, download, busy, ready, fail, hide };
})();
