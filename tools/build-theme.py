#!/usr/bin/env python3
"""
build-theme.py – Đồng bộ logo, icon ứng dụng và màu manifest theo bảng màu trong css/theme.css.

Chạy sau khi bạn đổi màu ở css/theme.css:
    python3 tools/build-theme.py              # dùng 7 màu ở khối :root
    python3 tools/build-theme.py ngoc-bich    # dùng theme mẫu (ngoc-bich, son-son, xanh-ham)

Việc script làm:
  - ghi lại assets/icons/logo.svg, icon-192.png, icon-512.png
  - cập nhật theme_color / background_color trong manifest.webmanifest
  - cập nhật <meta name="theme-color"> trong index.html
  - tăng ASSET_VERSION trong js/config.js (để máy khách dùng offline tải bản mới); tắt bằng --no-bump

Cần Python 3 và thư viện Pillow:  pip install pillow
Tùy chọn: --root THƯ_MỤC (chạy trên một bản sao khác, mặc định là thư mục chứa tools/).
"""
import argparse, re, sys, pathlib

try:
    from PIL import Image, ImageDraw
except ImportError:
    sys.exit("Thiếu thư viện Pillow. Cài bằng:  pip install pillow")

ap = argparse.ArgumentParser()
ap.add_argument("theme", nargs="?", help="tên theme mẫu trong theme.css (bỏ trống = khối :root)")
ap.add_argument("--root", default=str(pathlib.Path(__file__).resolve().parent.parent))
ap.add_argument("--no-bump", action="store_true", help="không tăng ASSET_VERSION")
args = ap.parse_args()
root = pathlib.Path(args.root)

css = (root / "css" / "theme.css").read_text(encoding="utf-8")
split = css.find(':root[data-theme=')
base_block = css[: split if split != -1 else len(css)]

def color(block, name):
    m = re.search(r"--%s:\s*(#[0-9a-fA-F]{6})\b" % name, block)
    return m.group(1).lower() if m else None

blocks = [base_block]
if args.theme:
    m = re.search(r':root\[data-theme="%s"\]\s*\{(.*?)\}' % re.escape(args.theme), css, re.S)
    if not m:
        sys.exit("Không tìm thấy theme '%s' trong css/theme.css" % args.theme)
    blocks.insert(0, m.group(1))   # theme mẫu ghi đè khối :root

def pick(name):
    for b in blocks:
        c = color(b, name)
        if c: return c
    sys.exit("Thiếu màu --%s (cần dạng #rrggbb) trong css/theme.css" % name)

charcoal, bronze, ivory = pick("charcoal"), pick("bronze"), pick("ivory")
print("Màu dùng:", {"charcoal": charcoal, "bronze": bronze, "ivory": ivory})

# ---- logo.svg ----
svg = (
 '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
 f'<circle cx="32" cy="32" r="30" fill="{charcoal}" stroke="{bronze}" stroke-width="3"/>'
 f'<path d="M10 28 L32 12 L54 28 Z" fill="{bronze}"/><rect x="16" y="30" width="32" height="4" fill="{bronze}"/>'
 f'<rect x="18" y="34" width="4" height="14" fill="{ivory}"/><rect x="30" y="34" width="4" height="14" fill="{ivory}"/>'
 f'<rect x="42" y="34" width="4" height="14" fill="{ivory}"/><rect x="12" y="48" width="40" height="4" fill="{bronze}"/></svg>'
)
(root / "assets" / "icons").mkdir(parents=True, exist_ok=True)
(root / "assets" / "icons" / "logo.svg").write_text(svg, encoding="utf-8")

# ---- icon PNG (vẽ phóng 4 lần rồi thu nhỏ để mượt) ----
def icon(size):
    S = size * 4
    im = Image.new("RGB", (S, S), charcoal)
    d = ImageDraw.Draw(im)
    k = S * 0.84 / 64; ox = oy = S * 0.08
    P = lambda x, y: (ox + x * k, oy + y * k)
    d.ellipse([*P(2, 2), *P(62, 62)], fill=charcoal, outline=bronze, width=max(1, round(3 * k)))
    d.polygon([P(10, 28), P(32, 12), P(54, 28)], fill=bronze)
    for x, y, w, h, c in [(16, 30, 32, 4, bronze), (18, 34, 4, 14, ivory), (30, 34, 4, 14, ivory), (42, 34, 4, 14, ivory), (12, 48, 40, 4, bronze)]:
        d.rectangle([*P(x, y), *P(x + w, y + h)], fill=c)
    return im.resize((size, size), Image.LANCZOS)
for n in (192, 512):
    icon(n).save(root / "assets" / "icons" / f"icon-{n}.png", optimize=True)

# ---- manifest + meta ----
mf = root / "manifest.webmanifest"
t = mf.read_text(encoding="utf-8")
t = re.sub(r'("theme_color":\s*")#[0-9a-fA-F]{6}', r"\g<1>" + charcoal, t)
t = re.sub(r'("background_color":\s*")#[0-9a-fA-F]{6}', r"\g<1>" + charcoal, t)
mf.write_text(t, encoding="utf-8")
ix = root / "index.html"
h = ix.read_text(encoding="utf-8")
h = re.sub(r'(<meta name="theme-color" content=")#[0-9a-fA-F]{6}', r"\g<1>" + charcoal, h)
ix.write_text(h, encoding="utf-8")

# ---- tăng ASSET_VERSION ----
cfg = root / "js" / "config.js"
c = cfg.read_text(encoding="utf-8")
m = re.search(r'ASSET_VERSION = "(\d+)"', c)
if args.no_bump or not m:
    print("Chưa tăng ASSET_VERSION – hãy tự tăng trong js/config.js." if not args.no_bump else "Bỏ qua tăng ASSET_VERSION.")
else:
    new = str(int(m.group(1)) + 1)
    cfg.write_text(c.replace(m.group(0), 'ASSET_VERSION = "%s"' % new, 1), encoding="utf-8")
    print("ASSET_VERSION:", m.group(1), "→", new)
print("Xong: logo.svg, icon-192.png, icon-512.png, manifest, theme-color đã khớp bảng màu.")
