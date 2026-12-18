/**
 * gallery.js – Trình xem ảnh phẳng (không phải 360°): vuốt/mũi tên đổi ảnh, zoom, kéo, chú thích.
 * Dùng ở 2 nơi:
 *   - Gallery.scene   : "cảnh ảnh phẳng" (cảnh khai báo `images` thay cho `panorama`), nằm dưới giao diện chính.
 *   - Gallery.overlay : bộ ảnh mở từ điểm thông tin (infoSpot.images), phủ lên toàn màn hình, có nút đóng.
 * Ảnh: [{ src, caption }]. Không phụ thuộc Marzipano.
 */
(function () {
    function create(overlay) {
        const root = document.createElement("div");
        root.className = "gal is-hidden" + (overlay ? " gal--overlay" : "");
        root.setAttribute("role", overlay ? "dialog" : "region");
        root.setAttribute("aria-label", "Thư viện ảnh");
        root.innerHTML =
            '<div class="gal__bg"></div>' +
            '<div class="gal__stage"><img class="gal__img" alt="" draggable="false"></div>' +
            '<button type="button" class="gal__arrow gal__arrow--prev" aria-label="Ảnh trước"><i class="fa-solid fa-chevron-left"></i></button>' +
            '<button type="button" class="gal__arrow gal__arrow--next" aria-label="Ảnh sau"><i class="fa-solid fa-chevron-right"></i></button>' +
            '<div class="gal__bar glass"><span class="gal__count"></span><p class="gal__cap"></p>' +
            '<span class="gal__zoom"><button type="button" data-z="out" aria-label="Thu nhỏ"><i class="fa-solid fa-minus"></i></button>' +
            '<button type="button" data-z="in" aria-label="Phóng to"><i class="fa-solid fa-plus"></i></button></span></div>' +
            '<div class="gal__nav"></div>' +
            (overlay
                ? '<button type="button" class="gal__close" aria-label="Đóng"><i class="fa-solid fa-xmark"></i></button>'
                : "");
        document.body.appendChild(root);
        const $ = (s) => root.querySelector(s);
        const stage = $(".gal__stage"),
            img = $(".gal__img"),
            bg = $(".gal__bg");
        let list = [],
            i = 0,
            scale = 1,
            tx = 0,
            ty = 0,
            opened = false,
            onClose = null,
            loadToken = 0;

        const clamp = () => {
            const mx = Math.max(
                0,
                (img.clientWidth * scale - stage.clientWidth) / 2,
            );
            const my = Math.max(
                0,
                (img.clientHeight * scale - stage.clientHeight) / 2,
            );
            tx = Math.min(mx, Math.max(-mx, tx));
            ty = Math.min(my, Math.max(-my, ty));
        };
        const apply = () => {
            if (scale <= 1) {
                scale = 1;
                tx = ty = 0;
            } else clamp();
            img.style.transform = `translate(${tx}px,${ty}px) scale(${scale})`;
            root.classList.toggle("is-zoomed", scale > 1);
        };
        const zoomBy = (f) => {
            scale = Math.min(5, Math.max(1, scale * f));
            apply();
        };

        function load(src) {
            return new Promise((res, rej) => {
                const im = new Image();
                im.onload = () => res(im);
                im.onerror = () => rej(new Error("img"));
                im.src = src;
            });
        }
        function paint(k) {
            const it = list[k];
            //$(".gal__cap").textContent = it.caption || "";
            const rawCaption = it && it.caption ? String(it.caption) : "";
            const capEl = $(".gal__cap");

            if (rawCaption && capEl) {
                const urlRegex = /(https?:\/\/[^\s<]+)/i;
                const match = rawCaption.match(urlRegex);

                capEl.textContent = ""; // xóa nội dung cũ

                if (match) {
                    const url = match[0];
                    const [before, after] = rawCaption.split(url);

                    if (before) capEl.append(document.createTextNode(before));

                    const a = document.createElement("a");
                    a.href = url;
                    a.textContent = url;
                    a.target = "_blank";
                    a.rel = "noopener noreferrer";
                    a.className = "gal__link";
                    capEl.append(a);

                    if (after) capEl.append(document.createTextNode(after));
                } else {
                    capEl.textContent = rawCaption;
                }
            }
            $(".gal__bar").classList.toggle("has-cap", !!it.caption);
            $(".gal__count").textContent =
                list.length > 1 ? `${k + 1} / ${list.length}` : "";
            root.classList.toggle("is-single", list.length < 2);
            img.alt = it.caption || "";
            img.src = it.src;
            bg.style.backgroundImage = `url("${it.src}")`;
            scale = 1;
            tx = ty = 0;
            apply();
            [k + 1, k - 1].forEach((n) => {
                if (list[n]) load(list[n].src).catch(() => {});
            });
        }
        /** Đổi sang ảnh k (vòng tròn). */
        async function go(k) {
            if (!list.length) return;
            k = (k + list.length) % list.length;
            const t = ++loadToken;
            try {
                await load(list[k].src);
            } catch (e) {
                if (window.__ui)
                    window.__ui.showToast(
                        "Không tải được ảnh: " + list[k].src,
                        { error: true },
                    );
            }
            if (t !== loadToken) return;
            i = k;
            paint(k);
        }

        /** Mở bộ ảnh. Trả về Promise: resolve khi ảnh đầu tiên đã sẵn sàng, reject nếu ảnh đó lỗi. */
        async function open(images, start, opts) {
            const t = ++loadToken;
            const clean = (images || []).filter((x) => x && x.src);
            if (!clean.length) throw new Error("no images");
            const k = Math.min(Math.max(start || 0, 0), clean.length - 1);
            await load(clean[k].src);
            if (t !== loadToken) return false;
            list = clean;
            i = k;
            onClose = (opts && opts.onClose) || null;
            paint(k);
            root.classList.remove("is-hidden");
            opened = true;
            if (overlay) $(".gal__close").focus();
            return true;
        }
        function close(silent) {
            loadToken++;
            if (!opened) return;
            opened = false;
            root.classList.add("is-hidden");
            if (!silent && onClose) onClose();
        }
        /** Nút chuyển cảnh (cảnh trước/sau) hiện dưới cùng trong cảnh ảnh phẳng: [{label, onClick, dir:-1|1}] */
        function setNav(items) {
            const nav = $(".gal__nav");
            nav.innerHTML = "";
            (items || []).forEach((it) => {
                const b = document.createElement("button");
                b.type = "button";
                b.className = "gal__navbtn";
                b.innerHTML =
                    it.dir < 0
                        ? '<i class="fa-solid fa-arrow-left"></i><span></span>'
                        : '<span></span><i class="fa-solid fa-arrow-right"></i>';
                b.querySelector("span").textContent = it.label;
                b.addEventListener("click", it.onClick);
                nav.appendChild(b);
            });
        }

        $(".gal__arrow--prev").addEventListener("click", () => go(i - 1));
        $(".gal__arrow--next").addEventListener("click", () => go(i + 1));
        root.querySelectorAll("[data-z]").forEach((b) =>
            b.addEventListener("click", () =>
                zoomBy(b.dataset.z === "in" ? 1.5 : 1 / 1.5),
            ),
        );
        if (overlay) {
            $(".gal__close").addEventListener("click", () => close());
            $(".gal__bg").addEventListener("click", () => close());
            stage.addEventListener("click", (e) => {
                if (e.target === stage) close();
            });
        }
        stage.addEventListener(
            "wheel",
            (e) => {
                e.preventDefault();
                zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
            },
            { passive: false },
        );
        stage.addEventListener("dblclick", () => {
            scale = scale > 1 ? 1 : 2.5;
            apply();
        });

        // Con trỏ: 1 ngón → kéo (khi đã zoom) hoặc vuốt đổi ảnh; 2 ngón → chụm để zoom
        const ptr = new Map();
        let start = null,
            pinch0 = 0,
            scale0 = 1;
        stage.addEventListener("pointerdown", (e) => {
            stage.setPointerCapture(e.pointerId);
            ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (ptr.size === 1)
                start = { x: e.clientX, y: e.clientY, tx, ty, t: Date.now() };
            if (ptr.size === 2) {
                const [a, b] = [...ptr.values()];
                pinch0 = Math.hypot(a.x - b.x, a.y - b.y);
                scale0 = scale;
                start = null;
            }
        });
        stage.addEventListener("pointermove", (e) => {
            if (!ptr.has(e.pointerId)) return;
            ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (ptr.size === 2 && pinch0) {
                const [a, b] = [...ptr.values()];
                scale = Math.min(
                    5,
                    Math.max(
                        1,
                        (scale0 * Math.hypot(a.x - b.x, a.y - b.y)) / pinch0,
                    ),
                );
                apply();
            } else if (start && scale > 1) {
                tx = start.tx + e.clientX - start.x;
                ty = start.ty + e.clientY - start.y;
                apply();
            }
        });
        const up = (e) => {
            if (start && scale === 1 && ptr.size === 1) {
                const dx = e.clientX - start.x,
                    dy = e.clientY - start.y;
                if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5)
                    go(i + (dx < 0 ? 1 : -1)); // vuốt ngang
            }
            ptr.delete(e.pointerId);
            if (ptr.size < 2) pinch0 = 0;
            if (!ptr.size) start = null;
        };
        stage.addEventListener("pointerup", up);
        stage.addEventListener("pointercancel", (e) => {
            ptr.delete(e.pointerId);
            start = null;
            pinch0 = 0;
        });

        document.addEventListener(
            "keydown",
            (e) => {
                if (!opened) return;
                if (
                    !overlay &&
                    document.querySelector(
                        ".modal:not([hidden]), .lightbox:not([hidden]), .gal--overlay:not(.is-hidden)",
                    )
                )
                    return; // đang có cửa sổ khác phía trên
                if (e.key === "ArrowLeft") {
                    go(i - 1);
                    e.preventDefault();
                } else if (e.key === "ArrowRight") {
                    go(i + 1);
                    e.preventDefault();
                } else if (e.key === "+" || e.key === "=") zoomBy(1.3);
                else if (e.key === "-") zoomBy(1 / 1.3);
                else if (e.key === "Escape" && overlay) {
                    close();
                    e.stopImmediatePropagation();
                }
            },
            true,
        );
        window.addEventListener("resize", apply);

        return {
            open,
            close,
            go,
            setNav,
            get isOpen() {
                return opened;
            },
            el: root,
        };
    }

    window.Gallery = { create, scene: create(false), overlay: create(true) };
})();
