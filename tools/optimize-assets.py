#!/usr/bin/env python3
"""
optimize-assets.py – Nén hàng loạt tài nguyên của tour để giảm dung lượng (an toàn: KHÔNG sửa file gốc).

Cách dùng (chạy trong thư mục dự án):
    python3 tools/optimize-assets.py                 # nén assets/ → assets-optimized/ và in bảng so sánh
    python3 tools/optimize-assets.py --dry-run       # chỉ liệt kê file nặng nhất, không ghi gì
    python3 tools/optimize-assets.py --pano-width 6144 --quality 78 --audio-kbps 64
Sau khi xem kết quả ưng ý: thay thư mục assets/ bằng assets-optimized/ (nhớ tăng ASSET_VERSION trong js/config.js).

Cần: pip install pillow ; và ffmpeg (cho audio/video; không có thì bỏ qua các file đó).
Quy tắc:
  panoramas/  JPEG progressive, thu nhỏ nếu rộng hơn --pano-width (mặc định 8192), giữ tỉ lệ 2:1.
  thumbnails/ thu nhỏ còn --thumb-width (480).
  images/     (ảnh thẻ thông tin, sơ đồ) thu nhỏ còn --image-width (1600); .svg giữ nguyên.
  audio/      MP3 mono --audio-kbps (80).
  video/ hoặc *.mp4/.mov/.webm  H.264 tối đa 720p, CRF 28, kèm faststart → .mp4.
  File nào nén xong KHÔNG nhỏ hơn thì giữ nguyên bản gốc.
Ảnh PNG/TIFF/WebP được đổi thành .jpg: script in danh sách file đổi đuôi để bạn sửa trong config.js.
"""
import argparse, os, shutil, subprocess, sys
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit("Thiếu Pillow: chạy  pip install pillow")

IMG = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp"}
AUD = {".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"}
VID = {".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v"}
Image.MAX_IMAGE_PIXELS = None  # panorama 16K+ vẫn mở được

def human(n):
    for u in ("B", "KB", "MB", "GB"):
        if n < 1024 or u == "GB":
            return f"{n:.0f} {u}" if u == "B" else f"{n:.1f} {u}"
        n /= 1024

def do_image(src, dst, max_w, quality):
    im = Image.open(src)
    im = ImageOps.exif_transpose(im)
    note = ""
    if im.width > max_w:
        im = im.resize((max_w, round(im.height * max_w / im.width)), Image.LANCZOS)
    if im.mode not in ("RGB", "L"):
        im = im.convert("RGB")
    dst = dst.with_suffix(".jpg")
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, "JPEG", quality=quality, optimize=True, progressive=True)
    return dst, note

def run(cmd):
    return subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE).returncode == 0

def main():
    ap = argparse.ArgumentParser(description="Nén tài nguyên tour")
    ap.add_argument("--src", default="assets"); ap.add_argument("--out", default="assets-optimized")
    ap.add_argument("--pano-width", type=int, default=8192); ap.add_argument("--thumb-width", type=int, default=480)
    ap.add_argument("--image-width", type=int, default=1600); ap.add_argument("--quality", type=int, default=80)
    ap.add_argument("--audio-kbps", type=int, default=80); ap.add_argument("--video-crf", type=int, default=28)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    src, out = Path(a.src), Path(a.out)
    if not src.is_dir(): sys.exit(f"Không thấy thư mục {src}")
    files = sorted(p for p in src.rglob("*") if p.is_file() and "vendor" not in p.parts and "icons" not in p.parts)
    if a.dry_run:
        print("File nặng nhất:")
        for p in sorted(files, key=lambda p: -p.stat().st_size)[:25]:
            print(f"  {human(p.stat().st_size):>9}  {p}")
        print(f"Tổng (không tính vendor/icons): {human(sum(p.stat().st_size for p in files))}")
        return
    if out.exists(): shutil.rmtree(out)
    have_ff = shutil.which("ffmpeg") is not None
    if not have_ff: print("! Không có ffmpeg → bỏ qua audio/video (copy nguyên).")
    rows, renamed, tot_a, tot_b = [], [], 0, 0
    for p in files:
        rel = p.relative_to(src); dst = out / rel; ext = p.suffix.lower(); before = p.stat().st_size
        result = None
        try:
            if ext in IMG:
                part = rel.parts[0] if len(rel.parts) > 1 else ""
                w = a.pano_width if part == "panoramas" else a.thumb_width if part == "thumbnails" else a.image_width
                tmp, _ = do_image(p, dst, w, a.quality); result = tmp
            elif ext in AUD and have_ff:
                dst = dst.with_suffix(".mp3"); dst.parent.mkdir(parents=True, exist_ok=True)
                if run(["ffmpeg", "-y", "-i", str(p), "-vn", "-ac", "1", "-c:a", "libmp3lame", "-b:a", f"{a.audio_kbps}k", str(dst)]): result = dst
            elif ext in VID and have_ff:
                dst = dst.with_suffix(".mp4"); dst.parent.mkdir(parents=True, exist_ok=True)
                if run(["ffmpeg", "-y", "-i", str(p), "-vf", "scale=-2:'min(720,ih)'", "-c:v", "libx264", "-preset", "veryfast",
                        "-crf", str(a.video_crf), "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", str(dst)]): result = dst
        except Exception as e:
            print(f"! Lỗi {rel}: {e}")
        # giữ bản gốc nếu nén không có lợi (hoặc không xử lý được) – nhưng chỉ khi cùng đuôi
        if result is None or (result.stat().st_size >= before and result.suffix.lower() == ext):
            if result is not None and result.exists(): result.unlink()
            dst = out / rel; dst.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(p, dst); result = dst
        after = result.stat().st_size
        if result.suffix.lower() != ext: renamed.append((rel.as_posix(), result.relative_to(out).as_posix()))
        tot_a += before; tot_b += after; rows.append((before, after, rel.as_posix()))
    print(f"\n{'Trước':>9} {'Sau':>9}   Tệp")
    for b, af, r in sorted(rows, key=lambda x: -x[0])[:25]:
        print(f"{human(b):>9} {human(af):>9}   {r}" + ("" if af < b else "  (giữ nguyên)"))
    if len(rows) > 25: print(f"  … và {len(rows) - 25} tệp nhỏ khác")
    print(f"\nTỔNG: {human(tot_a)} → {human(tot_b)}  (giảm {100 - 100 * tot_b / max(tot_a, 1):.0f}%)")
    # Đồng bộ phần không nén (vendor, icons) để thư mục mới dùng được ngay
    for sub in ("vendor", "icons"):
        if (src / sub).is_dir(): shutil.copytree(src / sub, out / sub, dirs_exist_ok=True)
    if renamed:
        print("\nCÁC FILE ĐỔI ĐUÔI – sửa lại đường dẫn trong js/config.js:")
        for o, n in renamed: print(f"  {o}  →  {n}")
    print(f"\nKết quả ở: {out}/   (file gốc không bị sửa)")
if __name__ == "__main__": main()
