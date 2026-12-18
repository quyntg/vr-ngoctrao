#!/usr/bin/env python3
"""
make-placeholders.py – Tạo file MẪU còn thiếu cho các cảnh khai báo trong js/config.js
(ảnh panorama 2:1 có tên cảnh + lưới góc, thumbnail, file mô tả .txt) để chạy thử toàn bộ tour trước khi có tư liệu thật.
Chỉ tạo file CHƯA tồn tại, không bao giờ ghi đè file thật.

    python3 tools/make-placeholders.py            # tạo file thiếu
    python3 tools/make-placeholders.py --list     # chỉ liệt kê file còn thiếu
Cần: Node.js (đọc config.js) và Pillow.
"""
import json, subprocess, sys, colorsys
from pathlib import Path

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    sys.exit("Thiếu Pillow: chạy  pip install pillow")

ROOT = Path(__file__).resolve().parent.parent
JS = "const fs=require('fs');const c=fs.readFileSync('js/config.js','utf8');" \
     "const r=new Function(c+';return {scenes}')();console.log(JSON.stringify(r.scenes))"
FONTS = ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "C:/Windows/Fonts/arialbd.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"]

def font(size):
    for f in FONTS:
        try: return ImageFont.truetype(f, size)
        except Exception: pass
    return ImageFont.load_default()

def center_text(d, xy, text, fnt, fill):
    l, t, r, b = d.textbbox((0, 0), text, font=fnt)
    d.text((xy[0] - (r - l) / 2 - l, xy[1] - (b - t) / 2 - t), text, font=fnt, fill=fill)

def panorama(path, idx, name):
    W, H = 4096, 2048
    hue = (idx * 0.137) % 1.0
    top = tuple(int(c * 255) for c in colorsys.hsv_to_rgb(hue, 0.35, 0.75))
    bot = tuple(int(c * 255) for c in colorsys.hsv_to_rgb(hue, 0.55, 0.38))
    im = Image.new("RGB", (W, H)); d = ImageDraw.Draw(im)
    for y in range(H):
        t = y / (H - 1); d.line((0, y, W, y), fill=tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)))
    for k in range(0, 360, 30):                       # lưới kinh tuyến mỗi 30°
        x = int(W * k / 360); d.line((x, 0, x, H), fill=(255, 255, 255), width=3 if k % 90 == 0 else 1)
    for p in (-60, -30, 0, 30, 60):                   # vĩ tuyến
        y = int(H * (90 - p) / 180); d.line((0, y, W, y), fill=(255, 255, 255), width=3 if p == 0 else 1)
    for k, lab in ((0, "BẮC 0°"), (90, "ĐÔNG 90°"), (180, "NAM 180°"), (270, "TÂY 270°")):
        center_text(d, (int(W * k / 360) + 200, H // 2 + 120), lab, font(46), (255, 255, 255))
    center_text(d, (W // 2, H // 2 - 40), f"{idx}. {name}", font(110), (255, 244, 214))
    center_text(d, (W // 2, H // 2 + 60), "ẢNH PANORAMA MẪU – thay bằng ảnh 360° thật", font(52), (255, 255, 255))
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, "JPEG", quality=72, optimize=True, progressive=True)

def thumbnail(pano_path, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.open(pano_path).resize((480, 240), Image.LANCZOS).save(path, "JPEG", quality=80, optimize=True)

def main():
    only_list = "--list" in sys.argv
    out = subprocess.run(["node", "-e", JS], cwd=ROOT, capture_output=True, text=True)
    if out.returncode: sys.exit("Không đọc được js/config.js (cần Node.js):\n" + out.stderr)
    scenes = json.loads(out.stdout)
    made = []
    for i, s in enumerate(scenes, 1):
        todo = []
        pp = ROOT / s["panorama"] if s.get("panorama") else None
        tp = ROOT / s["thumbnail"] if s.get("thumbnail") else None
        dp = ROOT / s["descriptionFile"] if s.get("descriptionFile") else None
        if pp and not pp.exists(): todo.append(("panorama", pp))
        if tp and not tp.exists(): todo.append(("thumbnail", tp))
        if dp and not dp.exists(): todo.append(("mô tả", dp))
        for kind, p in todo:
            made.append(str(p.relative_to(ROOT)))
            if only_list: continue
            if kind == "panorama": panorama(p, i, s["name"])
            elif kind == "thumbnail":
                if not pp.exists(): panorama(pp, i, s["name"])
                thumbnail(pp, p)
            else:
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text(f"[Nội dung mẫu] Đây là phần thuyết minh của điểm «{s['name']}».\n\n"
                             "Thay đoạn này bằng nội dung thật do team nội dung biên soạn. Ngắt đoạn bằng một dòng trống.\n", encoding="utf-8")
    print(("Còn thiếu" if only_list else "Đã tạo") + f" {len(made)} file:")
    for m in made: print("  " + m)
    if not made: print("  (không thiếu file nào)")

if __name__ == "__main__": main()
