/**
 * debug.js – Công cụ chỉnh hotspot. CHỈ bật khi mở trang với ?debug=1
 *   ví dụ: http://localhost:5500/index.html?debug=1
 *
 * Cách dùng:
 *  1. Chọn loại điểm: "Chuyển cảnh" (hotspots) hoặc "Thông tin" (infoSpots).
 *     Với chuyển cảnh: chọn "Cảnh đích". Với thông tin: nhập tiêu đề.
 *  2. Click đúng vị trí muốn đặt trên panorama (hoặc kéo tâm + vào đó rồi bấm "Đánh dấu điểm giữa").
 *  3. Bấm "Copy mã" và dán vào cảnh đó trong js/config.js (hotspots / infoSpots).
 *  5. Mở "Bản đồ" → tích "Sửa vị trí điểm": kéo điểm hoặc bấm lên ảnh sơ đồ → "Copy mapPosition" → dán vào config.js.
 *  4. "Copy mapBearing": hướng đang nhìn sẽ được coi là phía TRÊN của sơ đồ (cho la bàn trên bản đồ).
 * Các điểm đã đánh dấu được nhớ trong trình duyệt (localStorage) để không mất khi tải lại trang.
 * Đây là công cụ cho người chỉnh nội dung, khách tham quan không thấy gì nếu không có ?debug=1.
 */
(function () {
  const wanted = /[?&]debug(=1|=true)?(&|#|$)/.test(location.search);
  if (typeof DEBUG_ALLOWED === "undefined" || !DEBUG_ALLOWED) { // bị khóa khi chạy trên tên miền công khai
    if (wanted) {
      const msg = `Chế độ debug đang bị KHÓA trên địa chỉ "${location.hostname}". Muốn dùng: đặt DEBUG_MODE = true trong js/config.js (nhớ trả về "local" trước khi đưa lên mạng) rồi tải lại.`;
      console.warn("[debug] " + msg);
      const tell = () => window.__ui && window.__ui.showToast(msg, { info: true });
      setTimeout(tell, 1500);
    }
    return;
  }
  if (!wanted) return;
  const T = window.__tour;
  if (!T) return;

  const { manager, tour } = T;
  const STORE = "vr-tour-debug-points";
  const r3 = (n) => Math.round(n * 1000) / 1000;
  const normYaw = (y) => { const t = 2 * Math.PI; y = ((y % t) + t) % t; return y > Math.PI ? y - t : y; };

  /** points[sceneId] = [{ kind:"nav"|"info", target, label, yaw, pitch, hs?, el? }] */
  let points = {};
  try { points = JSON.parse(localStorage.getItem(STORE) || "{}"); } catch (e) { points = {}; }
  const save = () => {
    try {
      const clean = {};
      Object.keys(points).forEach((k) => { clean[k] = points[k].map(({ kind, target, label, yaw, pitch }) => ({ kind, target, label, yaw, pitch })); });
      localStorage.setItem(STORE, JSON.stringify(clean));
    } catch (e) { /* bỏ qua nếu localStorage bị chặn */ }
  };

  /* ---------- Giao diện ---------- */
  const panel = document.createElement("aside");
  panel.className = "dbg";
  panel.innerHTML = `
    <h3><span>🛠 Chỉnh hotspot</span><button type="button" id="dbg-exit" title="Thoát chế độ debug">Thoát</button></h3>
    <div class="dbg__read" id="dbg-read"></div>
    <p class="dbg__hint">Click vào panorama để đánh dấu điểm. Bấm vào chấm xanh để xóa nó.</p>
    <label>Loại điểm
      <select id="dbg-kind">
        <option value="nav">Chuyển cảnh (hotspots)</option>
        <option value="info">Thông tin (infoSpots)</option>
      </select>
    </label>
    <label id="dbg-target-wrap">Cảnh đích của hotspot <select id="dbg-target"></select></label>
    <label><span id="dbg-label-text">Nhãn hiển thị</span> <input type="text" id="dbg-label"></label>
    <div class="dbg__row">
      <button type="button" id="dbg-center" class="is-primary">Đánh dấu điểm giữa (+)</button>
    </div>
    <ul class="dbg__list" id="dbg-list"></ul>
    <textarea id="dbg-out" readonly aria-label="Mã hotspot"></textarea>
    <div class="dbg__row">
      <button type="button" id="dbg-copy" class="is-primary">Copy mã</button>
      <button type="button" id="dbg-copy-view">Copy initialView</button>
      <button type="button" id="dbg-copy-bearing">Copy mapBearing</button>
      <button type="button" id="dbg-clear">Xóa điểm cảnh này</button>
    </div>
    <p class="dbg__hint"><a href="qr.html" target="_blank" rel="noopener" style="color:#7fd0de">Tạo / in mã QR từng cảnh →</a></p>`;
  document.body.appendChild(panel);
  const cross = document.createElement("div");
  cross.className = "dbg-cross";
  document.body.appendChild(cross);

  const $ = (id) => panel.querySelector("#" + id);
  const sel = $("dbg-target"), labelIn = $("dbg-label"), out = $("dbg-out"), list = $("dbg-list"), kindSel = $("dbg-kind");
  const kind = () => kindSel.value;

  manager.all.forEach((s) => {
    const o = document.createElement("option");
    o.value = s.id; o.textContent = s.name + "  (" + s.id + ")";
    sel.appendChild(o);
  });
  let labelEdited = false;
  const targetName = () => (manager.get(sel.value) || {}).name || "";
  const autoLabel = () => {
    if (labelEdited) return;
    labelIn.value = kind() === "info" ? "" : "Đi đến " + targetName();
  };
  /** Đổi loại điểm: ẩn/hiện ô "cảnh đích" và đổi ý nghĩa ô nhãn. */
  function applyKind() {
    const info = kind() === "info";
    $("dbg-target-wrap").hidden = info;
    $("dbg-label-text").textContent = info ? "Tiêu đề điểm thông tin" : "Nhãn hiển thị";
    labelIn.placeholder = info ? "Ví dụ: Tấm bia cổ nhất" : "";
    labelEdited = false; autoLabel();
  }
  kindSel.addEventListener("change", applyKind);
  sel.addEventListener("change", () => { labelEdited = false; autoLabel(); });
  labelIn.addEventListener("input", () => { labelEdited = true; });

  /** Chọn sẵn một cảnh đích khác cảnh hiện tại cho tiện. */
  function pickDefaultTarget() {
    const cur = manager.currentId;
    const used = new Set((points[cur] || []).map((p) => p.target));
    const next = manager.all.find((s) => s.id !== cur && !used.has(s.id)) || manager.all.find((s) => s.id !== cur);
    if (next) sel.value = next.id;
    labelEdited = false; autoLabel();
  }

  /* ---------- Điểm đánh dấu trên panorama ---------- */
  function drawMarker(sceneId, p) {
    const entry = tour.cache.get(sceneId);
    if (!entry || p.hs) return;
    const el = document.createElement("button");
    el.type = "button"; el.className = "dbg-marker" + (p.kind === "info" ? " dbg-marker--info" : "");
    el.title = "Bấm để xóa điểm này";
    ["pointerdown", "mousedown", "touchstart"].forEach((e) => el.addEventListener(e, (ev) => ev.stopPropagation()));
    el.addEventListener("click", () => removePoint(sceneId, p));
    p.el = el;
    p.hs = entry.scene.hotspotContainer().createHotspot(el, { yaw: p.yaw, pitch: p.pitch });
  }
  function ensureMarkers(sceneId) {
    (points[sceneId] || []).forEach((p) => drawMarker(sceneId, p));
    renumber(sceneId);
  }
  function renumber(sceneId) { (points[sceneId] || []).forEach((p, i) => { if (p.el) p.el.textContent = i + 1; }); }

  function addPoint(yaw, pitch) {
    const id = manager.currentId;
    if (!id) return;
    const info = kind() === "info";
    if (!info && !sel.value) return;
    const n = (points[id] || []).filter((q) => q.kind === "info").length + 1;
    const p = {
      kind: info ? "info" : "nav",
      target: info ? "" : sel.value,
      label: labelIn.value.trim() || (info ? "Điểm thông tin " + n : "Đi đến " + targetName()),
      yaw: r3(normYaw(yaw)), pitch: r3(pitch),
    };
    (points[id] = points[id] || []).push(p);
    drawMarker(id, p);
    renumber(id); save(); render();
    pickDefaultTarget();
  }
  function removePoint(sceneId, p) {
    points[sceneId] = (points[sceneId] || []).filter((q) => q !== p);
    if (p.hs) { try { tour.cache.get(sceneId).scene.hotspotContainer().destroyHotspot(p.hs); } catch (e) {} }
    renumber(sceneId); save(); render();
  }

  /* ---------- Hiển thị danh sách & mã ---------- */
  function snippet() {
    const id = manager.currentId, arr = points[id] || [];
    if (!arr.length) return "// Chưa có điểm nào ở cảnh \"" + id + "\".\n// Click lên panorama để đánh dấu.";
    const nav = arr.filter((p) => p.kind !== "info"), info = arr.filter((p) => p.kind === "info");
    const slug = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "diem";
    let out = `// Cảnh: ${id}`;
    if (nav.length) out += `\nhotspots: [\n${nav.map((p) => `    { targetScene: "${p.target}", label: ${JSON.stringify(p.label)}, yaw: ${p.yaw}, pitch: ${p.pitch} },`).join("\n")}\n],`;
    if (info.length) out += `\ninfoSpots: [\n${info.map((p) => `    { id: "${slug(p.label)}", title: ${JSON.stringify(p.label)}, textFile: "assets/content/<id-cảnh>--${slug(p.label)}.txt", image: "assets/images/info-${slug(p.label)}.jpg", yaw: ${p.yaw}, pitch: ${p.pitch} },`).join("\n")}\n],`;
    return out;
  }
  function render() {
    const id = manager.currentId, arr = points[id] || [];
    list.innerHTML = "";
    arr.forEach((p, i) => {
      const li = document.createElement("li");
      li.innerHTML = "<b>" + (i + 1) + "</b><span></span><button type=\"button\" aria-label=\"Xóa\">✕</button>";
      li.querySelector("span").textContent = (p.kind === "info" ? `ⓘ ${p.label}` : `→ ${p.target}`) + `  y:${p.yaw} p:${p.pitch}`;
      li.querySelector("button").addEventListener("click", () => removePoint(id, p));
      list.appendChild(li);
    });
    out.value = snippet();
  }

  async function copy(text, okMsg) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; }
    catch (e) {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch (e2) {} ta.remove();
    }
    window.__ui.showToast(ok ? okMsg : "Không copy được, hãy bôi đen và copy thủ công trong ô mã.", { info: ok, error: !ok });
  }

  $("dbg-copy").addEventListener("click", () => copy(out.value, "Đã copy mã. Dán vào cảnh tương ứng trong config.js."));
  $("dbg-copy-bearing").addEventListener("click", () => {
    const v = tour.viewer.view();
    copy(`mapBearing: ${r3(normYaw(v.yaw()))},`, "Đã copy mapBearing: hướng đang nhìn = phía TRÊN của sơ đồ. Dán vào cảnh này trong config.js.");
  });
  $("dbg-copy-view").addEventListener("click", () => {
    const v = tour.viewer.view();
    copy(`initialView: { yaw: ${r3(v.yaw())}, pitch: ${r3(v.pitch())}, fov: ${r3(v.fov())} },`, "Đã copy initialView của cảnh này.");
  });
  $("dbg-clear").addEventListener("click", () => { (points[manager.currentId] || []).slice().forEach((p) => removePoint(manager.currentId, p)); });
  $("dbg-center").addEventListener("click", () => { const v = tour.viewer.view(); addPoint(v.yaw(), v.pitch()); });
  $("dbg-exit").addEventListener("click", () => { location.href = location.pathname; });

  /* ---------- Click lên panorama → lấy tọa độ ---------- */
  const pano = document.getElementById("pano");
  let down = null;
  pano.addEventListener("pointerdown", (e) => {
    down = e.target.closest(".hotspot, .dbg-marker") ? null : { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  pano.addEventListener("pointerup", (e) => {
    if (!down) return;
    const quick = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 500;
    down = null;
    if (!quick) return; // là thao tác kéo xoay, không phải click
    const rect = pano.getBoundingClientRect();
    const c = tour.viewer.view().screenToCoordinates({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    if (c && isFinite(c.yaw)) addPoint(c.yaw, c.pitch);
  });


  /* ---------- Sửa vị trí điểm trên sơ đồ (mapPosition) ---------- */
  (function mapEditor() {
    const stage = document.getElementById("map-stage"), img = document.getElementById("map-img");
    const pts = document.getElementById("map-points"), lines = document.getElementById("map-lines");
    if (!stage || !pts) return;
    const bar = document.createElement("div");
    bar.className = "dbg-mapbar";
    bar.innerHTML = `<label><input type="checkbox" id="dbg-map-edit"> Sửa vị trí điểm (debug)</label>
      <span id="dbg-map-info">Kéo từng điểm, hoặc bấm vào chỗ trống để đặt điểm của cảnh đang xem.</span>
      <button type="button" id="dbg-map-copy">Copy mapPosition</button>`;
    stage.parentNode.insertBefore(bar, stage.nextSibling);
    const edit = bar.querySelector("#dbg-map-edit"), info = bar.querySelector("#dbg-map-info");
    const r1 = (n) => Math.round(n * 10) / 10;
    const clamp = (n) => Math.max(0, Math.min(100, n));
    const pct = (e) => { const r = img.getBoundingClientRect(); return { x: r1(clamp(((e.clientX - r.left) / r.width) * 100)), y: r1(clamp(((e.clientY - r.top) / r.height) * 100)) }; };

    function place(id, pos) {
      const sc = manager.get(id); if (!sc) return;
      const old = sc.mapPosition || pos;
      lines.querySelectorAll("line").forEach((ln) => {
        if (+ln.getAttribute("x1") === old.x && +ln.getAttribute("y1") === old.y) { ln.setAttribute("x1", pos.x); ln.setAttribute("y1", pos.y); }
        if (+ln.getAttribute("x2") === old.x && +ln.getAttribute("y2") === old.y) { ln.setAttribute("x2", pos.x); ln.setAttribute("y2", pos.y); }
      });
      sc.mapPosition = { x: pos.x, y: pos.y };
      const el = pts.querySelector(`[data-id="${id}"]`);
      if (el) { el.style.left = pos.x + "%"; el.style.top = pos.y + "%"; }
      info.textContent = `${sc.name}: x ${pos.x}, y ${pos.y}`;
    }

    // Chặn "bấm điểm → chuyển cảnh" khi đang ở chế độ sửa
    pts.addEventListener("click", (e) => { if (edit.checked) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    let drag = null;
    pts.addEventListener("pointerdown", (e) => {
      const b = e.target.closest(".map__pt"); if (!edit.checked || !b) return;
      drag = b.dataset.id; b.setPointerCapture(e.pointerId); e.preventDefault();
    });
    pts.addEventListener("pointermove", (e) => { if (drag) place(drag, pct(e)); });
    pts.addEventListener("pointerup", () => { drag = null; });
    stage.addEventListener("click", (e) => { if (edit.checked && !e.target.closest(".map__pt")) place(manager.currentId, pct(e)); });
    edit.addEventListener("change", () => stage.classList.toggle("is-editing", edit.checked));
    bar.querySelector("#dbg-map-copy").addEventListener("click", () => {
      const txt = manager.all.filter((sc) => sc.mapPosition)
        .map((sc) => `// ${sc.id}\nmapPosition: { x: ${sc.mapPosition.x}, y: ${sc.mapPosition.y} },`).join("\n");
      copy(txt, "Đã copy mapPosition của tất cả cảnh. Dán từng dòng vào cảnh tương ứng trong config.js.");
    });
  })();

  /* ---------- Số liệu góc nhìn theo thời gian thực ---------- */
  const read = $("dbg-read");
  let last = "";
  (function loop() {
    const v = tour.viewer.view();
    if (v && manager.current) {
      const txt = `cảnh: ${manager.currentId}\nyaw ${r3(v.yaw())}  pitch ${r3(v.pitch())}  fov ${r3(v.fov())}`;
      if (txt !== last) { read.textContent = txt; read.style.whiteSpace = "pre"; last = txt; }
    }
    requestAnimationFrame(loop);
  })();

  manager.onChange((scene) => { ensureMarkers(scene.id); render(); pickDefaultTarget(); applyKind(); });
  if (manager.currentId) { ensureMarkers(manager.currentId); render(); }
  pickDefaultTarget();
  applyKind();
  window.__ui.showToast("Chế độ chỉnh hotspot đang bật (?debug=1). Click lên panorama để đánh dấu.", { info: true });
})();
