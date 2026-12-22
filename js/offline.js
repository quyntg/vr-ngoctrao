/**
 * offline.js – Đăng ký service worker, hiển thị tiến trình tải trước và thông báo trạng thái offline.
 * Service worker chỉ chạy trên https:// hoặc http://localhost (Live Server là localhost nên dùng được).
 */
(function () {
  // ?reset=1 : gỡ service worker + xóa toàn bộ cache của trang này rồi tải lại (dùng khi trình duyệt cứ hiện bản cũ)
  if (/[?&]reset=1\b/.test(location.search) && "serviceWorker" in navigator) {
    Promise.all([
      navigator.serviceWorker.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.unregister()))),
      window.caches ? caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))) : null,
    ]).catch(() => {}).then(() => { location.replace(location.pathname + location.search.replace(/([?&])reset=1&?/, "$1").replace(/[?&]$/, "") + location.hash); });
    return;
  }

  const chip = document.getElementById("dl-chip");
  const bar = document.getElementById("dl-bar");
  const ui = () => window.__ui || { showToast() {} };

 if ("serviceWorker" in navigator) {
  let accepted = false;

  const showUpdate = (reg) => {
    if (document.getElementById("sw-update")) return;
    const btn = document.createElement("button");
    btn.id = "sw-update";
    btn.textContent = "Có phiên bản mới – Bấm để cập nhật";
    btn.style.cssText = "position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:99999;padding:12px 18px;border:0;border-radius:8px;background:#222;color:#fff;cursor:pointer";
    btn.onclick = () => {
      accepted = true;
      btn.disabled = true;
      if (reg.waiting) reg.waiting.postMessage("SKIP_WAITING");
      else location.reload();
    };
    document.body.appendChild(btn);
  };

  const watch = (reg, worker) => {
    if (!worker) return;
    worker.addEventListener("statechange", () => {
      // có controller = đây là bản cập nhật, không phải lần cài đầu
      if (worker.state === "installed" && navigator.serviceWorker.controller) showUpdate(reg);
    });
  };

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (accepted) location.reload();
  });

  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg);
    watch(reg, reg.installing);
    reg.addEventListener("updatefound", () => watch(reg, reg.installing));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update().catch(() => {});
    });
  });
}
  if (!window.isSecureContext) {
    console.info("[offline] Cần https hoặc localhost để dùng chế độ offline (không chạy được với file://).");
    return;
  }

  const hadController = !!navigator.serviceWorker.controller; // true = đây là lần mở lại hoặc cập nhật

  function showProgress(done, total) {
    const pct = total ? Math.round((done / total) * 100) : 0;
    chip.hidden = false; bar.hidden = false;
    chip.textContent = `Đang tải để dùng offline… ${done}/${total} (${pct}%)`;
    window.dispatchEvent(new CustomEvent("offline-progress", { detail: { done, total } }));
    bar.style.setProperty("--dl", pct + "%");
  }
  function hideProgress() { chip.hidden = true; bar.hidden = true; }

  navigator.serviceWorker.addEventListener("message", (e) => {
    const m = e.data || {};
    if (m.type === "progress") showProgress(m.done, m.total);
    if (m.type === "done") {
      hideProgress();
      window.dispatchEvent(new CustomEvent("offline-done"));
      // Xin trình duyệt giữ dữ liệu lâu dài (không tự xóa khi thiếu bộ nhớ)
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      if (!m.fresh) return; // chỉ báo khi vừa tải xong, không báo mỗi lần mở lại
      if (m.failed && m.failed.length) {
        ui().showToast(`Đã lưu offline nhưng ${m.failed.length} tệp không tải được: ${m.failed.slice(0, 3).join(", ")}${m.failed.length > 3 ? "…" : ""}. Kiểm tra đường dẫn trong config.js.`, { error: true });
      } else if (hadController) {
        ui().showToast("Đã cập nhật nội dung mới. Tải lại trang (F5) để áp dụng.", { info: true });
      } else {
        ui().showToast(`Đã tải xong ${m.total} tệp. Từ giờ có thể dùng không cần mạng.`, { info: true });
      }
    }
  });

  // updateViaCache:"none" → luôn hỏi server bản mới của sw.js và config.js (nếu không, ASSET_VERSION mới có thể bị bỏ sót do cache HTTP)
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(() => navigator.serviceWorker.ready).then((reg) => {
    // Hỏi lại trạng thái (trường hợp đã tải xong từ trước) để ẩn thanh tiến trình
    if (reg.active) reg.active.postMessage({ type: "status" });
    reg.update().catch(() => {}); // mỗi lần mở trang có mạng: kiểm tra nội dung mới
  }).catch((err) => console.warn("[offline] Không đăng ký được service worker:", err));

  // Báo khi mất/có mạng
  window.addEventListener("offline", () => ui().showToast("Bạn đang offline. Tour vẫn hoạt động bình thường.", { info: true }));
  window.addEventListener("online", () => ui().showToast("Đã có mạng trở lại.", { info: true }));
})();
