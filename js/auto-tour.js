/**
 * auto-tour.js – Chế độ "Tự chuyển cảnh" (bật/tắt bằng nút).
 *
 * Khi BẬT:
 *  - Mỗi cảnh tự phát thuyết minh (người dùng đã chủ động bấm nút nên trình duyệt cho phép phát).
 *  - Cảnh 360°: tự xoay và chuyển sang cảnh kế sau khi xoay ĐỦ 1 VÒNG (config.turns, mặc định 1) + nghỉ `endPauseMs`.
 *    Thuyết minh vẫn phát song song nhưng KHÔNG quyết định lúc chuyển cảnh. Tốc độ vòng xoay = VIEW.autoRotateSpeed.
 *    Nếu người xem kéo ảnh làm dừng xoay, sau 3 giây đứng yên tour tự xoay tiếp; các góc đã được kéo tới vẫn tính vào vòng.
 *  - Cảnh ảnh phẳng (không xoay được): thuyết minh xong → nghỉ `endPauseMs` → sang cảnh kế;
 *    không có audio / audio lỗi / bị chặn → ở lại `dwellMs`.
 *  - Đến cảnh cuối: dừng (hoặc quay về đầu nếu config.loop = true).
 *  - Bản đồ, thẻ thông tin đang mở thì tạm hoãn chuyển cảnh.
 * "Tự xoay" trong từng cảnh là nút riêng (VRTour.setAutoRotate), không phụ thuộc module này.
 * Người dùng vẫn tự bấm hotspot/thumbnail/bản đồ được; tour sẽ tiếp tục từ cảnh vừa chọn.
 */
class AutoTour {
  /**
   * @param {object} o { manager, audio, tour, goTo(id)→Promise<boolean>, isBlocked()→bool,
   *                     config:{dwellMs,endPauseMs,loop}, onToggle(on), onEnd() }
   */
  constructor(o) {
    Object.assign(this, o);
    this.on = false;
    this.timer = null;
    this.run = 0; // tăng mỗi lần đổi cảnh/tắt bật để bỏ qua các kết quả bất đồng bộ cũ
  }

  toggle() { this.set(!this.on); }

  set(on) {
    if (on === this.on) return;
    this.on = on;
    this.clearTimer();
    this.run++;
    this.onToggle(on);
    if (on) this.onSceneChanged(); // bắt đầu ngay từ cảnh đang xem
  }

  /** app.js gọi mỗi khi một cảnh mới đã hiển thị. */
  async onSceneChanged() {
    if (!this.on) return;
    this.clearTimer();
    this.rotMode = false;
    const my = ++this.run;
    const ok = await this.audio.play(); // true nếu bắt đầu phát được
    if (my !== this.run || !this.on) return;
    const cur = this.manager.get(this.manager.currentId);
    if (cur && cur.panorama) { this.watchRotation(my); return; } // cảnh 360°: sang cảnh kế sau 1 vòng xoay
    // Cảnh ảnh phẳng: không phát được (không có audio, lỗi, bị chặn) → chờ dwellMs rồi đi tiếp
    if (!ok) this.schedule(this.config.dwellMs);
    // Nếu phát được: chờ sự kiện onAudioEnded / onAudioFail
  }

  /** Đo góc đã quay (cộng dồn, không phân biệt tự xoay hay người xem kéo); đủ `turns` vòng thì hẹn sang cảnh kế. */
  watchRotation(my) {
    const tour = this.tour, need = 2 * Math.PI * (this.config.turns || 1), TICK = 250;
    let last = tour.viewer.view().yaw(), total = 0, still = 0;
    if (!tour.autoRotate) tour.setAutoRotate(true);
    this.rotMode = true;   // cảnh này chuyển theo vòng xoay: bỏ qua sự kiện kết thúc audio
    this.poll = setInterval(() => {
      if (my !== this.run || !this.on) { this.clearTimer(); return; }
      const y = tour.viewer.view().yaw();
      const d = Math.atan2(Math.sin(y - last), Math.cos(y - last)); // góc lệch chuẩn hoá về (-π, π]
      last = y; total += Math.abs(d);
      still = Math.abs(d) < 1e-4 ? still + TICK : 0;
      if (!tour.autoRotate && still >= 3000 && !this.isBlocked()) tour.setAutoRotate(true); // người xem thả tay → xoay tiếp
      if (total >= need) { this.clearTimer(); this.schedule(this.config.endPauseMs); }
    }, TICK);
  }

  onAudioEnded() { if (this.on && !this.rotMode) this.schedule(this.config.endPauseMs); }
  onAudioFail() { if (this.on && !this.rotMode) this.schedule(this.config.dwellMs); }

  schedule(ms) {
    this.clearTimer();
    this.timer = setTimeout(() => this.next(), ms);
  }
  clearTimer() { clearTimeout(this.timer); this.timer = null; clearInterval(this.poll); this.poll = null; }

  async next() {
    if (!this.on) return;
    if (this.isBlocked()) return this.schedule(2000); // đang xem bản đồ / thẻ thông tin
    const list = this.manager.all, from = this.manager.currentId;
    const n = list.length, start = this.manager.indexOf(from);
    for (let k = 1; k < n; k++) {
      const idx = start + k;
      if (idx >= n && !this.config.loop) break;     // hết hành trình
      const target = list[idx % n];
      // includeGroupViews=false: bỏ qua các góc nhìn phụ, chỉ đi qua cảnh chính của mỗi địa điểm
      if (this.config.includeGroupViews === false && target.group && !this.manager.isHead(target)) continue;
      const ok = await this.goTo(target.id);
      if (!this.on) return;
      if (ok) return;                                // onSceneChanged sẽ lo phần còn lại
      if (this.manager.currentId !== from) return;   // người dùng tự chuyển cảnh khác trong lúc đợi
      // ảnh cảnh đó lỗi → bỏ qua, thử cảnh kế nữa
    }
    this.set(false);
    this.onEnd();
  }
}
