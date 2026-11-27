# Nghiệm thu M3 — phần chạy trên trình duyệt (localhost:3011, 27/11/2026)

Phần tính số (T1–T12, T14, T16, T17, T19–T21, T25, T27) chạy bằng `node scripts/test-m3.mjs` → `ket_qua_test_node.md` (100 PASS · 0 FAIL).
Các test dưới đây cần giao diện; chạy bằng script DOM trong tab trình duyệt.

| # | Kiểm tra | Cách chạy | Kết quả thực tế | KQ |
|---|---|---|---|---|
| T13 | Định dạng số | Quét `innerText` của `<main>` ở M3 (A) | 0 chuỗi `\d+\.\d{1,2} (tỷ\|tr)`; 0 số ≥ 10.000 thiếu phân cách nghìn; không NaN/undefined | **PASS** |
| T15 | Không còn ô "Thiếu …" đỏ | Quét DOM M3 | 0 chuỗi "Thiếu" | **PASS** |
| T16 | Nút gạt khách tiệc không đổi Kênh/TT/KPI/đối soát | So `innerText` phần trên cụm Khung giờ khi gạt Khách tiệc ↔ Tất cả (bộ B) | Giống nhau từng ký tự; Khung giờ đổi (Tiệc: 67 HĐ · 525,3 tr) | **PASS** |
| T18 | In Báo Cáo | Chrome headless `--print-to-pdf` (A và B qua URL hash) | A: 13 trang · B: 12 trang · 842×595 pt (A4 ngang) · mỗi khối nằm trọn trang · lề trên mỗi trang "Đang xem: … · M3 Công suất & Kênh bán", lề dưới "Trang n/N" · thanh lọc dạng dropdown không in | **PASS** |
| T22 | Logic cây chọn | Bấm checkbox trong cây | Bỏ NCB → 3 CH con bỏ, Toàn chuỗi "một phần", nhãn "4 cửa hàng"; tick lại NCB → đủ 3 con; bỏ The Mett → NCB "một phần", "6 cửa hàng"; bỏ hết → tự về "Toàn chuỗi (7)" + nhắc "Phải chọn ít nhất 1 cửa hàng"; chỉ NDC → "NDC (2)"; bật Khác → "NDC (2) + Khác (4)"; chỉ The Mett → "NCB · The Mett" | **PASS** |
| T23 | Kỳ | Chọn Từ T10, Đến T5 | Tự đổi thành T5/26 → T10/26; "So với: T11/25 → T4/26 (cùng độ dài 6 tháng)"; chọn Đến T11 (chưa đủ ngày, gắn ⚠) → "So với: T10/25 → T4/26 (bình quân/ngày)" | **PASS** |
| T24 | Giữ state | Lọc E ở M3 → lần lượt M0, M1, M2, M4, M5, M6, M7, M7.1, M7.2, M8, M9, M10, M11, R1 → M3 | Mọi màn giữ "NCB · The Mett · T1/26 → T10/26", hash luôn `#<màn>?st=NCB_MET&from=2026-01&to=2026-10`. Mở lại bằng URL `#m9?st=NCB_MET&from=2026-08&to=2026-10` (tải lại trang) → đúng phạm vi + kỳ | **PASS** |
| T25 | Cửa hàng khác (giao diện) | Bộ D, bật/tắt "Cửa hàng khác" | Net M1 1.285,0 → 1.329,7 tr đ (+44,7) = dòng "Cộng nhóm Khác" 44,7; nhóm Khác tách riêng; đối soát 4/4 = 0 ✓ | **PASS** |
| T26 | Toàn Hub, bộ lọc E | Đọc Net từng màn | M0 = 6,91 tỷ · M1 = 6,91 tỷ · M3 = 6.910,9 tr đ (store_month NCB·The Mett T1–T10 = 6.910.918.652 đ). Dòng thông báo cấp lọc hiện ở M4, M5, M6, M7, M7.1, M8, M9, M10, M11 (vd "M9 Partnership chỉ lọc tới cấp brand — đang hiển thị NCB (cả 3 cửa hàng)"; M8 "chỉ có số liệu toàn chuỗi"). M2, M7.2, R1 lọc được tới cửa hàng → không thông báo. Module cấp brand tự nâng phạm vi: M9 T8–T10 hiện 6,85 tỷ = Net NCB 3 CH (6.851.325.808 đ), không trộn mẫu số The Mett | **PASS** |
| F | Bộ F trên giao diện (NCB·SKC + NDC·Berkley, T8–T10) | URL hash | Nhãn "2 cửa hàng"; bảng so sánh có "Cộng NCB", "Cộng NDC", TỔNG; đối soát 4/4 = 0 ✓ | **PASS** |

Ảnh/PDF: `M3_in_bo_loc_A_T1-T10.pdf`, `M3_in_bo_loc_B_T10.pdf`.
