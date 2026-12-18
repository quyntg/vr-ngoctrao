/**
 * scene-manager.js – Quản lý dữ liệu cảnh và trạng thái cảnh hiện tại.
 * Không biết gì về Marzipano hay DOM; chỉ giữ dữ liệu + phát sự kiện đổi cảnh.
 */
class SceneManager {
  constructor(scenesData) {
    this.scenes = scenesData;
    this.byId = new Map(scenesData.map((s) => [s.id, s]));
    this.currentId = null;
    this.listeners = [];
    this.scenes.forEach((s) => { if (!s.thumbnail && !s.panorama && s.images && s.images[0]) s.thumbnail = s.images[0].src; }); // cảnh ảnh phẳng: lấy ảnh đầu làm thumbnail
    this.validate();
  }

  /** Cảnh ảnh phẳng: khai báo `images` mà không có `panorama`. */
  static isGallery(s) { return !!s && !s.panorama && Array.isArray(s.images) && s.images.length > 0; }

  /** Cảnh báo sớm khi cấu hình sai (hotspot trỏ tới cảnh không tồn tại...). */
  validate() {
    this.scenes.forEach((s) => {
      if (!s.panorama && !SceneManager.isGallery(s)) console.warn(`[config] Cảnh "${s.id}" cần có panorama (ảnh 360°) hoặc images (ảnh phẳng).`);
      if (!s.descriptionFile && !s.description && !s.group) console.warn(`[config] Cảnh "${s.id}" chưa có descriptionFile/description.`);
      (s.hotspots || []).forEach((h) => {
        if (!this.byId.has(h.targetScene)) {
          console.warn(`[config] Hotspot "${h.label}" của cảnh "${s.id}" trỏ tới cảnh không tồn tại: ${h.targetScene}`);
        }
      });
    });
  }

  get(id) { return this.byId.get(id); }
  get current() { return this.byId.get(this.currentId); }
  get all() { return this.scenes; }

  /** Đăng ký callback (scene, previousScene) mỗi khi đổi cảnh. */
  onChange(fn) { this.listeners.push(fn); }

  /** Đặt cảnh hiện tại và thông báo cho các module khác. */
  setCurrent(id) {
    if (!this.byId.has(id) || id === this.currentId) return false;
    const prev = this.current || null;
    this.currentId = id;
    this.listeners.forEach((fn) => fn(this.current, prev));
    return true;
  }

  /** Các cảnh cùng nhóm với `s` (theo thứ tự trong config). Cảnh không thuộc nhóm → chỉ chính nó. */
  groupOf(s) { return s && s.group ? this.scenes.filter((x) => x.group === s.group) : [s]; }
  /** Cảnh đầu tiên của nhóm = "cảnh chính", đại diện nhóm trên thanh thumbnail. */
  head(s) { return this.groupOf(s)[0]; }
  isHead(s) { return this.head(s) === s; }

  indexOf(id) { return this.scenes.findIndex((s) => s.id === id); }
}
