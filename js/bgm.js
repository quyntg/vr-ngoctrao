/**
 * bgm.js – Nhạc nền (BGM) chạy nhỏ suốt buổi tham quan.
 *  - Bắt đầu khi khách bấm "Bắt đầu tham quan" (cần thao tác của người dùng thì trình duyệt mới cho phát).
 *  - Tự hạ nhỏ (ducking) khi thuyết minh đang phát và nâng lại khi thuyết minh dừng/xong.
 *  - Nút nhạc nền ở cột điều khiển bên phải để bật/tắt; lựa chọn được nhớ cho lần sau.
 *  - Tạm dừng khi chuyển tab/khoá màn hình, tự phát lại khi quay lại.
 * Cấu hình trong js/config.js (không khai báo BGM hoặc để src rỗng = tắt hẳn tính năng):
 *   const BGM = { enabled: true, src: "assets/audio/bgm.mp3", volume: 0.18, duckVolume: 0.05, loop: true };
 * Lưu ý: iPhone/iPad không cho web chỉnh âm lượng nên ducking không có tác dụng ở đó (nhạc nền giữ nguyên âm lượng thiết bị).
 */
(function () {
  const cfg = typeof BGM !== "undefined" ? BGM : null;
  const btn = document.getElementById("btn-bgm");
  const off = () => { if (btn) btn.remove(); window.Bgm = { start() {}, attachNarration() {} }; };
  if (!cfg || cfg.enabled === false || !cfg.src) return off();

  const KEY = "vr-tour-bgm";
  const VOL = Math.min(1, Math.max(0, cfg.volume ?? 0.18));
  const DUCK = Math.min(VOL, Math.max(0, cfg.duckVolume ?? 0.05));
  let wanted = true;                       // khách muốn nghe nhạc nền (mặc định: có)
  try { wanted = localStorage.getItem(KEY) !== "off"; } catch (e) {}
  let started = false, ducking = false, fadeId = 0, failed = false, waitingGesture = false;

  const a = new Audio();
  a.src = cfg.src; a.loop = cfg.loop !== false; a.preload = "auto"; a.volume = 0;
  a.addEventListener("error", () => { failed = true; render(); console.warn("[BGM] Không tải được nhạc nền: " + cfg.src); });

  const level = () => (ducking ? DUCK : VOL);
  const playing = () => !a.paused && wanted;

  function render() {
    if (!btn) return;
    btn.hidden = failed;                                   // file lỗi/thiếu → ẩn nút, không làm phiền khách
    btn.classList.toggle("is-off", !playing());
    btn.setAttribute("aria-pressed", String(playing()));
    btn.setAttribute("aria-label", playing() ? "Tắt nhạc nền" : "Bật nhạc nền");
    btn.title = playing() ? "Tắt nhạc nền" : "Bật nhạc nền";
  }

  /** Tăng/giảm âm lượng từ từ; về 0 thì tạm dừng hẳn để đỡ tốn pin. */
  function fadeTo(v, ms) {
    const id = ++fadeId, v0 = a.volume, t0 = performance.now();
    const step = (t) => {
      if (id !== fadeId) return;
      const k = Math.min((t - t0) / ms, 1);
      a.volume = Math.min(1, Math.max(0, v0 + (v - v0) * k));
      if (k < 1) requestAnimationFrame(step); else if (v === 0) a.pause();
      render();
    };
    requestAnimationFrame(step);
  }

  function play() {
    if (failed || !wanted) return;
    const p = a.play();
    if (!p || !p.then) { fadeTo(level(), 1500); return; }
    p.then(() => { started = true; fadeTo(level(), 1500); render(); }).catch(() => {
      // Trình duyệt chặn (chưa có thao tác của khách): thử lại ở lần chạm/bấm đầu tiên
      if (waitingGesture) return;
      waitingGesture = true;
      const retry = () => { waitingGesture = false; play(); };
      addEventListener("pointerdown", retry, { once: true, capture: true });
      addEventListener("keydown", retry, { once: true, capture: true });
    });
  }

  function setWanted(v) {
    wanted = v;
    try { localStorage.setItem(KEY, v ? "on" : "off"); } catch (e) {}
    if (v) play(); else fadeTo(0, 500);
    render();
  }

  if (btn) btn.addEventListener("click", () => setWanted(!playing()));

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { if (!a.paused) { fadeId++; a.pause(); } }
    else if (started && wanted) play();
  });

  window.Bgm = {
    /** Gọi khi khách bắt đầu tham quan (trong sự kiện bấm nút). */
    start() { render(); play(); },
    /** Nối với thẻ audio thuyết minh để hạ nhỏ nhạc nền khi có người nói. */
    attachNarration(el) {
      const sync = () => {
        const talking = !el.paused && !el.ended;
        if (talking === ducking) return;
        ducking = talking;
        if (playing()) fadeTo(level(), talking ? 500 : 1200);
      };
      ["playing", "pause", "ended", "emptied", "error"].forEach((ev) => el.addEventListener(ev, sync));
    },
  };
  render();
})();
