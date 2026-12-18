/**
 * audio-player.js – Trình phát thuyết minh (HTML5 Audio).
 * Chỉ có MỘT đối tượng Audio duy nhất nên không bao giờ phát chồng nhiều audio.
 */
class AudioPlayer {
  /**
   * @param {object} els  { play, mute, progress, current, duration, listenBtn, status }
   * @param {object} cb   { onEnded(), onError() } – gọi khi thuyết minh kết thúc / không tải được
   */
  constructor(els, cb = {}) {
    this.els = els;
    this.cb = cb;
    this.audio = new Audio();
    this.audio.preload = "metadata";
    this.hasSource = false;
    this.seeking = false;
    this.bind();
  }

  bind() {
    const a = this.audio, e = this.els;
    a.addEventListener("loadedmetadata", () => {
      e.duration.textContent = this.fmt(a.duration);
      e.progress.disabled = false;
      this.setStatus("");
    });
    a.addEventListener("timeupdate", () => {
      if (!this.seeking && a.duration) e.progress.value = (a.currentTime / a.duration) * 1000;
      e.current.textContent = this.fmt(a.currentTime);
      this.paintProgress();
    });
    a.addEventListener("play", () => this.renderState());
    a.addEventListener("pause", () => this.renderState());
    a.addEventListener("ended", () => { a.currentTime = 0; this.renderState(); this.cb.onEnded && this.cb.onEnded(); });
    a.addEventListener("error", () => {
      this.hasSource = false;
      this.renderState();
      this.setStatus("Không tải được file thuyết minh của cảnh này.", true);
      this.cb.onError && this.cb.onError();
    });

    e.play.addEventListener("click", () => this.toggle());
    e.listenBtn.addEventListener("click", () => this.play());
    e.mute.addEventListener("click", () => { a.muted = !a.muted; this.renderState(); });
    e.progress.addEventListener("input", () => { this.seeking = true; this.paintProgress(); });
    e.progress.addEventListener("change", () => {
      if (a.duration) a.currentTime = (e.progress.value / 1000) * a.duration;
      this.seeking = false;
    });
  }

  /** Nạp audio mới: dừng audio cũ, KHÔNG tự phát (trình duyệt thường chặn autoplay). */
  load(src) {
    const a = this.audio, e = this.els;
    a.pause();
    a.removeAttribute("src");
    a.load();
    e.progress.value = 0;
    e.current.textContent = "0:00";
    e.duration.textContent = "--:--";
    this.setStatus("");
    this.hasSource = !!src;
    if (src) { a.src = src; a.load(); e.progress.disabled = true; }
    else { e.progress.disabled = true; this.setStatus("Cảnh này chưa có thuyết minh.", true); }
    this.renderState();
    this.paintProgress();
  }

  stop() { this.audio.pause(); this.audio.currentTime = 0; this.renderState(); }

  /** Trả về Promise<boolean>: true nếu đã bắt đầu phát. */
  play() {
    if (!this.hasSource) return Promise.resolve(false);
    // play() có thể bị từ chối nếu trình duyệt chưa cho phép
    return this.audio.play().then(() => true, () => {
      this.setStatus("Trình duyệt chặn phát âm thanh. Hãy nhấn nút phát.", true);
      return false;
    });
  }

  toggle() { this.audio.paused ? this.play() : this.audio.pause(); }

  renderState() {
    const a = this.audio, e = this.els;
    const playing = !a.paused && !a.ended;
    e.play.disabled = !this.hasSource;
    e.play.setAttribute("aria-label", playing ? "Tạm dừng" : "Phát");
    e.play.innerHTML = playing ? '<i class="fa-solid fa-pause"></i>' : '<i class="fa-solid fa-play"></i>';
    e.mute.setAttribute("aria-label", a.muted ? "Bật âm thanh" : "Tắt âm thanh");
    e.mute.innerHTML = a.muted ? '<i class="fa-solid fa-volume-xmark"></i>' : '<i class="fa-solid fa-volume-high"></i>';
    // Nút "Nghe thuyết minh" chỉ hiện khi có audio mà chưa phát
    e.listenBtn.hidden = !(this.hasSource && !playing && a.currentTime === 0);
  }

  paintProgress() {
    const e = this.els;
    e.progress.style.setProperty("--p", (e.progress.value / 10) + "%");
  }

  setStatus(msg, isError) {
    this.els.status.textContent = msg;
    this.els.status.classList.toggle("is-error", !!isError);
  }

  fmt(s) {
    if (!isFinite(s)) return "--:--";
    const m = Math.floor(s / 60), r = Math.floor(s % 60);
    return `${m}:${String(r).padStart(2, "0")}`;
  }
}
