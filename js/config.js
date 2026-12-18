/**
 * config.js – Toàn bộ dữ liệu cấu hình của tour.
 * Muốn thêm cảnh mới: thêm một object vào mảng `scenes` (xem README.md).
 *
 * Quy ước góc nhìn (đơn vị RADIAN):
 *  - yaw   : xoay ngang. 0 = giữa ảnh panorama, dương = sang phải. (π/2 ≈ 1.57 = 90°)
 *  - pitch : xoay dọc.  0 = đường chân trời, dương = nhìn lên, âm = nhìn xuống.
 *  - fov   : góc mở camera (radian). 1.2 ≈ 69°.
 */
/**
 * Phiên bản tài nguyên cho chế độ offline. TĂNG SỐ NÀY mỗi khi bạn thay ảnh/audio/nội dung
 * (đặc biệt khi giữ nguyên tên file) để máy khách tải lại bản mới.
 */
const ASSET_VERSION = "3";

/**
 * Công cụ chỉnh sửa (?debug=1: đặt hotspot, đặt điểm trên sơ đồ…).
 *   "local" (mặc định): chỉ hoạt động khi mở từ máy bạn (localhost, 127.0.0.1, IP mạng LAN 192.168.x.x / 10.x.x.x, tên máy không có dấu chấm, *.local) → khi đưa lên
 *                       tên miền thật, công cụ tự TẮT và không được tải về máy khách.
 *   true / false      : ép bật / tắt ở mọi nơi.
 */
const DEBUG_MODE = "local";
const DEBUG_ALLOWED =
    DEBUG_MODE === true ||
    (DEBUG_MODE === "local" &&
        /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|::1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[^.]+|[^.]+\.(local|lan|home|internal))$/.test(
            (typeof location !== "undefined" && location.hostname) || "",
        ));

const SITE = {
    name: "Chiến khu du kích Ngọc Trạo",
    tagline: "Khu vực trung tâm chiến khu – Tuyến tham quan 360°",
    logo: "assets/icons/logo.svg",
    mapImage: "assets/images/roadmap - v1.png",
    mapPins: "ring", // "ring" = vòng tròn đặt đè lên số trong ảnh sơ đồ; "dot" = chấm + tên (cho sơ đồ không có số)
    mapLines: false, // true = vẽ đường nối giữa các cảnh có hotspot (tắt vì sơ đồ đã có sẵn đường đi)
};

/**
 * Màn hình chào khi tải lần đầu.
 *  - enabled     : false = bỏ màn hình chào (hoặc mở web với ?splash=0 để tạm bỏ)
 *  - requireClick: true = chờ khách bấm "Bắt đầu tham quan" (nút bấm này cũng cho phép phát âm thanh);
 *                  false = tự vào khi tải xong
 *  - autoPlayAudio: true = bấm Bắt đầu là tự phát thuyết minh cảnh đầu (chỉ khi requireClick = true)
 */
const SPLASH = { enabled: true, requireClick: true, autoPlayAudio: false };

const VIEW = {
    defaultFov: 1.9,
    minFov: 0.45,
    maxFov: 1.9,
    zoomStep: 0.22,
    autoRotateSpeed: 0.08, // radian/giây
    transitionMs: 1000,
    maxCachedScenes: 6, // số cảnh giữ trong bộ nhớ/GPU (cảnh cũ hơn được giải phóng; xem lại vẫn nhanh nhờ cache)
};

/**
 * mapPosition: tọa độ (%) trên ảnh sơ đồ mặt bằng (x: trái→phải, y: trên→dưới).
 * mapBearing  : (tùy chọn, radian, mặc định 0) giá trị yaw trong panorama đang chỉ về phía TRÊN của sơ đồ.
 *               Dùng cho la bàn hướng nhìn trên bản đồ. Lấy nhanh bằng nút "Copy mapBearing" ở chế độ ?debug=1.
 * infoSpots   : (tùy chọn) điểm thông tin: bấm vào mở thẻ có tiêu đề, nội dung, ảnh.
 *               { id, title, text, image (tùy chọn), yaw, pitch }. Dùng \n\n để ngắt đoạn trong text.
 * NHIỀU GÓC NHÌN TRONG MỘT ĐỊA ĐIỂM (ví dụ lễ đài có 1 ảnh chính + 4 ảnh ở 4 góc): mỗi ảnh là một cảnh riêng,
 *   cùng `group`. Cảnh ĐẦU TIÊN của nhóm (trong mảng) là cảnh chính: nó là ô duy nhất của nhóm trên thanh thumbnail.
 *   group      : mã nhóm, giống nhau cho mọi cảnh của địa điểm (vd. "le-dai")
 *   groupName  : (cảnh chính) tên ô thumbnail, mặc định = name
 *   groupLabel : tên nút chuyển góc, mặc định "Trung tâm"/"Góc 1"…
 *   lazy: true : không tải trước cho chế độ offline, chỉ lưu khi khách xem tới (nên dùng cho ảnh góc để nhẹ lần đầu)
 *   Mẫu:
 *     { id: "le-dai", name: "Lễ đài", group: "le-dai", groupLabel: "Trung tâm", …, hotspots: [{ targetScene: "le-dai-goc-1", … }] },
 *     { id: "le-dai-goc-1", name: "Lễ đài – Góc 1", group: "le-dai", groupLabel: "Góc 1", lazy: true,
 *       mapPosition: { x: 40, y: 30 }, …, hotspots: [{ targetScene: "le-dai", label: "Về trung tâm", … }] },
 *   Chấm sơ đồ của góc phụ chỉ hiện khi đang ở trong nhóm. Bấm "Sửa vị trí điểm" ở ?debug=1 để đặt.
 *
 * 31 cảnh dưới đây theo "Kịch bản phân cảnh số hóa ảnh 360° – Chiến khu du kích Ngọc Trạo" (ADV TV). `mapPosition` đặt đúng số trên sơ đồ
 * tuyến tham quan (assets/images/roadmap - v1.png). Ảnh 360° đặt tên theo MÃ ẢNH trong kịch bản (xem docs/ma-anh-360.md). Ảnh đang là PLACEHOLDER:
 *   chạy `python3 tools/make-placeholders.py` để tạo file mẫu còn thiếu, rồi thay bằng ảnh/nội dung thật.
 * Nội dung chữ: viết trong file .txt riêng (ngắt đoạn bằng MỘT DÒNG TRỐNG):
 *   descriptionFile: "assets/content/<id-cảnh>.txt"          (mô tả cảnh, hiện ở panel trái)
 *   infoSpots[].textFile: "assets/content/<cảnh>--<điểm>.txt" (nội dung thẻ thông tin)
 *   Vẫn có thể viết thẳng bằng `description` / `text` (dùng \n\n để ngắt đoạn); file được ưu tiên, bản viết sẵn là dự phòng.
 */
const scenes = [
    {
        id: "toan-canh-chien-khu",
        name: "Toàn cảnh Chiến khu du kích Ngọc Trạo",
        shortName: "Toàn cảnh chiến khu", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/toan-canh-chien-khu.JPG", // mã ảnh: DJI_20261211102628_0007_D
        thumbnail: "assets/thumbnails/toan-canh-chien-khu.png",
        audio: "assets/audio/toan-canh-chien-khu.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/toan-canh-chien-khu.txt",
        initialView: { yaw: 2.25, pitch: 2, fov: 1.6 },
        hotspots: [
            {
                targetScene: "khu-trung-tam-toan-canh",
                label: "Đi đến: Khu trung tâm chiến khu – toàn cảnh",
                yaw: -0.009,
                pitch: 0.996,
            },
            {
                targetScene: "nha-bao-tang",
                label: "Đi đến: Nhà Bảo tàng truyền thống Ngọc Trạo",
                yaw: 1.376,
                pitch: 1.219,
            },
        ],
    },
    {
        id: "khu-trung-tam-toan-canh",
        name: "Khu trung tâm chiến khu – toàn cảnh",
        lazy: true,
        shortName: "Khu trung tâm – toàn cảnh", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/khu-trung-tam-toan-canh.JPG", // mã ảnh: DJI_20261210132535_0002_D
        thumbnail: "assets/thumbnails/khu-trung-tam-toan-canh.png",
        audio: "assets/audio/khu-trung-tam-toan-canh.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/khu-trung-tam-toan-canh.txt",
        initialView: { yaw: 0, pitch: 0.5, fov: 1.9 },
        hotspots: [
            {
                targetScene: "cong-chinh-dien",
                label: "Đi đến: Cổng vào khu trung tâm",
                yaw: -0.011,
                pitch: 0.786,
            },
            {
                targetScene: "nha-bao-tang",
                label: "Đi đến: Nhà Bảo tàng truyền thống Ngọc Trạo",
                yaw: 1.325,
                pitch: 0.887,
            },
        ],
    },
    {
        id: "cong-chinh-dien",
        name: "Góc chính diện cổng vào Khu trung tâm Chiến khu",
        lazy: true,
        shortName: "Cổng vào khu trung tâm", // tên ngắn trên thanh thumbnail
        group: "cong-vao",
        groupName: "Cổng vào khu trung tâm",
        groupLabel: "Chính diện",
        panorama: "assets/panoramas/cong-chinh-dien.jpg", // mã ảnh: IMG_20261210_092749_00_125
        thumbnail: "assets/thumbnails/cong-chinh-dien.png",
        // audio: "assets/audio/cong-chinh-dien.mp3",   // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/cong-chinh-dien.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.6 },
        mapPosition: { x: 66.4, y: 53.4 }, // số 1 trên sơ đồ
        // Cảnh: cong-chinh-dien
        hotspots: [
            {
                targetScene: "quang-truong",
                label: "Đi đến: Quảng trường trung tâm khu chiến khu",
                yaw: -0.003,
                pitch: 0.038,
            },
            {
                targetScene: "cong-goc-phai",
                label: "Đi đến: Cổng vào khu trung tâm – Góc phải",
                yaw: 0.935,
                pitch: 0.259,
            },
            {
                targetScene: "cong-goc-trai",
                label: "Đi đến: Cổng vào khu trung tâm – Góc trái",
                yaw: -1.109,
                pitch: 0.106,
            },
        ],
    },
    {
        id: "cong-goc-phai",
        name: "Góc phải cổng vào Khu trung tâm Chiến khu",
        group: "cong-vao",
        groupLabel: "Góc phải",
        lazy: true,
        panorama: "assets/panoramas/cong-goc-phai.jpg", // mã ảnh: IMG_20261210_092916_00_127
        thumbnail: "assets/thumbnails/cong-goc-phai.png",
        // audio: "assets/audio/cong-goc-phai.mp3",   // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/cong-goc-phai.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        mapPosition: { x: 66.4, y: 53.4 }, // số 1 trên sơ đồ
        hotspots: [
            {
                targetScene: "cong-goc-trai",
                label: "Đi đến: Cổng vào khu trung tâm – Góc trái",
                yaw: -1.445,
                pitch: 0.009,
            },
            {
                targetScene: "cong-chinh-dien",
                label: "Đi đến: Cổng vào khu trung tâm",
                yaw: -0.886,
                pitch: 0.163,
            },
        ],
    },
    {
        id: "cong-goc-trai",
        name: "Góc trái cổng vào Khu trung tâm Chiến khu",
        group: "cong-vao",
        groupLabel: "Góc trái",
        lazy: true,
        panorama: "assets/panoramas/cong-goc-trai.jpg", // mã ảnh: IMG_20261210_093015_00_128
        thumbnail: "assets/thumbnails/cong-goc-trai.png",
        // audio: "assets/audio/cong-goc-trai.mp3",   // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/cong-goc-trai.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.6 },
        mapPosition: { x: 66.4, y: 53.4 }, // số 1 trên sơ đồ
        hotspots: [
            {
                targetScene: "den-tho-tong-duy-tan",
                label: "Đi đến: Đền thờ Tống Duy Tân",
                yaw: -0.019,
                pitch: 0.022,
            },
            {
                targetScene: "cong-chinh-dien",
                label: "Đi đến Góc chính diện cổng vào Khu trung tâm Chiến khu",
                yaw: 1.821,
                pitch: 0.141,
            },
            {
                targetScene: "cong-goc-phai",
                label: "Quay lại: Cổng vào khu trung tâm – Góc phải",
                yaw: 2.144,
                pitch: 0.106,
            },
        ],
    },
    {
        id: "quang-truong",
        name: "Quảng trường khu trung tâm chiến khu",
        lazy: true,
        shortName: "Quảng trường", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/quang-truong.jpg", // mã ảnh: quang-truong
        thumbnail: "assets/thumbnails/quang-truong.png",
        audio: "assets/audio/quang-truong.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/quang-truong.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        mapPosition: { x: 66.7, y: 45.1 }, // số 2 trên sơ đồ
        hotspots: [
            {
                targetScene: "tuong-dai",
                label: "Đi đến: Tượng đài các chiến sĩ du kích Ngọc Trạo",
                yaw: 0,
                pitch: 0.093,
            },
            {
                targetScene: "khu-vuc-wc",
                label: "Đi đến: Trụ sở Ban chỉ huy",
                yaw: 0.668,
                pitch: 0.087,
            },
            {
                targetScene: "cong-chinh-dien",
                label: "Quay lại: Góc chính diện cổng vào Khu trung tâm Chiến khu",
                yaw: -3.133,
                pitch: 0.173,
            },
        ],
    },
    {
        id: "khu-vuc-wc",
        name: "Khu vực WC",
        lazy: true,
        shortName: "Khu vực WC", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/khu-vuc-wc.jpg", // mã ảnh: IMG_20261210_110535_00_213
        thumbnail: "assets/thumbnails/khu-vuc-wc.png",
        // audio: "assets/audio/khu-vuc-wc.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/khu-vuc-wc.txt",
        initialView: { yaw: -0.5, pitch: 0, fov: 1.9 },
        mapPosition: { x: 83.2, y: 46.0 }, // số 6 trên sơ đồ
        hotspots: [
            {
                targetScene: "quang-truong",
                label: "Quay lại: Quảng trường khu trung tâm chiến khu",
                yaw: -2.899,
                pitch: 0.089,
            },
        ],
    },
    {
        id: "noi-chem-linh-444",
        name: "Địa điểm nơi chém trọng thương tên lính 444",
        shortName: "Nơi chém lính 444", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/noi-chem-linh-444.jpg", // mã ảnh: IMG_20261210_103834_00_182
        thumbnail: "assets/thumbnails/noi-chem-linh-444.png",
        audio: "assets/audio/noi-chem-linh-444.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/noi-chem-linh-444.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        mapPosition: { x: 49.5, y: 51.3 }, // số 7 trên sơ đồ
        hotspots: [],
    },
    {
        id: "khu-mo-3-liet-si",
        name: "Khu mộ 3 liệt sĩ",
        lazy: true,
        shortName: "Khu mộ 3 liệt sĩ", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/khu-mo-3-liet-si.jpg", // mã ảnh: IMG_20261210_101326_00_159
        thumbnail: "assets/thumbnails/khu-mo-3-liet-si.png",
        audio: "assets/audio/khu-mo-3-liet-si.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/khu-mo-3-liet-si.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        mapPosition: { x: 50.5, y: 31.4 }, // số 4 trên sơ đồ
        hotspots: [
            {
                targetScene: "quang-truong",
                label: "Đi đến Quảng trường khu trung tâm chiến khu",
                yaw: 3.046,
                pitch: 0.369,
            },
        ],
    },
    {
        id: "bia-ghi-cong",
        name: "Bia ghi công",
        lazy: true,
        shortName: "Bia ghi công", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/bia-ghi-cong.jpg", // mã ảnh: IMG_20261210_102111_00_166
        thumbnail: "assets/thumbnails/bia-ghi-cong.png",
        audio: "assets/audio/bia-ghi-cong.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/bia-ghi-cong.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        mapPosition: { x: 81.9, y: 31.6 }, // số 5 trên sơ đồ
        hotspots: [
            {
                targetScene: "tuong-dai",
                label: "Quay lại: Tượng đài các chiến sĩ du kích Ngọc Trạo",
                yaw: -2.748,
                pitch: 0.428,
            },
        ],
    },
    {
        id: "den-tho-tong-duy-tan",
        name: "Đền thờ Tống Duy Tân",
        lazy: true,
        shortName: "Đền thờ Tống Duy Tân", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/den-tho-tong-duy-tan.jpg", // mã ảnh: IMG_20261210_101529_00_129
        thumbnail: "assets/thumbnails/den-tho-tong-duy-tan.png",
        audio: "assets/audio/den-tho-tong-duy-tan.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/den-tho-tong-duy-tan.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        mapPosition: { x: 50.1, y: 56.3 }, // số 8 trên sơ đồ
        hotspots: [
            {
                targetScene: "cong-chinh-dien",
                label: "Quay lại: Góc chính diện cổng vào Khu trung tâm Chiến khu",
                yaw: 3.067,
                pitch: 0.192,
            },
        ],
    },
    {
        id: "tuong-dai",
        name: "Tượng đài các chiến sĩ du kích Ngọc Trạo",
        lazy: true,
        shortName: "Tượng đài", // tên ngắn trên thanh thumbnail
        group: "tuong-dai",
        groupName: "Tượng đài",
        groupLabel: "Toàn cảnh",
        panorama: "assets/panoramas/tuong-dai.jpg", // mã ảnh: IMG_20261210_095700_00_144
        thumbnail: "assets/thumbnails/tuong-dai.png",
        audio: "assets/audio/tuong-dai.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/tuong-dai.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        mapPosition: { x: 66.4, y: 31.6 }, // số 3 trên sơ đồ
        hotspots: [
            {
                targetScene: "quang-truong",
                label: "Quay lại: Quảng trường khu trung tâm chiến khu",
                yaw: 3.129,
                pitch: 0.073,
            },
            {
                targetScene: "khu-mo-3-liet-si",
                label: "Đi đến: Khu mộ 3 liệt sĩ",
                yaw: -1.373,
                pitch: 0.097,
            },
            {
                targetScene: "bia-ghi-cong",
                label: "Đi đến: Bia ghi công",
                yaw: 1.304,
                pitch: 0.121,
            },
        ],
    },
    {
        id: "tuong-dai-chinh-dien",
        name: "Góc chính diện tượng đài",
        group: "tuong-dai",
        groupLabel: "Chính diện",
        lazy: true,
        panorama: "assets/panoramas/tuong-dai-chinh-dien.jpg", // mã ảnh: IMG_20261210_095927_00_145
        thumbnail: "assets/thumbnails/tuong-dai-chinh-dien.png",
        // audio: "assets/audio/tuong-dai-chinh-dien.mp3",   // bỏ // khi đã có file ghi âm
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        mapPosition: { x: 66.4, y: 31.6 }, // số 3 trên sơ đồ
        hotspots: [],
    },
    {
        id: "tuong-dai-goc-phai",
        name: "Góc phải tượng đài",
        group: "tuong-dai",
        groupLabel: "Góc phải",
        lazy: true,
        panorama: "assets/panoramas/tuong-dai-goc-phai.jpg", // mã ảnh: IMG_20261210_100354_00_149
        thumbnail: "assets/thumbnails/tuong-dai-goc-phai.png",
        // audio: "assets/audio/tuong-dai-goc-phai.mp3",   // bỏ // khi đã có file ghi âm
        initialView: { yaw: -1.7, pitch: 0, fov: 1.9 },
        mapPosition: { x: 66.4, y: 31.6 }, // số 3 trên sơ đồ
        hotspots: [],
    },
    {
        id: "tuong-dai-goc-trai",
        name: "Góc trái tượng đài",
        group: "tuong-dai",
        groupLabel: "Góc trái",
        lazy: true,
        panorama: "assets/panoramas/tuong-dai-goc-trai.jpg", // mã ảnh: IMG_20261210_100230_00_147
        thumbnail: "assets/thumbnails/tuong-dai-goc-trai.png",
        // audio: "assets/audio/tuong-dai-goc-trai.mp3",   // bỏ // khi đã có file ghi âm
        initialView: { yaw: -1, pitch: 0, fov: 1.9 },
        mapPosition: { x: 66.4, y: 31.6 }, // số 3 trên sơ đồ
        hotspots: [],
    },
    {
        id: "sau-tuong-dai",
        name: "Phía sau tượng đài",
        group: "tuong-dai",
        groupLabel: "Phía sau",
        lazy: true,
        panorama: "assets/panoramas/sau-tuong-dai.jpg", // mã ảnh: IMG_20261210_100314_00_148
        thumbnail: "assets/thumbnails/sau-tuong-dai.png",
        audio: "assets/audio/sau-tuong-dai.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/sau-tuong-dai.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        mapPosition: { x: 66.4, y: 31.6 }, // số 3 trên sơ đồ
        hotspots: [],
    },
    {
        id: "tuong-sau-tuong-dai",
        name: "Mặt tường sau tượng đài",
        group: "tuong-dai",
        groupLabel: "Mặt tường sau",
        lazy: true,
        panorama: "assets/panoramas/tuong-sau-tuong-dai.jpg", // mã ảnh: IMG_20261210_101846_00_164
        thumbnail: "assets/thumbnails/tuong-sau-tuong-dai.png",
        audio: "assets/audio/tuong-sau-tuong-dai.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/tuong-sau-tuong-dai.txt",
        initialView: { yaw: 0.3, pitch: 0, fov: 1.9 },
        mapPosition: { x: 66.4, y: 31.6 }, // số 3 trên sơ đồ
        hotspots: [],
    },
    {
        id: "nha-bao-tang",
        name: "Nhà Bảo tàng truyền thống Ngọc Trạo",
        lazy: true,
        shortName: "Nhà Bảo tàng", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/nha-bao-tang.jpg", // mã ảnh: IMG_20261211_105519_00_256
        thumbnail: "assets/thumbnails/nha-bao-tang.png",
        audio: "assets/audio/nha-bao-tang.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/nha-bao-tang.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        mapPosition: { x: 76.4, y: 67.8 }, // số 9 trên sơ đồ
        hotspots: [
            {
                targetScene: "bt-trung-tam",
                label: "Đi đến: Phòng trung tâm",
                yaw: -0.032,
                pitch: 0.056,
            },
            {
                targetScene: "toan-canh-chien-khu",
                label: "Quay lại: Toàn cảnh Chiến khu du kích Ngọc Trạo",
                yaw: 3.14,
                pitch: -0.05,
            },
        ],
    },
    {
        id: "bt-trung-tam",
        name: "Không gian trung tâm - phòng truyền thống Ngọc Trạo",
        lazy: true,
        group: "bt-trung-tam",
        groupName: "Phòng truyền thống Ngọc Trạo",
        groupLabel: "Trung tâm",
        shortName: "Phòng trung tâm", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/bt-trung-tam.jpg", // mã ảnh: IMG_20261210_155253_00_241
        thumbnail: "assets/thumbnails/bt-trung-tam.png",
        audio: "assets/audio/bt-trung-tam.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/bt-trung-tam.txt",
        initialView: { yaw: -3, pitch: 0.2, fov: 1.9 },
        mapPosition: { x: 28.3, y: 87.2 }, // số 11 trên sơ đồ
        hotspots: [
            {
                targetScene: "nha-bao-tang",
                label: "Quay lại: Nhà Bảo tàng truyền thống Ngọc Trạo",
                yaw: 0.087,
                pitch: 0.204,
            },
            {
                targetScene: "bt-ben-trai",
                label: "Đi đến: Không gian bên trái - phòng truyền thống Ngọc Trạo",
                yaw: 1.579,
                pitch: 0.388,
            },
            {
                targetScene: "bt-ben-phai",
                label: "Đi đến: Không gian bên phải - phòng truyền thống Ngọc Trạo",
                yaw: -1.386,
                pitch: 0.291,
            },
        ],
    },
    {
        id: "bt-ben-trai",
        name: "Không gian bên trái - phòng truyền thống Ngọc Trạo",
        group: "bt-trung-tam",
        groupName: "Phòng truyền thống Ngọc Trạo",
        groupLabel: "Bên trái",
        shortName: "Phòng bên trái", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/bt-ben-trai.jpg", // mã ảnh: IMG_20261210_155253_00_242
        thumbnail: "assets/thumbnails/bt-ben-trai.png",
        audio: "assets/audio/bt-ben-trai.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/bt-ben-trai.txt",
        initialView: { yaw: 2.5, pitch: 0.2, fov: 1.9 },
        mapPosition: { x: 17.3, y: 87.1 }, // số 12 trên sơ đồ
        hotspots: [
            {
                targetScene: "bt-trung-tam",
                label: "Quay lại: Không gian trung tâm - phòng truyền thống Ngọc Trạo",
                yaw: -1.661,
                pitch: 0.43,
            },
        ],
    },
    {
        id: "bt-ben-phai",
        name: "Không gian bên phải - phòng truyền thống Ngọc Trạo",
        lazy: true,
        group: "bt-trung-tam",
        groupName: "Phòng truyền thống Ngọc Trạo",
        groupLabel: "Bên phải",
        shortName: "Phòng bên phải", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/bt-ben-phai.jpg", // mã ảnh: IMG_20261210_155253_00_243
        thumbnail: "assets/thumbnails/bt-ben-phai.png",
        audio: "assets/audio/bt-ben-phai.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/bt-ben-phai.txt",
        initialView: { yaw: 2.5, pitch: 0.2, fov: 1.9 },
        mapPosition: { x: 39.4, y: 87.2 }, // số 13 trên sơ đồ
        hotspots: [],
    },
    {
        id: "bt-ngan-phai",
        name: "Không gian phòng ngăn bên phải - phòng truyền thống Ngọc Trạo",
        lazy: true,
        group: "bt-trung-tam",
        groupName: "Phòng truyền thống Ngọc Trạo",
        groupLabel: "Ngăn bên phải",
        shortName: "Phòng ngăn bên phải", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/bt-ngan-phai.jpg", // mã ảnh: IMG_20261210_155253_00_245
        thumbnail: "assets/thumbnails/bt-ngan-phai.png",
        audio: "assets/audio/bt-ngan-phai.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/bt-ngan-phai.txt",
        initialView: { yaw: 1.1, pitch: 0.2, fov: 1.9 },
        hotspots: [],
    },
    {
        id: "bt-ngan-trai",
        name: "Không gian phòng ngăn bên trái - phòng truyền thống Ngọc Trạo",
        lazy: true,
        group: "bt-trung-tam",
        groupName: "Phòng truyền thống Ngọc Trạo",
        groupLabel: "Ngăn bên trái",
        shortName: "Phòng ngăn bên trái", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/bt-ngan-trai.jpg", // mã ảnh: IMG_20261210_155253_00_247
        thumbnail: "assets/thumbnails/bt-ngan-trai.png",
        audio: "assets/audio/bt-ngan-trai.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/bt-ngan-trai.txt",
        initialView: { yaw: -3, pitch: 0.2, fov: 1.9 },
        hotspots: [],
    },
    {
        id: "sa-ban",
        name: "Sa bàn khu di tích",
        lazy: true,
        shortName: "Sa bàn khu di tích", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/sa-ban.jpg", // mã ảnh: IMG_20261211_101719_00_253
        thumbnail: "assets/thumbnails/sa-ban.png",
        audio: "assets/audio/sa-ban.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/sa-ban.txt",
        initialView: { yaw: -0.2, pitch: 1.5, fov: 1.9 },
        mapPosition: { x: 82.8, y: 84.5 }, // số 10 trên sơ đồ
        hotspots: [
            {
                targetScene: "nha-bao-tang",
                label: "Quay lại: Nhà Bảo tàng truyền thống Ngọc Trạo",
                yaw: 3.139,
                pitch: -0.049,
            },
        ],
        infoSpots: [
            {
                id: "can-canh-san-ban",
                title: "Cận cảnh sa bàn",
                textFile: "assets/content/sa-ban.txt",
                images: [
                    { src: "assets/flat/IMG_5669.jpg", caption: "Ảnh 1" },
                    { src: "assets/flat/IMG_5672.jpg", caption: "Ảnh 2" },
                    { src: "assets/flat/IMG_5673.jpg", caption: "Ảnh 3" },
                    { src: "assets/flat/IMG_5674.jpg", caption: "Ảnh 4" },
                    { src: "assets/flat/IMG_5677.jpg", caption: "Ảnh 5" },
                    { src: "assets/flat/IMG_5678.jpg", caption: "Ảnh 6" },
                    { src: "assets/flat/IMG_5679.jpg", caption: "Ảnh 7" },
                ],
                yaw: -0.2,
                pitch: 1.5,
            },
        ],
    },
    {
        id: "duong-mon-ma-mau",
        name: "Đường mòn từ khu trung tâm lên đồi Ma Mầu",
        lazy: true,
        shortName: "Đường mòn lên Ma Mầu", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/duong-mon-ma-mau.png", // mã ảnh: (chưa có mã)
        thumbnail: "assets/thumbnails/duong-mon-ma-mau.png",
        audio: "assets/audio/duong-mon-ma-mau.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/duong-mon-ma-mau.txt",
        initialView: { yaw: 2, pitch: 0, fov: 1.9 },
        hotspots: [
            {
                targetScene: "doi-ma-mau",
                label: "Đi đến: Đồi Ma Mầu",
                yaw: 1.867,
                pitch: -0.003,
            },
        ],
    },
    {
        id: "doi-ma-mau",
        name: "Đồi Ma Mầu – toàn cảnh và khu vực đóng quân",
        lazy: true,
        shortName: "Đồi Ma Mầu", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/toan-canh-chien-khu.JPG", // mã ảnh: DJI_20261211102628_0007_D
        thumbnail: "assets/thumbnails/doi-ma-mau.png",
        audio: "assets/audio/doi-ma-mau.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/doi-ma-mau.txt",
        initialView: { yaw: 0, pitch: 0.4, fov: 0.8 },
        mapPosition: { x: 66.3, y: 15.7 }, // số 14 trên sơ đồ
        hotspots: [
            {
                targetScene: "khu-trung-tam-toan-canh",
                label: "Đi đến: Khu trung tâm chiến khu – toàn cảnh",
                yaw: -0.009,
                pitch: 0.996,
            },
            {
                targetScene: "nha-bao-tang",
                label: "Đi đến: Nhà Bảo tàng truyền thống Ngọc Trạo",
                yaw: 1.376,
                pitch: 1.219,
            },
        ],
    },
    {
        id: "gieng-trac-loai",
        name: "Giếng du kích – Giếng Trạc Loài",
        lazy: true,
        shortName: "Giếng Trạc Loài", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/gieng-trac-loai.png", // mã ảnh: vlcsnap-2026-12-16-12h10m46s713-360 - GIENG TRAC LOAI
        thumbnail: "assets/thumbnails/gieng-trac-loai.png",
        audio: "assets/audio/gieng-trac-loai.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/gieng-trac-loai.txt",
        initialView: { yaw: 2, pitch: 0, fov: 1.9 },
        hotspots: [],
    },
    {
        id: "hang-treo",
        name: "Hang Treo – toàn cảnh cửa hang và cảnh quan",
        lazy: true,
        shortName: "Hang Treo", // tên ngắn trên thanh thumbnail
        group: "hang-treo",
        groupName: "Hang Treo",
        groupLabel: "Cửa hang",
        panorama: "assets/panoramas/hang-treo.jpg", // mã ảnh: vlcsnap-2026-12-16-12h10m46s713-360 - HANG TREO 1
        thumbnail: "assets/thumbnails/hang-treo.png",
        audio: "assets/audio/hang-treo.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/hang-treo.txt",
        initialView: { yaw: 0, pitch: 0.8, fov: 1.9 },
        mapPosition: { x: 92.9, y: 13.6 }, // số 15 trên sơ đồ
        hotspots: [
            {
                targetScene: "hang-treo-trong",
                label: "Đi đến: Hang Treo – không gian bên trong",
                yaw: -0.15,
                pitch: 0.83,
            },
        ],
    },
    {
        id: "hang-treo-trong",
        name: "Hang Treo – không gian bên trong (nếu được phép)",
        group: "hang-treo",
        groupLabel: "Trong hang",
        lazy: true,
        panorama: "assets/panoramas/hang-treo-trong.jpg", // mã ảnh: vlcsnap-2026-12-16-12h10m46s713-360 - HANG TREO 2
        thumbnail: "assets/thumbnails/hang-treo-trong.png",
        audio: "assets/audio/hang-treo-trong.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/hang-treo-trong.txt",
        initialView: { yaw: -0.5, pitch: 0.3, fov: 1.9 },
        mapPosition: { x: 92.9, y: 13.6 }, // số 15 trên sơ đồ
        hotspots: [
            {
                targetScene: "hang-treo",
                label: "Quay lại: Hang Treo",
                yaw: 2.27,
                pitch: 0.262,
            },
        ],
    },
    {
        id: "su-kien-thanh-lap-19-9-1941",
        name: "Diễn biến lịch sử – lễ thành lập đội du kích 19/9/1941",
        lazy: true,
        shortName: "Lễ thành lập 19/9/1941", // tên ngắn trên thanh thumbnail
        // panorama: "assets/panoramas/su-kien-thanh-lap-19-9-1941.jpg", // mã ảnh: dùng chung ảnh nền của cảnh 27
        images: [
            {
                src: "assets/panoramas/su-kien-thanh-lap-19-9-1941.jpg",
                caption:
                    "Diễn biến lịch sử – lễ thành lập đội du kích 19/9/1941: https://www.youtube.com/watch?v=nm4haKJWVD4",
            },
        ],
        thumbnail: "assets/thumbnails/su-kien-thanh-lap-19-9-1941.png",
        audio: "assets/audio/su-kien-thanh-lap-19-9-1941.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/su-kien-thanh-lap-19-9-1941.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        infoSpots: [],
        hotspots: [],
    },
    {
        id: "su-kien-chien-dau-19-10-1941",
        name: "Diễn biến lịch sử – chiến đấu tại khu trung tâm ngày 19/10/1941",
        shortName: "Chiến đấu 19/10/1941", // tên ngắn trên thanh thumbnail
        // panorama: "assets/panoramas/su-kien-chien-dau-19-10-1941.jpg", // mã ảnh: dùng chung ảnh nền của cảnh 07
        images: [
            {
                src: "assets/panoramas/su-kien-chien-dau-19-10-1941.jpg",
                caption:
                    "Diễn biến lịch sử – chiến đấu tại khu trung tâm ngày 19/10/1941: https://www.youtube.com/watch?v=nm4haKJWVD4",
            },
        ],
        thumbnail: "assets/thumbnails/su-kien-chien-dau-19-10-1941.png",
        audio: "assets/audio/su-kien-chien-dau-19-10-1941.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/su-kien-chien-dau-19-10-1941.txt",
        initialView: { yaw: 0, pitch: 0, fov: 1.9 },
        infoSpots: [],
        hotspots: [],
    },
    {
        id: "tong-ket",
        name: "Tổng kết – giá trị lịch sử và tuyến tham quan",
        lazy: true,
        shortName: "Tổng kết", // tên ngắn trên thanh thumbnail
        panorama: "assets/panoramas/khu-trung-tam-toan-canh.JPG", // mã ảnh: DJI_20261210132535_0002_D
        thumbnail: "assets/thumbnails/tong-ket.png",
        audio: "assets/audio/tong-ket.mp3", // bỏ // khi đã có file ghi âm
        descriptionFile: "assets/content/tong-ket.txt",
        initialView: { yaw: 0, pitch: 0.5, fov: 1.9 },
        hotspots: [
            {
                targetScene: "cong-chinh-dien",
                label: "Đi đến: Cổng vào khu trung tâm",
                yaw: -0.011,
                pitch: 0.786,
            },
            {
                targetScene: "nha-bao-tang",
                label: "Đi đến: Nhà Bảo tàng truyền thống Ngọc Trạo",
                yaw: 1.325,
                pitch: 0.887,
            },
        ],
    },
];

/**
 * Chế độ "Tự chuyển cảnh" (nút bật/tắt ở thanh phía dưới). Khi bật: phát thuyết minh từng cảnh,
 * hết audio thì đi tiếp cảnh kế theo thứ tự trong mảng `scenes`.
 *  - dwellMs   : thời gian ở lại một cảnh khi KHÔNG có/không phát được thuyết minh (ms)
 *  - endPauseMs: nghỉ sau khi thuyết minh kết thúc, trước khi sang cảnh kế (ms)
 *  - loop      : true = hết cảnh cuối thì quay về cảnh đầu; false = dừng ở cảnh cuối
 *  - includeGroupViews: true = đi qua cả các góc nhìn phụ của mỗi địa điểm; false = chỉ cảnh chính
 */
const AUTO_TOUR = {
    dwellMs: 12000,
    endPauseMs: 1500,
    loop: false,
    includeGroupViews: true,
};

/** Cảnh mở đầu. */
const START_SCENE_ID = "toan-canh-chien-khu";
