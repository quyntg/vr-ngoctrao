/**
 * app.js – Điểm vào của ứng dụng: nối SceneManager, VRTour, AudioPlayer với giao diện.
 */
(function () {
  const $ = (id) => document.getElementById(id);

  /* ---------- Khởi tạo module ---------- */
  const manager = new SceneManager(scenes);

  let autoTour = null; // khởi tạo ở phần "Tự chuyển cảnh" bên dưới
  const audio = new AudioPlayer({
    play: $("audio-play"), mute: $("audio-mute"), progress: $("audio-progress"),
    current: $("audio-current"), duration: $("audio-duration"),
    listenBtn: $("btn-listen"), status: $("audio-status"),
  }, {
    onEnded: () => autoTour && autoTour.onAudioEnded(),   // thuyết minh xong → (nếu bật) sang cảnh kế
    onError: () => autoTour && autoTour.onAudioFail(),
  });

  Bgm.attachNarration(audio.audio);   // nhạc nền tự nhỏ lại khi thuyết minh phát

  const loadingEl = $("loading");
  let firstLoad = true;

  const tour = new VRTour($("pano"), {
    view: VIEW,
    resolveScene: (id) => manager.get(id),
    onHotspotClick: (id) => goTo(id),
    onInfoClick: (spot) => openInfo(spot),
    onLoading: (on, data) => {
      if (firstLoad && Splash.active) { loadingEl.classList.add("is-hidden"); return; } // màn hình chào đang lo phần tải đầu tiên
      sceneLoading = on;                         // tải nền nhường băng thông khi khách đang chờ cảnh
      if (!firstLoad) { transition(on, data); return; } // chuyển cảnh: dùng màn chắn có thumbnail + thanh tiến độ
      loadingEl.classList.toggle("is-hidden", !on);
      loadingEl.classList.remove("is-light");
      $("loading-text").textContent = "Đang tải không gian di sản…";
    },
    onProgress: (r) => setVeilProgress(r),
    onError: (msg, retry) => showToast(msg, { error: true, retry }),
    onAutoRotateChange: (on) => {
      $("btn-autorotate").setAttribute("aria-pressed", on);
      if (typeof scheduleIdle === "function") { document.body.classList.remove("ui-idle"); scheduleIdle(); }
    },
    onVRChange: (on) => {
      $("btn-vr").setAttribute("aria-pressed", on);
      $("hint-text").textContent = on ? "Di chuyển thiết bị để nhìn quanh" : defaultHint();
      if (on) showToast("Chế độ VR bật: xoay thiết bị để nhìn quanh. Bấm lại nút VR để tắt.", { info: true });
    },
  });

  /* ---------- Hiệu ứng chuyển cảnh ---------- */
  // Cảnh hiện tại mờ + phóng nhẹ ngay khi bấm; nếu ảnh tải lâu hơn ~200ms mới hiện màn chắn
  // (thumbnail làm mờ + tên điểm đến + % tải), nên cảnh đã có trong cache chuyển gần như tức thì.
  const veil = $("veil"), veilBar = $("veil-bar");
  let veilTimer = 0;
  function setVeilProgress(r) {
    if (r == null) { veil.classList.add("is-indeterminate"); return; }
    veil.classList.remove("is-indeterminate");
    veilBar.style.transform = `scaleX(${r})`;
    $("veil-pct").textContent = Math.round(r * 100) + "%";
  }
  function transition(on, data) {
    clearTimeout(veilTimer);
    const pano = $("pano");
    if (on) {
      pano.classList.add("is-leaving");
      veilBar.style.transform = "scaleX(0)";
      $("veil-pct").textContent = "";
      veil.classList.add("is-indeterminate");
      veilTimer = setTimeout(() => {
        $("veil-name").textContent = data ? data.name : "";
        $("veil-bg").style.backgroundImage = data && data.thumbnail ? `url("${data.thumbnail}")` : "none";
        veil.classList.remove("is-hidden");
      }, 200);
    } else {
      pano.classList.remove("is-leaving");
      veil.classList.add("is-hidden");
    }
  }

  /* ---------- Cảnh ảnh phẳng (không có panorama) ---------- */
  async function showGallery(data) {
    const token = ++tour.requestToken;          // huỷ yêu cầu panorama đang tải dở
    if (!firstLoad) transition(true, data);
    try {
      const ok = await Gallery.scene.open(data.images, 0);
      if (ok === false || token !== tour.requestToken) return false;
    } catch (err) {
      if (token === tour.requestToken) {
        transition(false);
        showToast(`Không tải được ảnh của “${data.name}”. Kiểm tra đường dẫn: ${data.images[0].src}`, { error: true, retry: () => goTo(data.id) });
      }
      return false;
    }
    if (tour.autoRotate) tour.setAutoRotate(false); // cảnh phẳng không xoay
    document.body.classList.add("is-gallery");
    // nút "Tiếp theo / Quay lại" lấy từ hotspots của cảnh (không cần yaw/pitch)
    const cur = manager.indexOf(data.id);
    Gallery.scene.setNav((data.hotspots || []).filter((h) => manager.get(h.targetScene)).map((h) => ({
      label: h.label, dir: manager.indexOf(h.targetScene) < cur ? -1 : 1, onClick: () => goTo(h.targetScene),
    })).sort((a, b) => a.dir - b.dir)); // "Quay lại" bên trái, "Tiếp theo" bên phải
    transition(false);
    return true;
  }
  function leaveGallery() {
    if (!document.body.classList.contains("is-gallery")) return;
    document.body.classList.remove("is-gallery");
    Gallery.scene.close(true);
  }
  // Ảnh dùng cho màn hình chào / tải trước của một cảnh bất kỳ
  const heroUrl = (s) => s.panorama || (s.images && s.images[0] && s.images[0].src);

  /* ---------- Chuyển cảnh ---------- */
  /** Chuyển tới cảnh `id`. Trả về true nếu đã hiển thị cảnh đó (hoặc đang ở sẵn cảnh đó). */
  async function goTo(id) {
    const data = manager.get(id);
    if (!data) return false;
    if (id === manager.currentId) return true;
    audio.stop();                       // dừng audio cảnh cũ ngay lập tức
    const ok = SceneManager.isGallery(data) ? await showGallery(data) : await tour.show(data); // tải ảnh + fade; lỗi thì giữ cảnh cũ
    if (!ok) return false;
    if (!SceneManager.isGallery(data)) leaveGallery();
    firstLoad = false;
    hideToast();
    manager.setCurrent(id);             // phát sự kiện cập nhật UI
    tour.prefetch(data);
    prefetchGroup(data);
    return true;
  }

  /** Vào một địa điểm có nhiều góc nhìn: tải sẵn các góc còn lại (trừ khi bật tiết kiệm dữ liệu) để chuyển góc tức thì. */
  function prefetchGroup(data) {
    const c = navigator.connection;
    if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ""))) return;
    manager.groupOf(data).forEach((s) => { if (s !== data && s.panorama) tour.preload(s.panorama).catch(() => {}); });
  }

  manager.onChange((scene) => {
    renderPanel(scene);
    renderBar();
    renderGroupBar(scene);
    renderMapState();
    audio.load(scene.audio);            // chỉ nạp, người dùng bấm "Nghe thuyết minh" để phát
    const i = manager.indexOf(scene.id) + 1;
    $("scene-badge-name").textContent = scene.name;
    $("scene-badge-count").textContent = `${i}/${manager.all.length}`;
    document.title = `${scene.name} – ${SITE.name}`;
    scrollThumbIntoView(manager.head(scene).id);
    renderInfoCount(scene);
    syncHash(scene.id);
    updateViewCone();
    if (autoTour) autoTour.onSceneChanged(); // đang bật tự chuyển cảnh → phát thuyết minh cảnh mới
  });

  /* ---------- Header / panel ---------- */
  function renderHeader() {
    $("site-name").textContent = SITE.name;
    $("site-tagline").textContent = SITE.tagline;
    $("site-logo").src = SITE.logo;
  }

  function renderPanel(scene) {
    const img = $("panel-thumb");
    img.src = scene.thumbnail;
    img.alt = scene.name;
    img.onerror = () => { img.removeAttribute("src"); };
    $("panel-title").textContent = scene.name;
    const box = $("panel-desc");
    const file = (!scene.descriptionFile && !scene.description && scene.group ? manager.head(scene) : scene).descriptionFile;
    if (file && !Content.ready(file)) { box.innerHTML = ""; const p = document.createElement("p"); p.className = "is-muted"; p.textContent = "Đang tải nội dung…"; box.appendChild(p); }
    // Cảnh góc nhìn phụ chưa có lời thuyết minh riêng thì dùng lời của cảnh chính trong nhóm
    const src = !scene.descriptionFile && !scene.description && scene.group ? manager.head(scene) : scene;
    Content.description(src).then((text) => {
      if (manager.currentId !== scene.id) return; // đã chuyển sang cảnh khác trong lúc chờ
      box.innerHTML = "";
      if (text == null) { const p = document.createElement("p"); p.className = "is-muted"; p.textContent = "Chưa có nội dung thuyết minh cho cảnh này."; box.appendChild(p); return; }
      fillParagraphs(box, text);
    });
  }

  const panel = $("panel");
  $("panel-toggle").addEventListener("click", () => {
    const collapsed = panel.classList.toggle("is-collapsed");
    $("panel-toggle").setAttribute("aria-expanded", !collapsed);
    $("panel-toggle").setAttribute("aria-label", collapsed ? "Mở panel" : "Thu gọn panel");
  });
  // Trên điện thoại, panel mặc định thu gọn để không che không gian VR
  if (window.matchMedia("(max-width: 720px)").matches) {
    panel.classList.add("is-collapsed");
    $("panel-toggle").setAttribute("aria-expanded", "false");
  }

  /* ---------- Thanh thumbnail ---------- */
  const barList = $("scenebar-list");

  function buildBar() {
    barList.innerHTML = "";
    manager.all.filter((s) => manager.isHead(s)).forEach((s) => { // nhóm nhiều góc chỉ hiện một ô (cảnh chính)
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "thumb";
      btn.dataset.id = s.id;
      btn.innerHTML = '<img alt="" loading="lazy"><span class="thumb__name"></span>';
      btn.querySelector("img").src = s.thumbnail;
      btn.querySelector(".thumb__name").textContent = s.groupName || s.shortName || s.name;
      btn.title = s.groupName || s.name;
      btn.addEventListener("click", () => goTo(s.id));
      li.appendChild(btn);
      barList.appendChild(li);
    });
  }

  function renderBar() {
    barList.querySelectorAll(".thumb").forEach((b) => {
      const active = b.dataset.id === (manager.current && manager.head(manager.current).id);
      b.classList.toggle("is-active", active);
      if (active) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    });
  }

  /* ---------- Chuyển góc nhìn trong cùng một địa điểm ---------- */
  const groupBar = $("groupbar");
  function renderGroupBar(scene) {
    const list = manager.groupOf(scene);
    if (list.length < 2) { groupBar.hidden = true; groupBar.innerHTML = ""; return; }
    groupBar.innerHTML = "";
    list.forEach((s, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "groupbar__chip";
      b.dataset.id = s.id;
      b.textContent = s.groupLabel || (i === 0 ? "Trung tâm" : "Góc " + i);
      b.setAttribute("aria-pressed", String(s.id === scene.id));
      b.addEventListener("click", () => goTo(s.id));
      groupBar.appendChild(b);
    });
    groupBar.hidden = false;
  }

  function scrollThumbIntoView(id) {
    const el = barList.querySelector(`[data-id="${id}"]`);
    if (el) el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }

  function updateBarArrows() {
    const max = barList.scrollWidth - barList.clientWidth;
    const hide = max <= 2;
    $("bar-prev").hidden = hide; $("bar-next").hidden = hide;
    $("bar-prev").disabled = barList.scrollLeft <= 2;
    $("bar-next").disabled = barList.scrollLeft >= max - 2;
  }
  $("bar-prev").addEventListener("click", () => barList.scrollBy({ left: -280 }));
  $("bar-next").addEventListener("click", () => barList.scrollBy({ left: 280 }));
  barList.addEventListener("scroll", updateBarArrows, { passive: true });
  window.addEventListener("resize", updateBarArrows);
  // Lăn chuột dọc trên thanh → cuộn ngang
  barList.addEventListener("wheel", (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { barList.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });

  /* ---------- Bản đồ ---------- */
  const mapModal = $("map-modal");
  let viewCone = null, mapRaf = 0;

  function buildMap() {
    const img = $("map-img");
    const stage = $("map-stage");
    img.onload = () => { // khung bản đồ theo đúng tỉ lệ ảnh (sơ đồ dọc/ngang đều được)
      if (img.naturalWidth && img.naturalHeight) { stage.style.setProperty("--map-w", img.naturalWidth); stage.style.setProperty("--map-h", img.naturalHeight); }
      sizePins();
    };
    img.src = SITE.mapImage;
    const ring = SITE.mapPins === "ring";
    stage.classList.toggle("map--ring", ring);
    if (ring) {
      const lg = document.querySelector(".map__legend");
      if (lg) lg.textContent = "Vòng sáng đậm = vị trí hiện tại · Bấm vào vòng tròn ở mỗi số để di chuyển · Cuộn chuột / chụm 2 ngón để phóng to, kéo để dịch chuyển.";
    }
    const sizePins = () => stage.style.setProperty("--pin", Math.max(22, Math.round(stage.clientWidth * 0.046)) + "px");
    if (window.ResizeObserver) new ResizeObserver(sizePins).observe(stage);
    img.onerror = () => showToast("Không tải được ảnh sơ đồ: " + SITE.mapImage, { error: true });

    // Đường nối: mỗi cặp hotspot chỉ vẽ một lần
    const lines = $("map-lines");
    const seen = new Set();
    if (SITE.mapLines !== false) manager.all.forEach((s) => (s.hotspots || []).forEach((h) => {
      const t = manager.get(h.targetScene);
      if (!t || !s.mapPosition || !t.mapPosition) return;
      const key = [s.id, t.id].sort().join("|");
      if (seen.has(key)) return;
      seen.add(key);
      const ln = document.createElementNS("http://www.w3.org/2000/svg", "line");
      ln.setAttribute("x1", s.mapPosition.x); ln.setAttribute("y1", s.mapPosition.y);
      ln.setAttribute("x2", t.mapPosition.x); ln.setAttribute("y2", t.mapPosition.y);
      ln.dataset.a = s.id; ln.dataset.b = t.id;
      lines.appendChild(ln);
    }));

    const pts = $("map-points");
    manager.all.forEach((s) => {
      if (!s.mapPosition) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "map__pt";
      b.dataset.id = s.id;
      if (pinIsSub(s)) b.classList.add("map__pt--sub"); // góc nhìn phụ dùng chung số với cảnh chính: chỉ hiện khi đang ở trong nhóm
      b.style.left = s.mapPosition.x + "%";
      b.style.top = s.mapPosition.y + "%";
      b.innerHTML = '<span class="map__pt-dot"></span><span class="map__pt-name"></span>';
      b.querySelector(".map__pt-name").textContent = s.name;
      b.addEventListener("click", () => { closeMap(); goTo(s.id); });
      pts.appendChild(b);
    });

    // La bàn: hình quạt cho biết đang nhìn về hướng nào trên sơ đồ (nằm dưới các điểm để vẫn bấm được)
    viewCone = document.createElement("div");
    viewCone.className = "map__view";
    viewCone.innerHTML = '<svg viewBox="-90 -90 180 180" aria-hidden="true"><path d=""/></svg>';
    pts.before(viewCone);
    initMapZoom();
  }

  /** Phóng to / thu nhỏ / kéo sơ đồ: cuộn chuột, chụm 2 ngón, kéo, hoặc nút +/−. */
  function initMapZoom() {
    const stage = $("map-stage"), inner = $("map-inner"), MAXK = 5;
    let k = 1, x = 0, y = 0, suppress = false;
    function apply() {
      const w = stage.clientWidth, h = stage.clientHeight;
      k = Math.min(MAXK, Math.max(1, k));
      x = Math.min(0, Math.max(w - w * k, x)); y = Math.min(0, Math.max(h - h * k, y));
      inner.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
      stage.classList.toggle("is-zoomed", k > 1.001);
    }
    function zoomAt(cx, cy, nk) {
      nk = Math.min(MAXK, Math.max(1, nk));
      const f = nk / k; x = cx - (cx - x) * f; y = cy - (cy - y) * f; k = nk; apply();
    }
    const rel = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    stage.addEventListener("wheel", (e) => { e.preventDefault(); const p = rel(e); zoomAt(p.x, p.y, k * (e.deltaY < 0 ? 1.2 : 1 / 1.2)); }, { passive: false });
    const mid = () => ({ x: stage.clientWidth / 2, y: stage.clientHeight / 2 });
    $("map-zin").addEventListener("click", () => { const m = mid(); zoomAt(m.x, m.y, k * 1.5); });
    $("map-zout").addEventListener("click", () => { const m = mid(); zoomAt(m.x, m.y, k / 1.5); });
    $("map-zreset").addEventListener("click", () => { k = 1; x = 0; y = 0; apply(); });
    window.addEventListener("resize", apply);

    const ptrs = new Map(); let last = null, moved = 0, pinchD = 0;
    stage.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".map__zoom") || stage.classList.contains("is-editing")) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = { x: e.clientX, y: e.clientY }; moved = 0;
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); }
    });
    stage.addEventListener("pointermove", (e) => {
      if (!ptrs.has(e.pointerId)) return;
      const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) { // chụm 2 ngón
        const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = stage.getBoundingClientRect();
        if (pinchD) zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, k * (d / pinchD));
        pinchD = d; moved = 99; suppress = true; return;
      }
      moved += Math.abs(e.clientX - prev.x) + Math.abs(e.clientY - prev.y);
      if (moved > 6 && k > 1.001) { // kéo để dịch chuyển (chỉ khi đang phóng to)
        if (!stage.classList.contains("is-panning")) { stage.classList.add("is-panning"); try { stage.setPointerCapture(e.pointerId); } catch (_) {} }
        x += e.clientX - last.x; y += e.clientY - last.y; apply(); suppress = true;
      }
      last = { x: e.clientX, y: e.clientY };
    });
    const up = (e) => { ptrs.delete(e.pointerId); pinchD = 0; if (!ptrs.size) stage.classList.remove("is-panning"); };
    stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
    // Vừa kéo/chụm xong thì không tính là bấm vào điểm
    stage.addEventListener("click", (e) => { if (suppress) { e.stopPropagation(); e.preventDefault(); } suppress = false; }, true);
    apply();
  }

  /** Cập nhật hình quạt theo yaw/fov hiện tại. `mapBearing` của cảnh = yaw chỉ về phía TRÊN của sơ đồ. */
  const CONE_R = 80;
  function updateViewCone() {
    const s = manager.current;
    if (!viewCone) return;
    if (!s || !s.mapPosition) { viewCone.hidden = true; return; }
    viewCone.hidden = false;
    const v = tour.viewer.view();
    const half = Math.min(v.fov(), 3.0) / 2;
    const x = Math.sin(half) * CONE_R, y = -Math.cos(half) * CONE_R;
    viewCone.style.left = s.mapPosition.x + "%";
    viewCone.style.top = s.mapPosition.y + "%";
    const svg = viewCone.firstChild;
    svg.style.transform = `rotate(${((v.yaw() - (s.mapBearing || 0)) * 180) / Math.PI}deg)`;
    svg.firstChild.setAttribute("d", `M0 0 L${-x} ${y} A${CONE_R} ${CONE_R} 0 0 1 ${x} ${y} Z`);
  }
  function mapLoop() { updateViewCone(); mapRaf = mapModal.hidden ? 0 : requestAnimationFrame(mapLoop); }

  /**
   * Cảnh con của nhóm có "chấm phụ" (chỉ sáng khi đang ở trong nhóm) hay có vòng tròn riêng luôn hiện?
   * Mặc định: có vòng riêng nếu mapPosition KHÁC vị trí của cảnh chính (vd phòng bảo tàng trái/phải nằm ở số 11, 12 riêng);
   * trùng vị trí thì là chấm phụ. Ép bằng `mapAlways: true` (luôn hiện) hoặc `mapAlways: false` (luôn là chấm phụ).
   */
  function pinIsSub(s) {
    if (!s || manager.isHead(s)) return false;
    if (typeof s.mapAlways === "boolean") return !s.mapAlways;
    const h = manager.head(s);
    return !s.mapPosition || !h.mapPosition || (Math.abs(s.mapPosition.x - h.mapPosition.x) < 0.8 && Math.abs(s.mapPosition.y - h.mapPosition.y) < 0.8);
  }

  function renderMapState() {
    const cur = manager.current, grp = cur && cur.group;
    const inGroup = (id) => { const s = manager.get(id); return !!(grp && s && s.group === grp); };
    document.querySelectorAll(".map__pt").forEach((p) => {
      p.classList.toggle("is-current", p.dataset.id === manager.currentId);
      p.classList.toggle("is-shown", inGroup(p.dataset.id)); // chấm phụ chỉ hiện trong nhóm đang xem
    });
    document.querySelectorAll("#map-lines line").forEach((ln) => {
      const sub = (id) => pinIsSub(manager.get(id));
      ln.classList.toggle("is-hidden", (sub(ln.dataset.a) || sub(ln.dataset.b)) && !(inGroup(ln.dataset.a) && inGroup(ln.dataset.b)));
    });
  }

  let lastFocus = null;
  function openMap() {
    lastFocus = document.activeElement; mapModal.hidden = false; mapModal.querySelector(".modal__close").focus();
    cancelAnimationFrame(mapRaf); mapLoop(); // cập nhật la bàn theo thời gian thực khi bản đồ đang mở
  }
  function closeMap() { mapModal.hidden = true; if (lastFocus) lastFocus.focus(); }
  $("btn-map").addEventListener("click", openMap);
  mapModal.querySelectorAll("[data-close-map]").forEach((el) => el.addEventListener("click", closeMap));

  /* ---------- Điểm thông tin (thẻ ảnh + chú thích) ---------- */
  const infoModal = $("info-modal"), lightbox = $("lightbox");
  let infoFocus = null;
  const anyModalOpen = () => !mapModal.hidden || !infoModal.hidden || !lightbox.hidden;

  function fillParagraphs(box, text) {
    box.innerHTML = "";
    String(text || "").split(/\n\n+/).forEach((para) => {
      const p = document.createElement("p");
      p.textContent = para;
      box.appendChild(p);
    });
  }
  let infoImages = null;
  function openInfo(spot) {
    infoFocus = document.activeElement;
    $("info-title").textContent = spot.title;
    const textBox = $("info-text");
    textBox.innerHTML = "";
    Content.infoText(spot).then((t) => { fillParagraphs(textBox, t == null ? "Chưa có nội dung cho điểm thông tin này." : t); });
    const lk = $("info-link");   // liên kết ngoài (video YouTube…): chỉ nhận http(s)
    if (spot.link && /^https?:\/\//i.test(spot.link.url || "")) { lk.href = spot.link.url; lk.querySelector("span").textContent = spot.link.label || "Mở liên kết"; lk.hidden = false; }
    else { lk.hidden = true; lk.removeAttribute("href"); }
    const btn = $("info-imgbtn"), img = $("info-img");
    infoImages = Array.isArray(spot.images) && spot.images.length ? spot.images : null;   // bộ ảnh phẳng (nhiều ảnh)
    const cover = infoImages ? infoImages[0].src : spot.image;
    btn.classList.toggle("has-many", !!(infoImages && infoImages.length > 1));
    btn.dataset.count = infoImages ? infoImages.length : "";
    if (cover) {
      btn.hidden = false;
      img.alt = spot.title;
      img.onerror = () => { btn.hidden = true; };   // ảnh lỗi thì chỉ hiện chữ
      img.src = cover;
    } else btn.hidden = true;
    infoModal.hidden = false;
    infoModal.querySelector(".info__close").focus();
  }
  function closeInfo() { infoModal.hidden = true; if (infoFocus && infoFocus.focus) infoFocus.focus(); }
  function closeLightbox() { lightbox.hidden = true; }
  infoModal.querySelectorAll("[data-close-info]").forEach((el) => el.addEventListener("click", closeInfo));
  $("info-imgbtn").addEventListener("click", () => {
    if (infoImages) { Gallery.overlay.open(infoImages, 0).catch(() => showToast("Không tải được ảnh.", { error: true })); return; }
    $("lightbox-img").src = $("info-img").src;
    $("lightbox-img").alt = $("info-img").alt;
    lightbox.hidden = false;
  });
  lightbox.addEventListener("click", closeLightbox);

  /** Dòng nhắc trong panel: cảnh này có bao nhiêu điểm thông tin. */
  function renderInfoCount(scene) {
    const n = (scene.infoSpots || []).length, el = $("panel-info");
    el.hidden = !n;
    if (n) { el.innerHTML = '<i class="fa-solid fa-info"></i><span></span>'; el.querySelector("span").textContent = `Có ${n} điểm thông tin trong cảnh này, hãy tìm biểu tượng chữ i.`; }
  }

  /* ---------- Liên kết trực tiếp: #id-cảnh ---------- */
  const readHash = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch (e) { return ""; } };
  let hashSynced = false;
  /** Cập nhật địa chỉ trang theo cảnh hiện tại. Mỗi cảnh một mục lịch sử nên nút Back quay lại cảnh trước. */
  function syncHash(id) {
    const first = !hashSynced; hashSynced = true;
    if (readHash() === id) return;
    const url = location.pathname + location.search + "#" + encodeURIComponent(id);
    if (first) history.replaceState(null, "", url); else history.pushState(null, "", url);
  }
  window.addEventListener("hashchange", () => {   // Back/Forward hoặc người dùng sửa địa chỉ
    const id = readHash();
    if (manager.get(id) && id !== manager.currentId) goTo(id);
  });

  $("btn-share").addEventListener("click", async () => {
    const id = manager.currentId;
    if (!id) return;
    const url = location.origin + location.pathname + "#" + encodeURIComponent(id);
    const title = `${manager.current.name} – ${SITE.name}`;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {   // điện thoại: mở bảng chia sẻ
      try { await navigator.share({ title, url }); return; } catch (e) { if (e && e.name === "AbortError") return; }
    }
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; }
    catch (e) {
      const ta = document.createElement("textarea"); ta.value = url; document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch (e2) {} ta.remove();
    }
    showToast(ok ? "Đã copy liên kết tới cảnh này." : "Liên kết cảnh này: " + url, { info: true });
  });

  /* ---------- Home / fullscreen / VR / tự xoay ---------- */
  $("btn-home").addEventListener("click", () => {
    if (manager.currentId === START_SCENE_ID) {
      // Đã ở cảnh đầu: đưa góc nhìn về mặc định
      goHomeView();
    } else goTo(START_SCENE_ID);
  });
  function goHomeView() {
    const d = manager.current, e = tour.cache.get(d.id);
    if (e) e.view.setParameters(tour.initialParams(d));
  }

  const fsSupported = document.fullscreenEnabled || document.webkitFullscreenEnabled;
  function toggleFullscreen() {
    if (!fsSupported) { showToast("Trình duyệt này không hỗ trợ toàn màn hình (iPhone: hãy thêm trang vào Màn hình chính).", { info: true }); return; }
    const isFs = document.fullscreenElement || document.webkitFullscreenElement;
    if (isFs) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen).call(el).catch(() => showToast("Không thể vào toàn màn hình.", { error: true })); }
  }
  function syncFsIcons() {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    document.querySelectorAll("#btn-fullscreen i, #btn-fullscreen-top i").forEach((i) => { i.className = isFs ? "fa-solid fa-compress" : "fa-solid fa-expand"; });
    const label = isFs ? "Thoát toàn màn hình" : "Toàn màn hình";
    $("btn-fullscreen").setAttribute("aria-label", label);
    $("btn-fullscreen-top").querySelector("span").textContent = label;
    setTimeout(() => tour.resize(), 100);
  }
  $("btn-fullscreen").addEventListener("click", toggleFullscreen);
  $("btn-fullscreen-top").addEventListener("click", toggleFullscreen);
  document.addEventListener("fullscreenchange", syncFsIcons);
  document.addEventListener("webkitfullscreenchange", syncFsIcons);

  // Nút VR chỉ bật được trên thiết bị có cảm biến chuyển động
  if (!VRTour.isVRSupported()) {
    $("btn-vr").disabled = true;
    $("btn-vr").title = "Chế độ VR cần thiết bị có cảm biến chuyển động (điện thoại/kính VR)";
  }
  $("btn-vr").addEventListener("click", async () => {
    const ok = await tour.setVR(!tour.isVRActive);
    if (!ok) showToast("Không thể bật chế độ VR: thiết bị chưa hỗ trợ hoặc chưa được cấp quyền cảm biến.", { error: true });
  });

  $("btn-autorotate").addEventListener("click", () => tour.setAutoRotate(!tour.autoRotate));

  /* ---------- Tự chuyển cảnh (bật/tắt) ---------- */
  autoTour = new AutoTour({
    manager, audio, tour, goTo, config: AUTO_TOUR,
    isBlocked: anyModalOpen,
    onToggle: (on) => {
      $("btn-autotour").setAttribute("aria-pressed", on);
      if (on) {
        if (!tour.autoRotate) tour.setAutoRotate(true);   // tiện thể xoay quanh từng cảnh (tắt riêng bằng nút "Tự động xoay")
        showToast("Tự chuyển cảnh: BẬT. Mỗi cảnh xoay đủ một vòng sẽ tự sang cảnh kế tiếp.", { info: true });
      } else showToast("Tự chuyển cảnh: TẮT.", { info: true });
    },
    onEnd: () => showToast("Đã hết hành trình tham quan. Cảm ơn bạn đã ghé thăm!", { info: true }),
  });
  $("btn-autotour").addEventListener("click", () => autoTour.toggle());

  /* ---------- Gợi ý theo thiết bị ---------- */
  function defaultHint() {
    return matchMedia("(pointer: coarse)").matches ? "Chạm và kéo để xoay 360°" : "Kéo chuột để xoay 360°";
  }
  $("hint-text").textContent = defaultHint();
  // Mờ dần gợi ý sau lần kéo đầu tiên
  $("pano").addEventListener("pointerdown", () => setTimeout(() => $("hint").classList.add("is-faded"), 1500), { once: true });

  /* ---------- Header tự thu gọn khi đang thao tác ---------- */
  let idleTimer = null;
  const header = $("header");
  function setHeaderHidden(hide) {
    header.classList.toggle("is-collapsed", hide);
    document.body.classList.toggle("header-hidden", hide);
  }
  $("pano").addEventListener("pointerdown", () => setHeaderHidden(true));
  function reveal() { setHeaderHidden(false); clearTimeout(idleTimer); }
  header.addEventListener("pointerenter", reveal);
  // Di chuột lên mép trên hoặc dừng thao tác 3 giây → hiện lại header
  window.addEventListener("pointermove", (e) => { if (e.clientY < 70) reveal(); });
  $("pano").addEventListener("pointerup", () => { clearTimeout(idleTimer); idleTimer = setTimeout(reveal, 3000); });

  /* ---------- Ẩn / hiện giao diện ----------
   * - Thủ công: nút mắt (hoặc phím H) → ẩn mọi thanh, chỉ còn nút nhỏ để hiện lại.
   * - Tự động: khi đang "Tự động xoay" và không thao tác ~4 giây → mờ dần giao diện;
   *   chạm, di chuột, cuộn hay bấm phím sẽ hiện lại ngay. */
  const IDLE_MS = 4000;
  let uiIdleTimer = null;
  const body = document.body;

  function setUiHidden(hidden) {
    body.classList.toggle("ui-hidden", hidden);
    $("btn-show-ui").hidden = !hidden;
    clearTimeout(uiIdleTimer);
    body.classList.remove("ui-idle");
    if (hidden) $("btn-show-ui").focus({ preventScroll: true });
    else { scheduleIdle(); }
  }

  /** Hẹn giờ tự ẩn: chỉ khi đang tự xoay, chưa ẩn thủ công và bản đồ đang đóng. */
  function scheduleIdle() {
    clearTimeout(uiIdleTimer);
    if (!tour.autoRotate || body.classList.contains("ui-hidden")) return;
    uiIdleTimer = setTimeout(() => {
      if (tour.autoRotate && !anyModalOpen() && $("toast").hidden) body.classList.add("ui-idle");
    }, IDLE_MS);
  }
  function wakeUi() {
    if (body.classList.contains("ui-idle")) body.classList.remove("ui-idle");
    scheduleIdle();
  }
  ["pointermove", "pointerdown", "touchstart", "wheel", "keydown"].forEach((evt) =>
    window.addEventListener(evt, wakeUi, { passive: true }));

  // Đang ẩn thủ công: một cú click/chạm nhanh lên màn hình sẽ hiện lại giao diện.
  // Kéo để xoay (di chuyển > 6px hoặc giữ lâu) không tính là click; bấm hotspot chỉ chuyển cảnh.
  let tap = null;
  $("pano").addEventListener("pointerdown", (e) => {
    tap = body.classList.contains("ui-hidden") && !e.target.closest(".hotspot")
      ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  });
  $("pano").addEventListener("pointerup", (e) => {
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 6 && performance.now() - tap.t < 500) setUiHidden(false);
    tap = null;
  });
  $("pano").addEventListener("pointercancel", () => { tap = null; });

  $("btn-hide-ui").addEventListener("click", () => setUiHidden(true));
  $("btn-show-ui").addEventListener("click", () => setUiHidden(false));

  /* ---------- Toast ---------- */
  let toastTimer = null;
  function showToast(msg, { error = false, info = false, retry = null } = {}) {
    $("toast-text").textContent = msg;
    $("toast").classList.toggle("is-info", info);
    $("toast").hidden = false;
    const rb = $("toast-retry");
    rb.hidden = !retry;
    rb.onclick = retry ? () => { hideToast(); retry(); } : null;
    clearTimeout(toastTimer);
    if (!retry) toastTimer = setTimeout(hideToast, 6000);
  }
  function hideToast() { $("toast").hidden = true; }
  $("toast-close").addEventListener("click", hideToast);

  /* ---------- Phím tắt ---------- */
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!lightbox.hidden) return closeLightbox();
      if (!infoModal.hidden) return closeInfo();
      if (!mapModal.hidden) return closeMap();
    }
    if (anyModalOpen() || /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === "m" || e.key === "M") openMap();
    if (e.key === "f" || e.key === "F") toggleFullscreen();
    if (e.key === "h" || e.key === "H") setUiHidden(!body.classList.contains("ui-hidden"));
    if (e.key === " " && document.activeElement === document.body) { e.preventDefault(); audio.toggle(); }
  });

  /* ---------- Theme ----------
   * Màu khai báo trong css/theme.css. Xem thử theme mẫu bằng  index.html?theme=ngoc-bich  (son-son, xanh-ham).
   * Màu thanh trình duyệt trên điện thoại (meta theme-color) tự lấy theo --charcoal của theme đang dùng. */
  (function applyTheme() {
    try {
      const t = new URLSearchParams(location.search).get("theme");
      if (t && /^[a-z0-9-]+$/.test(t)) document.documentElement.dataset.theme = t;
      const c = getComputedStyle(document.documentElement).getPropertyValue("--charcoal").trim();
      const meta = document.querySelector('meta[name="theme-color"]');
      if (c && meta) meta.setAttribute("content", c);
    } catch (e) { /* không ảnh hưởng chức năng chính */ }
  })();

  /* ---------- Khởi động ---------- */
  renderHeader();
  buildBar();
  buildMap();
  updateBarArrows();
  // Mở thẳng cảnh theo liên kết (#id-cảnh) nếu hợp lệ
  const startId = manager.get(readHash()) ? readHash()
    : manager.get(START_SCENE_ID) ? START_SCENE_ID : (manager.all[0] && manager.all[0].id);
  if (!startId) { showToast("Chưa có cảnh nào trong config.js.", { error: true }); loadingEl.classList.add("is-hidden"); return; }
  /* ---------- Tải trước bản đồ + tải nền các cảnh lazy ---------- */
  let sceneLoading = false;
  // Bản đồ (ảnh sơ đồ) tải ngay từ đầu, chung với màn hình chào, để bấm "Bản đồ" là hiện luôn
  const warmMap = () => (SITE.mapImage ? fetch(SITE.mapImage).then((r) => r.blob()).then(() => { const i = new Image(); i.src = SITE.mapImage; return i.decode && i.decode(); }).catch(() => {}) : Promise.resolve());
  /** Sau khi vào tour: lần lượt tải nốt cảnh lazy theo thứ tự tham quan (từ cảnh đang xem), lúc rảnh. Dừng nếu mạng yếu/tiết kiệm dữ liệu. */
  function startBackgroundLoad() {
    if (typeof BACKGROUND_LOAD !== "undefined" && BACKGROUND_LOAD === false) return;
    const conn = navigator.connection || {};
    if (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || "")) return;
    const all = manager.all, n = all.length, from = Math.max(0, manager.indexOf(manager.currentId)), list = [];
    for (let k = 0; k < n; k++) {
      const s = all[(from + k) % n];
      if (!s.lazy) continue;
      list.push(s.panorama, s.audio, ...(s.images || []).map((m) => m && m.src));
      (s.infoSpots || []).forEach((i) => list.push(i.image, ...(i.images || []).map((m) => m && m.src)));
    }
    const urls = [...new Set(list.filter(Boolean))];
    let i = 0;
    const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 800));
    const next = async () => {
      if (i >= urls.length) return;
      if (sceneLoading || document.hidden || !navigator.onLine) return setTimeout(next, 2000);   // nhường cho thao tác của khách
      try { const r = await fetch(urls[i++], { priority: "low" }); if (r.ok) await r.blob(); } catch (e) { /* bỏ qua tệp lỗi */ }
      idle(next);
    };
    idle(next);
  }

  async function boot() {
    const mapReady = warmMap();
    try {
      if (Splash.enabled) {
        // Tải thật ảnh cảnh mở đầu để thanh tiến trình phản ánh đúng; lần sau đã có trong cache nên gần như tức thì
        const s0 = manager.get(startId);
        Splash.setProgress(0.05, "Đang tải không gian 360°…");
        await Splash.download(heroUrl(s0), (f) => Splash.setProgress(0.05 + f * 0.75, "Đang tải không gian 360°… " + Math.round(f * 100) + "%"));
        Splash.setProgress(0.85, "Đang chuẩn bị nội dung…");
        await Content.warm(s0);
      }
    } catch (err) {
      Splash.fail("Không tải được ảnh của cảnh mở đầu. Kiểm tra kết nối mạng hoặc đường dẫn: " + heroUrl(manager.get(startId)), boot);
      return;
    }
    Splash.busy("Đang dựng không gian 360°…"); // vòng quay nằm ngay trên nút Bắt đầu
    await mapReady;                            // bản đồ phải sẵn sàng trước khi vào tour
    const ok = await goTo(startId);
    loadingEl.classList.add("is-hidden");
    if (!ok) {
      loadingEl.classList.add("is-hidden");
      if (Splash.enabled) Splash.fail("Không dựng được cảnh mở đầu. Hãy thử lại.", boot);
      return;
    }
    Splash.ready(() => { Bgm.start(); if (SPLASH.autoPlayAudio && SPLASH.requireClick !== false) audio.play(); });
    setTimeout(startBackgroundLoad, 3000);     // vào tour xong mới tải nền, tránh tranh băng thông với cảnh đầu
  }
  boot();

  // Để test/debug trong console
  window.__tour = { manager, tour, audio, goTo, autoTour };
  window.__ui = { showToast }; // cho offline.js / debug.js dùng chung hệ thống thông báo
})();
