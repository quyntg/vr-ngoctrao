/**
 * perf.js – Bảng đo hiệu năng. CHỈ bật khi mở trang với ?perf=1 (an toàn để dùng cả trên điện thoại, tên miền thật).
 * Mục đích: phân biệt giật lag do MÁY (không có tăng tốc đồ họa, GPU yếu) hay do WEB (hiệu ứng kính mờ, ảnh quá lớn…).
 *  - Hiện FPS, độ trễ khung hình (p95), số khung bị giật, thông tin GPU / kích thước ảnh / độ phân giải canvas.
 *  - "Chạy kiểm tra tự động" (~20 giây): tự xoay và đo lần lượt 4 cấu hình, rồi đưa ra kết luận bằng chữ.
 *  - Có thanh trượt thử tốc độ tự xoay; chốt giá trị ưng ý vào VIEW.autoRotateSpeed trong config.js.
 */
(function () {
  if (!/[?&]perf(=1|=true)?(&|#|$)/.test(location.search)) return;
  const T = window.__tour;
  if (!T) return;
  const body = document.body;

  /* ---------- Thông tin máy / GPU ---------- */
  function gpuInfo() {
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
      if (!gl) return { renderer: "Không có WebGL", software: true, maxTex: 0 };
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      return { renderer, software: /swiftshader|llvmpipe|software|basic render|softpipe/i.test(renderer), maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) };
    } catch (e) { return { renderer: "?", software: false, maxTex: 0 }; }
  }
  const gpu = gpuInfo();

  /* ---------- Đo khung hình ---------- */
  let times = [], last = performance.now(), running = true;
  (function tick(now) {
    if (!running) return;
    times.push(now - last); last = now;
    if (times.length > 600) times.shift();
    requestAnimationFrame(tick);
  })(performance.now());
  requestAnimationFrame(function () {});

  function stats(sample) {
    const a = sample.slice().sort((x, y) => x - y);
    if (!a.length) return { fps: 0, p95: 0, jank: 0 };
    const avg = a.reduce((s, v) => s + v, 0) / a.length;
    return { fps: 1000 / avg, p95: a[Math.floor(a.length * 0.95)] || a[a.length - 1], jank: a.filter((v) => v > 33.4).length };
  }

  /* ---------- Giao diện ---------- */
  const style = document.createElement("style");
  style.textContent = `
    .perf { position: fixed; z-index: 90; left: 12px; bottom: 12px; width: 300px; max-height: calc(100vh - 24px); overflow: auto; padding: 12px; border-radius: 14px; font: 12px/1.5 ui-monospace, Menlo, Consolas, monospace; color: #e8e8e8; background: rgba(8,10,12,.88); border: 1px solid #5fb8c8; }
    .perf h3 { font: 600 13px system-ui, sans-serif; color: #7fd0de; margin: 0 0 6px; display: flex; justify-content: space-between; }
    .perf b.ok { color: #7fe08a; } .perf b.warn { color: #f0c060; } .perf b.bad { color: #f08070; }
    .perf label { display: flex; gap: 6px; align-items: center; margin: 3px 0; cursor: pointer; }
    .perf button { margin: 6px 6px 0 0; padding: 5px 10px; border-radius: 8px; border: 1px solid #5fb8c8; background: transparent; color: #7fd0de; cursor: pointer; font: inherit; }
    .perf button:disabled { opacity: .5; cursor: progress; }
    .perf hr { border: 0; border-top: 1px solid #333; margin: 8px 0; }
    .perf .verdict { white-space: pre-wrap; color: #fff; }
    body.perf-noblur *, body.perf-noblur *::before, body.perf-noblur *::after { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
    body.perf-nofx *, body.perf-nofx *::before, body.perf-nofx *::after { animation: none !important; }`;
  document.head.appendChild(style);

  const box = document.createElement("div");
  box.className = "perf";
  box.innerHTML = `<h3><span>Đo hiệu năng</span><button type="button" id="pf-close" style="margin:0;padding:0 8px">×</button></h3>
    <div id="pf-live"></div><hr>
    <div id="pf-info"></div><hr>
    <label><input type="checkbox" id="pf-blur"> Tắt hiệu ứng kính mờ (blur)</label>
    <label><input type="checkbox" id="pf-fx"> Tắt hiệu ứng nhấp nháy hotspot</label>
    <label><input type="checkbox" id="pf-ui"> Ẩn toàn bộ giao diện</label>
    <label>Tốc độ tự xoay <input type="range" id="pf-speed" min="0.02" max="0.6" step="0.01" style="flex:1"> <span id="pf-speed-v"></span></label>
    <button type="button" id="pf-run">Chạy kiểm tra tự động (~20 giây)</button>
    <div class="verdict" id="pf-verdict"></div>`;
  document.body.appendChild(box);
  const $ = (id) => box.querySelector("#" + id);

  $("pf-close").onclick = () => { running = false; box.remove(); body.classList.remove("perf-noblur", "perf-nofx"); };
  $("pf-blur").onchange = (e) => body.classList.toggle("perf-noblur", e.target.checked);
  $("pf-fx").onchange = (e) => body.classList.toggle("perf-nofx", e.target.checked);
  $("pf-ui").onchange = (e) => body.classList.toggle("ui-hidden", e.target.checked);
  const spd = $("pf-speed");
  spd.value = VIEW.autoRotateSpeed;
  const showSpd = () => { $("pf-speed-v").textContent = (+spd.value).toFixed(2) + " rad/s ≈ " + Math.round((spd.value * 180) / Math.PI) + "°/s, 1 vòng " + Math.round((2 * Math.PI) / spd.value) + "s"; };
  showSpd();
  spd.oninput = () => { VIEW.autoRotateSpeed = +spd.value; showSpd(); if (T.tour.autoRotate) T.tour.startAutoRotate(); };

  const cls = (v, good, warn, inv) => (inv ? (v <= good ? "ok" : v <= warn ? "warn" : "bad") : (v >= good ? "ok" : v >= warn ? "warn" : "bad"));
  let pano = { w: 0, h: 0 };
  function loadPanoInfo() {
    const d = T.tour.currentData; if (!d) return;
    const im = new Image(); im.onload = () => { pano = { w: im.naturalWidth, h: im.naturalHeight, url: d.panorama }; };
    im.src = d.panorama;
  }
  loadPanoInfo(); T.manager.onChange(loadPanoInfo);

  function render() {
    const s = stats(times.slice(-90));
    $("pf-live").innerHTML = `FPS <b class="${cls(s.fps, 55, 40)}">${s.fps.toFixed(0)}</b>   khung chậm nhất 5%: <b class="${cls(s.p95, 20, 34, true)}">${s.p95.toFixed(0)} ms</b>   khung giật: <b class="${s.jank ? "warn" : "ok"}">${s.jank}</b>/90<br>Đang tự xoay: ${T.tour.autoRotate ? "có" : "không (FPS chỉ có ý nghĩa khi đang xoay/kéo)"}`;
    const canvas = document.querySelector("#pano canvas");
    const dpr = window.devicePixelRatio || 1;
    const over = pano.w && gpu.maxTex && pano.w > gpu.maxTex;
    $("pf-info").innerHTML =
      `GPU: <b class="${gpu.software ? "bad" : "ok"}">${gpu.renderer}</b>${gpu.software ? "<br>→ Đang vẽ bằng CPU (không có tăng tốc phần cứng)" : ""}<br>` +
      `Texture tối đa: ${gpu.maxTex}px<br>` +
      `Ảnh cảnh này: ${pano.w ? pano.w + "×" + pano.h : "…"}${over ? ' <b class="bad">(vượt giới hạn GPU!)</b>' : ""}<br>` +
      `Canvas: ${canvas ? canvas.width + "×" + canvas.height : "?"}  (DPR ${dpr})` +
      (navigator.hardwareConcurrency ? `<br>CPU: ${navigator.hardwareConcurrency} luồng` : "") +
      (performance.memory ? `<br>JS heap: ${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB` : "");
  }
  setInterval(render, 500); render();

  /* ---------- Kiểm tra tự động ---------- */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function measure(ms) {
    times = [];
    const keep = setInterval(() => window.dispatchEvent(new Event("pointermove")), 700); // giữ giao diện hiện (không bị tự ẩn khi xoay)
    await sleep(800); times = [];
    await sleep(ms);
    clearInterval(keep);
    return stats(times);
  }
  $("pf-run").onclick = async () => {
    const btn = $("pf-run"), out = $("pf-verdict");
    btn.disabled = true; out.textContent = "";
    const prev = { blur: $("pf-blur").checked, fx: $("pf-fx").checked, ui: $("pf-ui").checked, rot: T.tour.autoRotate };
    const set = (blur, fx, ui) => { body.classList.toggle("perf-noblur", blur); body.classList.toggle("perf-nofx", fx); body.classList.toggle("ui-hidden", ui); };
    const steps = [["Đầy đủ giao diện (như khách thấy)", false, false, false], ["Tắt kính mờ", true, false, false], ["Tắt kính mờ + hotspot nhấp nháy", true, true, false], ["Ẩn hết giao diện (chỉ còn ảnh 360°)", true, true, true]];
    T.tour.setAutoRotate(true);
    const res = [];
    for (let i = 0; i < steps.length; i++) {
      out.textContent = `Đang đo ${i + 1}/${steps.length}: ${steps[i][0]}…`;
      set(steps[i][1], steps[i][2], steps[i][3]);
      res.push(await measure(4000));
    }
    set(prev.blur, prev.fx, prev.ui); T.tour.setAutoRotate(prev.rot);
    btn.disabled = false;
    out.textContent = verdict(steps, res);
  };

  function verdict(steps, r) {
    const f = r.map((x) => x.fps);
    let msg = steps.map((s, i) => `${s[0]}: ${f[i].toFixed(0)} FPS (khung chậm 5%: ${r[i].p95.toFixed(0)} ms)`).join("\n") + "\n\nKẾT LUẬN: ";
    const smooth = f[0] >= 52 && r[0].p95 <= 24;
    if (gpu.software) msg += "MÁY. Trình duyệt đang vẽ bằng CPU (" + gpu.renderer + "). Bật \"Dùng tăng tốc phần cứng\" trong cài đặt trình duyệt, cập nhật driver card đồ họa, hoặc thử trình duyệt khác.";
    else if (pano.w && gpu.maxTex && pano.w > gpu.maxTex) msg += "ẢNH. Panorama (" + pano.w + "px) lớn hơn giới hạn GPU (" + gpu.maxTex + "px) nên có thể đen/giật. Nén ảnh xuống ≤ " + gpu.maxTex + "px (tools/optimize-assets.py --pano-width " + gpu.maxTex + ").";
    else if (smooth) msg += "Mượt (≥ 52 FPS). Web không phải thủ phạm; nếu vẫn thấy giật có thể do thiết bị khác (đang mở nhiều tab, DevTools đang bật, chế độ tiết kiệm pin…).";
    else if (f[1] > f[0] * 1.25) msg += "WEB – hiệu ứng kính mờ (blur) đang làm nặng máy này. Có thể giảm: đặt --glass độ đục cao hơn và bỏ backdrop-filter (nhờ mình sửa).";
    else if (f[2] > f[1] * 1.25 || f[3] > f[2] * 1.25) msg += "WEB – phần giao diện/hiệu ứng làm chậm. Nhờ mình rút gọn.";
    else if (f[3] < 45) msg += "ẢNH/GPU. Ngay cả khi ẩn hết giao diện vẫn chậm → GPU yếu hoặc ảnh quá nặng. Thử ảnh nhỏ hơn (6144px hoặc 4096px) bằng tools/optimize-assets.py; nếu nhanh hẳn lên là do kích thước ảnh. Chậm cả với ảnh nhỏ → do máy.";
    else msg += "Không rõ nguyên nhân nổi bật (FPS khá nhưng không mượt hoàn toàn). Thử đo lại khi tắt các tab/ứng dụng khác.";
    return msg;
  }
})();
