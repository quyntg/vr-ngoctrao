/**
 * vr-tour.js – Lớp bao quanh Marzipano: hiển thị panorama, hotspot, zoom,
 * tự xoay, chế độ VR (gyroscope) và chuyển cảnh mượt.
 * Không đụng tới panel/audio/thumbnail – app.js nối các phần với nhau.
 */
class VRTour {
  /**
   * @param {HTMLElement} container  phần tử chứa canvas panorama
   * @param {object} opts  { view, onHotspotClick(id), onLoading(bool), onError(msg, retryFn), onAutoRotateChange(bool), onVRChange(bool) }
   */
  constructor(container, opts) {
    this.opts = opts;
    this.view = opts.view;
    this.viewer = new Marzipano.Viewer(container, { controls: { mouseViewMode: "drag" } });
    this.cache = new Map();      // id -> { scene, view }
    this.lru = [];               // thứ tự dùng gần nhất của các cảnh đã dựng (cũ → mới)
    this.requestToken = 0;       // chống race khi bấm chuyển cảnh liên tiếp
    this.currentData = null;
    this.autoRotate = false;
    this.gyro = { on: false, handler: null, alpha0: null, yaw0: 0 };

    // Khi người dùng chạm/kéo/zoom thì dừng tự xoay (Marzipano tự gọi stopMovement)
    this.viewer.controls().addEventListener("active", () => {
      if (this.autoRotate) this.setAutoRotate(false);
    });
    this.initZoomButtons();
  }

  /* ---------- Tải ảnh & tạo cảnh ---------- */

  /** Tải trước ảnh để biết chính xác khi nào xong / lỗi (trình duyệt sẽ cache cho Marzipano). */
  preload(url, onProgress) {
    if (onProgress && window.fetch && window.ReadableStream) {
      // đọc luồng để biết % tải thật, sau đó Image lấy lại từ cache của trình duyệt
      return this.fetchProgress(url, onProgress).catch(() => {}).then(() => this.preload(url));
    }
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Không tải được ảnh: " + url));
      img.src = url;
    });
  }

  /** Tải `url` và báo tiến độ 0..1 (null nếu server không cho biết dung lượng). */
  async fetchProgress(url, onProgress) {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error("http " + res.status);
    const total = +res.headers.get("content-length") || 0;
    const reader = res.body.getReader();
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      onProgress(total ? Math.min(got / total, 1) : null);
    }
    onProgress(1);
  }

  /** Dựng đối tượng Marzipano scene cho một cảnh trong config (chỉ tạo một lần). */
  buildScene(data, img) {
    if (this.cache.has(data.id)) return this.cache.get(data.id);
    const v = this.view;
    const source = Marzipano.ImageUrlSource.fromString(data.panorama);
    // Giới hạn độ phân giải theo ảnh thật; nếu ảnh nhỏ hơn thì dùng kích thước ảnh
    const geometry = new Marzipano.EquirectGeometry([{ width: img.naturalWidth || 4096 }]);
    const limiter = Marzipano.util.compose(
      Marzipano.RectilinearView.limit.vfov(v.minFov, v.maxFov),
      Marzipano.RectilinearView.limit.pitch(-Math.PI / 2, Math.PI / 2)
    );
    const view = new Marzipano.RectilinearView(this.initialParams(data), limiter);
    const scene = this.viewer.createScene({ source, geometry, view, pano: true });
    this.addHotspots(scene, data);
    const entry = { scene, view };
    this.cache.set(data.id, entry);
    return entry;
  }

  initialParams(data) {
    const iv = data.initialView || {};
    return { yaw: iv.yaw ?? 0, pitch: iv.pitch ?? 0, fov: iv.fov ?? this.view.defaultFov };
  }

  /** Điểm thông tin (chữ i): bấm để mở thẻ có tiêu đề, nội dung, ảnh. */
  addInfoSpots(scene, data) {
    (data.infoSpots || []).forEach((sp) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "hotspot hotspot--info";
      el.setAttribute("aria-label", "Thông tin: " + sp.title);
      el.innerHTML = '<span class="hotspot__pulse"></span><span class="hotspot__dot"><i class="fa-solid fa-info"></i></span><span class="hotspot__label"></span>';
      el.querySelector(".hotspot__label").textContent = sp.title;
      ["pointerdown", "mousedown", "touchstart"].forEach((evt) => el.addEventListener(evt, (e) => e.stopPropagation()));
      el.addEventListener("click", () => this.opts.onInfoClick && this.opts.onInfoClick(sp, data));
      scene.hotspotContainer().createHotspot(el, { yaw: sp.yaw, pitch: sp.pitch ?? 0 });
    });
  }

  /** Tạo hotspot HTML (vòng tròn đồng phát sáng + nhãn khi hover). */
  addHotspots(scene, data) {
    this.addInfoSpots(scene, data);
    (data.hotspots || []).forEach((h) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "hotspot";
      el.setAttribute("aria-label", h.label);
      el.innerHTML = '<span class="hotspot__pulse"></span><span class="hotspot__dot"><i class="hotspot__core"></i></span>' +
        `<span class="hotspot__label"></span>`;
      el.querySelector(".hotspot__label").textContent = h.label; // textContent: tránh chèn HTML
      // Không để thao tác trên hotspot bắt đầu kéo panorama
      ["pointerdown", "mousedown", "touchstart"].forEach((evt) => el.addEventListener(evt, (e) => e.stopPropagation()));
      el.addEventListener("click", () => { this.focus = { yaw: h.yaw, pitch: h.pitch ?? 0 }; this.opts.onHotspotClick(h.targetScene); }); // nhớ hướng hotspot để phóng vào đó
      scene.hotspotContainer().createHotspot(el, { yaw: h.yaw, pitch: h.pitch ?? 0 });
    });
  }

  /* ---------- Chuyển cảnh ---------- */

  /**
   * Hiển thị một cảnh. Trả về true nếu thành công, false nếu lỗi hoặc đã bị yêu cầu mới hơn thay thế.
   * Cảnh cũ vẫn hiển thị nếu cảnh mới lỗi.
   */
  async show(data) {
    const token = ++this.requestToken;
    this.opts.onLoading(true, data);
    const zoomBack = this.zoomInto(this.focus); this.focus = null;   // thu phóng: cảnh cũ lao vào hướng hotspot
    let img;
    const cached = this.cache.has(data.id);
    try {
      img = await this.preload(data.panorama, cached || !this.currentData ? null : (r) => this.opts.onProgress && this.opts.onProgress(r, data));
    } catch (err) {
      if (token === this.requestToken) {
        this.opts.onLoading(false);
        zoomBack && zoomBack();                         // lỗi tải: lùi ra như cũ
        this.opts.onError(`Không tải được ảnh panorama của “${data.name}”. Kiểm tra đường dẫn: ${data.panorama}`, () => this.opts.onHotspotClick(data.id));
      }
      return false;
    }
    if (token !== this.requestToken) return false; // đã có yêu cầu mới hơn

    const wasRotating = this.autoRotate;
    this.viewer.stopMovement();
    const { scene, view } = this.buildScene(data, img);
    view.setParameters(this.initialParams(data));      // khôi phục góc nhìn mặc định
    const first = !this.currentData;
    scene.switchTo({ transitionDuration: first ? 0 : this.view.transitionMs }); // fade/blend giữa 2 panorama
    this.currentData = data;
    this.touch(data.id);
    if (!first && this.view.settleZoom !== false) this.settle(view, this.initialParams(data).fov);
    this.opts.onLoading(false);
    if (wasRotating) this.startAutoRotate();
    this.gyro.alpha0 = null; // hiệu chuẩn lại gyroscope theo cảnh mới
    return true;
  }

  /**
   * Thu phóng đi vào: góc nhìn hiện tại xoay tới `focus` {yaw,pitch} (nếu có) và zoom sát lại trong ~0,7 giây.
   * Trả về hàm hoàn tác (lùi ra góc cũ) hoặc null nếu không áp dụng. Tween gắn với view của cảnh cũ nên vẫn chạy tiếp
   * trong lúc cảnh mới fade vào.
   */
  zoomInto(focus) {
    if (this.view.zoomTransition === false || !this.currentData || document.body.classList.contains("is-gallery")) return null;
    const view = this.viewer.view();
    if (!view) return null;
    this.viewer.stopMovement();                         // dừng tự xoay trong lúc thu phóng (show() bật lại sau)
    const from = { yaw: view.yaw(), pitch: view.pitch(), fov: view.fov() };
    const wrap = (d) => Math.atan2(Math.sin(d), Math.cos(d));
    const to = {
      yaw: from.yaw + (focus ? wrap(focus.yaw - from.yaw) * 0.9 : 0),
      pitch: from.pitch + (focus ? (focus.pitch - from.pitch) * 0.9 : 0),
      fov: Math.max(this.view.minFov, from.fov * 0.4),
    };
    const run = (a, b, ms, ease) => {
      const t0 = performance.now(), id = (this._zoomId = (this._zoomId || 0) + 1);
      const step = (t) => {
        if (id !== this._zoomId) return;
        const k = Math.min((t - t0) / ms, 1), e = ease(k);
        view.setParameters({ yaw: a.yaw + (b.yaw - a.yaw) * e, pitch: a.pitch + (b.pitch - a.pitch) * e, fov: a.fov + (b.fov - a.fov) * e });
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    run(from, to, 700, (k) => k * k * (3 - 2 * k));
    return () => run(to, from, 450, (k) => 1 - Math.pow(1 - k, 3));
  }

  /** Hiệu ứng "thu phóng": cảnh mới bắt đầu ở góc rất gần rồi lùi ra góc nhìn mặc định. */
  settle(view, fov) {
    const from = Math.max(this.view.minFov, fov * 0.45), ms = Math.max(this.view.transitionMs, 900);
    const t0 = performance.now();
    const id = (this._settleId = (this._settleId || 0) + 1);
    view.setFov(from);
    const step = (t) => {
      if (id !== this._settleId) return;
      const k = Math.min((t - t0) / ms, 1), e = 1 - Math.pow(1 - k, 3);
      view.setFov(from + (fov - from) * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** Ghi nhận cảnh vừa dùng; vượt `maxCachedScenes` thì giải phóng cảnh lâu không xem (texture GPU rất tốn RAM với ảnh 8K). */
  touch(id) {
    this.lru = this.lru.filter((x) => x !== id).concat(id);
    const max = Math.max(3, this.view.maxCachedScenes || 6);
    while (this.lru.length > max) {
      const old = this.lru.shift(), entry = this.cache.get(old);
      if (!entry) continue;
      this.cache.delete(old);
      // chờ hết hiệu ứng chuyển cảnh rồi mới hủy (cảnh liền trước vẫn đang mờ dần)
      setTimeout(() => { try { this.viewer.destroyScene(entry.scene); } catch (e) {} }, (this.view.transitionMs || 1000) + 400);
    }
  }

  /** Tải sẵn ảnh của các cảnh kề cận để chuyển cảnh nhanh hơn (không bắt buộc, bỏ qua lỗi). */
  prefetch(data) {
    (data.hotspots || []).forEach((h) => {
      const target = this.opts.resolveScene(h.targetScene);
      if (target && target.panorama) this.preload(target.panorama).catch(() => {});
      else if (target && target.images && target.images[0]) this.preload(target.images[0].src).catch(() => {});
    });
  }

  /* ---------- Zoom ---------- */

  initZoomButtons() {
    const c = this.viewer.controls();
    const bind = (id, name, dir) => {
      const el = document.getElementById(id);
      if (!el) return;
      c.registerMethod(name, new Marzipano.ElementPressControlMethod(el, "zoom", dir * 0.7, 3), true);
    };
    bind("btn-zoom-in", "zoomIn", -1);
    bind("btn-zoom-out", "zoomOut", 1);
  }

  /* ---------- Tự xoay ---------- */

  startAutoRotate() {
    const view = this.viewer.view();
    this.viewer.startMovement(Marzipano.autorotate({
      yawSpeed: this.view.autoRotateSpeed,
      targetPitch: view.pitch(),
      targetFov: view.fov(),
    }));
  }

  setAutoRotate(on) {
    this.autoRotate = on;
    if (on) { if (this.gyro.on) this.setVR(false); this.startAutoRotate(); }
    else this.viewer.stopMovement();
    this.opts.onAutoRotateChange(on);
  }

  /* ---------- Chế độ VR (gyroscope) ----------
   * Marzipano không có sẵn chế độ kính VR, nên "VR" ở đây là chế độ nhìn quanh bằng
   * cảm biến chuyển động của điện thoại/kính (DeviceOrientation). Chỉ hoạt động trên thiết bị có cảm biến.
   */
  static isVRSupported() {
    return typeof window.DeviceOrientationEvent !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);
  }

  async setVR(on) {
    if (on === this.gyro.on) return true;
    if (on) {
      if (!VRTour.isVRSupported()) return false;
      // iOS 13+ yêu cầu xin quyền trong lúc người dùng bấm nút
      if (typeof DeviceOrientationEvent.requestPermission === "function") {
        try {
          if ((await DeviceOrientationEvent.requestPermission()) !== "granted") return false;
        } catch (e) { return false; }
      }
      if (this.autoRotate) this.setAutoRotate(false);
      this.gyro.alpha0 = null;
      this.gyro.handler = (e) => this.onOrientation(e);
      window.addEventListener("deviceorientation", this.gyro.handler);
      this.gyro.on = true;
    } else {
      window.removeEventListener("deviceorientation", this.gyro.handler);
      this.gyro.handler = null;
      this.gyro.on = false;
    }
    this.opts.onVRChange(this.gyro.on);
    return true;
  }

  onOrientation(e) {
    if (e.alpha == null || e.beta == null) return;
    const view = this.viewer.view();
    if (this.gyro.alpha0 === null) { this.gyro.alpha0 = e.alpha; this.gyro.yaw0 = view.yaw(); }
    const rad = Math.PI / 180;
    // Điện thoại cầm dọc: beta≈90° là nhìn ngang đường chân trời
    const pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, (e.beta - 90) * rad));
    const yaw = this.gyro.yaw0 - (e.alpha - this.gyro.alpha0) * rad;
    view.setParameters({ yaw, pitch });
  }

  get isVRActive() { return this.gyro.on; }
  resize() { this.viewer.updateSize(); }
}
