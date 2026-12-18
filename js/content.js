/**
 * content.js – Nạp nội dung chữ (mô tả cảnh, thẻ thông tin) từ file .txt riêng.
 *  - Scene: `descriptionFile` (dự phòng: `description` viết thẳng trong config).
 *  - Điểm thông tin: `textFile` (dự phòng: `text`).
 * Mỗi file chỉ tải một lần trong phiên (lưu trong bộ nhớ); lần sau mở lại cảnh là có ngay.
 * Chế độ offline: các file này được service worker tải trước cùng ảnh/audio.
 * Định dạng: văn bản thuần, ngắt đoạn bằng MỘT DÒNG TRỐNG.
 */
const Content = (function () {
  const cache = new Map(); // url -> Promise<string>

  function load(url) {
    if (!cache.has(url)) {
      const p = fetch(url)
        .then((r) => { if (!r.ok) throw new Error(r.status + " " + url); return r.text(); })
        .then((t) => t.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim());
      p.catch(() => cache.delete(url)); // lỗi thì cho phép thử lại lần sau
      cache.set(url, p);
    }
    return cache.get(url);
  }

  /** Đã có sẵn trong bộ nhớ chưa (để khỏi hiện "đang tải" nhấp nháy). */
  const ready = (url) => cache.has(url);

  /** Trả về chuỗi nội dung, hoặc null nếu không có file lẫn bản viết sẵn / tải lỗi. */
  async function pick(file, inline) {
    if (file) {
      try { return await load(file); }
      catch (e) { console.warn("[content] Không tải được " + file + (inline ? " – dùng bản viết sẵn trong config" : "")); }
    }
    return inline != null && inline !== "" ? String(inline) : null;
  }

  return {
    load, ready, pick,
    description: (scene) => pick(scene.descriptionFile, scene.description),
    infoText: (spot) => pick(spot.textFile, spot.text),
    /** Tải sẵn nội dung chữ của một cảnh (mô tả + các thẻ thông tin). */
    warm(scene) {
      const urls = [scene.descriptionFile, ...(scene.infoSpots || []).map((i) => i.textFile)].filter(Boolean);
      return Promise.all(urls.map((u) => load(u).catch(() => null)));
    },
  };
})();
