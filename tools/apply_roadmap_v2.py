#!/usr/bin/env python3
"""Cập nhật dự án theo SƠ ĐỒ ROADMAP MỚI (v2: 14 số, bỏ điểm "trụ sở Ban chỉ huy").
Chạy một lần ở thư mục gốc dự án (cạnh index.html):   python tools/apply_roadmap_v2.py
Việc làm (có sao lưu *.bak-roadmap-v2, chạy lại không bị đổi lần hai):
  1. js/config.js : sửa chú thích "// số N trên sơ đồ" theo số mới; cảnh tru-so-ban-chi-huy không còn số → tắt mapPosition
                    (toạ độ các cảnh khác KHÔNG đổi vì bố cục sơ đồ giữ nguyên); tăng ASSET_VERSION thêm 1.
  2. docs/ma-anh-360.md : cập nhật cột "Số trên sơ đồ" và các ghi chú liên quan (nếu file còn đúng định dạng).
Nhớ chép ảnh sơ đồ mới vào assets/images/roadmap.png trước khi mở web."""
import re, shutil, sys, pathlib

NEW = {  # id cảnh → số trên sơ đồ mới
    "cong-chinh-dien": 1, "cong-goc-phai": 1, "cong-goc-trai": 1,
    "tuong-dai": 3, "tuong-dai-chinh-dien": 3, "tuong-dai-goc-phai": 3, "tuong-dai-goc-trai": 3, "sau-tuong-dai": 3, "tuong-sau-tuong-dai": 3,
    "khu-mo-3-liet-si": 4, "bia-ghi-cong": 5, "noi-chem-linh-444": 6, "den-tho-tong-duy-tan": 7,
    "nha-bao-tang": 8, "sa-ban": 9, "bt-trung-tam": 10, "bt-ben-trai": 11, "bt-ben-phai": 12,
    "doi-ma-mau": 13, "hang-treo": 14, "hang-treo-trong": 14,
}
REMOVED = "tru-so-ban-chi-huy"
root = pathlib.Path(".")

def backup(p):
    b = p.with_name(p.name + ".bak-roadmap-v2")
    if not b.exists(): shutil.copy2(p, b)

# ---------- config.js ----------
cfg = root / "js/config.js"
s = cfg.read_text(encoding="utf8")
parts = re.split(r'(?m)^(?=\s*id:\s*")', s)       # tách theo từng cảnh (mỗi khối bắt đầu ở dòng id:)
changed = 0
for i, blk in enumerate(parts):
    m = re.match(r'\s*id:\s*"([^"]+)"', blk)
    if not m: continue
    sid = m.group(1)
    if sid == REMOVED:
        nb = re.sub(r'(?m)^(\s*)(mapPosition:[^\n]*?)(\s*//[^\n]*)?$', lambda x: x.group(1) + "// " + x.group(2).rstrip() + "   // roadmap v2: cảnh này không còn số trên sơ đồ", blk, count=1) if re.search(r'(?m)^\s*mapPosition:', blk) else blk
    elif sid in NEW:
        nb = re.sub(r'(//\s*số\s*)\d+(\s*trên sơ đồ)', lambda x: f"{x.group(1)}{NEW[sid]}{x.group(2)}", blk, count=1)
    else:
        continue
    if nb != blk: parts[i] = nb; changed += 1
out = "".join(parts)
mv = re.search(r'(const\s+ASSET_VERSION\s*=\s*")(\d+)(")', out)
if changed or True:
    if mv and changed:
        out = out[:mv.start(2)] + str(int(mv.group(2)) + 1) + out[mv.end(2):]
        print(f"ASSET_VERSION {mv.group(2)} → {int(mv.group(2)) + 1}")
if out != s:
    backup(cfg); cfg.write_text(out, encoding="utf8"); print(f"config.js: cập nhật {changed} cảnh")
else:
    print("config.js: không có gì cần đổi (có thể đã chạy rồi)")

# ---------- docs/ma-anh-360.md ----------
doc = root / "docs/ma-anh-360.md"
if doc.exists():
    t = doc.read_text(encoding="utf8"); o = t
    lines = t.split("\n")
    for k, ln in enumerate(lines):
        m = re.match(r'^\|\s*\d+\s*\|\s*`([^`]+)`\s*\|', ln)
        if not m: continue
        sid = m.group(1)
        cells = ln.split("|")                       # ['', ' 05 ', ' `id` ', ' tên ', ' số ', ...]
        if len(cells) > 5 and (sid in NEW or sid == REMOVED):
            cells[4] = f" {NEW[sid]} " if sid in NEW else " — "
            lines[k] = "|".join(cells)
    t = "\n".join(lines)
    t = t.replace("03–05 (số 1), 11–16 (số 3), 27–28 (số 15)", "03–05 (số 1), 11–16 (số 3), 27–28 (số 14)")
    if "**01, 02, 05," not in t:
        t = t.replace("**01, 02, 21,", "**01, 02, 05, 21,", 1)
        t = t.replace("(01/02/31: toàn cảnh flycam;", "(01/02/31: toàn cảnh flycam; 05: trụ sở Ban chỉ huy — sơ đồ v2 không còn số này;", 1)
    if t != o:
        backup(doc); doc.write_text(t, encoding="utf8"); print("docs/ma-anh-360.md: đã cập nhật")
    else:
        print("docs/ma-anh-360.md: không có gì cần đổi")
print("Xong. Nhớ: chép ảnh sơ đồ mới vào assets/images/roadmap.png, rồi tải lại trang (hoặc ?reset=1).")
