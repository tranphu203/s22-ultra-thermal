# Samsung Galaxy S22 Ultra — Thermal, FPS & Overload Simulator

**Phòng thí nghiệm mô phỏng nhiệt độ, FPS & quá tải tương tác cho Samsung Galaxy S22 Ultra** — chạy trực tiếp trên trình duyệt, không phụ thuộc thư viện ngoài (zero-dependency HTML5/CSS3/ES Modules).

An interactive browser-based 2D heat diffusion, thermal throttling, FPS, and overload simulator modeled after the Samsung Galaxy S22 Ultra's internal layout.

---

## Tính năng nổi bật / Highlights

- **Mô phỏng khuếch tán nhiệt 2D (`24×48` ô lưới) chuẩn bố cục mặt lưng S22 Ultra:** Tách lớp chồng lấp (SoC + Gel-TIM/Nano-TIM, Buồng hơi Thép không gỉ ép kép 0.4mm hình chữ S/L, Pin 5000mAh) cùng Khung Armor Aluminum, Cụm Camera 108MP góc trên-trái, IC sạc 45W và khe S-Pen góc dưới-phải.
- **3 góc nhìn trực quan:**
  - `🌡️ Bản đồ nhiệt FLIR` (thang màu Ironbow 20°C–58°C, mũi tên hướng dòng nhiệt & hạt luồng nhiệt động).
  - `🔬 X-Ray & Luồng nhiệt` (hiển thị lớp linh kiện bên trong kết hợp bản đồ nhiệt bán trong suốt).
  - `📱 Màn hình AMOLED` (mô phỏng tốc độ khung hình thực tế, khựng frame-pacing, hạ tần số quét LTPO, tự giảm độ sáng và cảnh báo One UI).
- **Chế độ So sánh A/B song song:** So sánh trực tiếp theo thời gian thực với thanh chênh lệch Δ (nhiệt vỏ, SoC, FPS, công suất) và biểu đồ kép:
  - Snapdragon 8 Gen 1 vs Exynos 2200
  - Có Buồng hơi (Vapor Chamber) vs Không có VC
  - GOS Bật vs GOS Tắt
  - Không quạt vs Quạt sò lạnh Peltier
  - Trần máy vs Ốp lưng dày
- **Ghim đầu dò nhiệt (Click-to-pin):** Di chuột xem nhiệt độ từng vùng, hoặc nhấp trực tiếp lên thân máy (chế độ Đơn) để ghim tối đa **3 điểm đo (P1–P3)** theo thời gian thực.
- **Tùy chỉnh công suất SoC:** Chọn nhanh 6 kịch bản (`Idle`, `YouTube 4K HDR`, `Quay 8K`, `Genshin Max 60`, `3DMark Stress`, `Burn-in Quá tải`) hoặc kéo thanh **Tùy chỉnh công suất (1.0W – 16.0W)**.
- **Biểu đồ HiDPI tương tác & Xuất dữ liệu:** Trục nhiệt độ (°C) & FPS sắc nét, đường giới hạn khớp chuẩn tỷ lệ, rê chuột xem thông số từng thời điểm, và xuất dữ liệu ra **CSV (UTF-8 BOM cho Excel)** hoặc **JSON**.
- **Chuẩn Accessibility & Phím tắt:** Hỗ trợ điều hướng bàn phím đầy đủ, chuẩn ARIA (`tablist`, `switch`, live announcements), hộp thoại `<dialog>` phím tắt, `prefers-reduced-motion`, và `forced-colors` mode.

---

## Bắt đầu nhanh / Quick Start

### Cách 1: Mở trực tiếp bản đơn tệp (Offline / `file://`)
Tải hoặc mở thẳng tệp [`s22-ultra-thermal-sim.html`](./s22-ultra-thermal-sim.html) bằng Chrome, Edge, Safari hoặc Firefox. Không cần cài đặt hay chạy server.

### Cách 2: Chạy máy chủ cục bộ (Modular ESM)
Yêu cầu Node.js >= 20:

```bash
npm run serve
```

Mở trình duyệt tại `http://127.0.0.1:4173/index.html`.

### Cách 3: Triển khai GitHub Pages
Repo đã kèm sẵn workflow [`.github/workflows/pages.yml`](./.github/workflows/pages.yml). Trong phần **Settings → Pages → Build and deployment**, chọn **Source: GitHub Actions** để tự động triển khai khi push lên `main`.

---

## Cấu trúc mã nguồn

```text
s22-ultra-thermal/
├── index.html                    # Giao diện HTML ngữ nghĩa (bản modular)
├── styles/
│   └── main.css                  # CSS hiện đại với @layer, design tokens & responsive
├── src/
│   ├── constants.js              # Hằng số lưới, cấu hình SoC/tác vụ & hàm tiện ích
│   ├── thermal-engine.js         # Engine vật lý khuếch tán nhiệt 2D (không phụ thuộc DOM)
│   ├── phone-renderer.js         # Bộ vẽ Canvas HiDPI (FLIR, X-Ray, AMOLED, ghim đầu dò)
│   ├── chart-renderer.js         # Biểu đồ telemetry HiDPI với ResizeObserver & tooltip
│   ├── export.js                 # Xuất CSV / JSON
│   └── main.js                   # Bộ điều khiển giao diện, chế độ A/B, phím tắt & ARIA
├── scripts/
│   ├── build-standalone.mjs      # Đóng gói ra s22-ultra-thermal-sim.html & kiểm tra cú pháp
│   └── dev-server.mjs            # Máy chủ tĩnh nội bộ phục vụ ESM
├── tests/
│   ├── thermal-engine.test.js    # Unit test cho vật lý nhiệt, LTPO, GOS, Peltier & reset
│   └── export-and-build.test.js  # Unit test cho bảng màu, CSV/JSON & bản đóng gói
├── .github/workflows/
│   ├── ci.yml                    # Kiểm tra bundle & chạy unit test trên Node 22
│   └── pages.yml                 # Triển khai static site lên GitHub Pages
├── s22-ultra-thermal-sim.html    # Bản đơn tệp được sinh tự động (đừng sửa tay)
├── package.json
└── LICENSE                       # Giấy phép MIT
```

---

## Mô hình vật lý & những cải tiến chính (v2)

- **Buồng hơi Thép không gỉ 0.4mm chữ S/L & Gel-TIM/Nano-TIM:** Tách mặt nạ đa tầng (`socMask`, `vcMask`, `batMask`) giúp đầu bay hơi trên SoC không bị khoét rỗng và vùng Pin dưới buồng hơi vẫn giữ nguyên nhiệt dung cùng nhiệt nội trở khi sạc/xả.
- **Truyền nhiệt 2 pha + Trung bình điều hòa:** Mô phỏng trao đổi nhiệt ẩn bay hơi – ngưng tụ dọc lòng buồng hơi (có suy giảm bão hòa hơi *dry-out* trên ~8.5W) kết hợp độ dẫn mặt phân cách trung bình điều hòa $\frac{2k_1k_2}{k_1+k_2}$ để tránh rò nhiệt phi vật lý sang khe S-Pen, ổn định ở tốc độ tới `5x`.
- **Chuẩn hình chiếu mặt lưng S22 Ultra:** Cụm camera 108MP góc trên-trái, SoC góc trên-phải, Pin 5000mAh lệch trái, khe S-Pen góc dưới-phải và nút bấm bên cạnh trái khi xem FLIR/X-Ray.
- **LTPO thích ứng chính xác:** Thứ tự kiểm tra hạ tần số quét `> limit + 6.0°C → 48Hz` trước `> limit + 2.5°C → 60Hz` (khắc phục nhánh `48Hz` trước đây không thể chạm tới).
- **Tương tác Sò lạnh Peltier & Ốp lưng dày:** Tách riêng trao đổi nhiệt đối lưu không khí và làm lạnh chủ động Peltier; ốp dày làm giảm hiệu quả tiếp xúc truyền lạnh xuống còn ~35%.
- **Bảo vệ sạc nhanh & ngắt khẩn cấp:** Tạm ngắt sạc 45W có trễ (hysteresis) khi pin/vỏ quá nóng và khóa khởi động lại khi máy chưa nguội xuống dưới `48°C` (vỏ) / `85°C` (SoC).
- **Nhãn linh kiện & giới hạn FPS chuẩn:** Đầu dò tự đổi tên theo chip đang chọn (`Snapdragon 8 Gen 1` / `Exynos 2200`); các tác vụ cố định giữ đúng trần FPS (`YouTube ≤ 60`, `Quay 8K ≤ 30`).
- **Tỷ lệ trục biểu đồ đồng nhất:** Đường vàng giới hạn nhiệt và đường cong nhiệt độ dùng chung một hàm ánh xạ tọa độ `tempToY`, hỗ trợ HiDPI (`devicePixelRatio`).

> **Lưu ý:** Đây là mô hình giáo dục mô phỏng xu hướng nhiệt động lực học trên thiết bị di động, không sử dụng dữ liệu đo kiểm phòng lab chính thức của Samsung.

---

## Phím tắt bàn phím

| Phím | Tác vụ |
| --- | --- |
| `Space` / `P` | Tạm dừng hoặc tiếp tục mô phỏng |
| `R` | Làm nguội về nhiệt độ phòng & đặt lại |
| `1` / `2` / `3` | Chuyển góc nhìn FLIR / X-Ray / Màn hình AMOLED |
| `C` | Bật / tắt chế độ So sánh A/B |
| `?` | Mở hộp thoại hướng dẫn & phím tắt |
| `Esc` | Đóng hộp thoại |

---

## Lệnh phát triển

```bash
# Đóng gói lại bản đơn tệp s22-ultra-thermal-sim.html
npm run build

# Kiểm tra bản đơn tệp có đồng bộ với mã nguồn src/ và styles/ hay không
npm run build:check

# Chạy toàn bộ unit test (dùng node:test có sẵn trong Node 22)
npm test
```

> Sau khi chỉnh sửa `index.html`, `styles/main.css` hoặc các tệp trong `src/`, luôn chạy `npm run build` trước khi commit.

---

## Giấy phép / License

Phát hành theo [giấy phép MIT](./LICENSE) — Copyright (c) 2026 TranHoangPhu.
