# M3 · CÔNG SUẤT & KÊNH BÁN — bản dành cho Tài chính

| | |
|---|---|
| **Câu hỏi** | Bán lúc nào, ở đâu, qua kênh nào, thu bằng gì — và mọi con số có khớp M1 không? |
| **`activeView`** | `m3` |
| **View** | `src/views/CapacityView.tsx` · mô hình tính `src/views/capacity/m3Model.ts` · định dạng số `src/views/capacity/fmt.ts` |
| **ETL** | `tools/build_month.py` → `m3_sheets()` (7 sheet `m3_*` theo tháng × cửa hàng) |
| **Loader** | `scripts/build-data.mjs` → `buildM3()` → `src/data/capacity.json` khoá `m3` |
| **Luật** | `data_contract.json` → `$m3` (khung giờ · kênh phục vụ · nguồn khách · nhóm PTTT · phí · thời gian ngồi · gộp tài khoản) |
| **Nghiệm thu** | `node scripts/test-m3.mjs` (Node chạy đúng `m3Model.ts`) · biên bản `docs/modules/M3_nghiem_thu/` |
| **Cập nhật** | 27/11/2026 — làm theo brief "BRIEF SỬA M3 · BẢN DÀNH CHO TÀI CHÍNH" |

---

## 1. Chuỗi trace

```
L0 S02 bảng kê hoá đơn (accounting_sale Tn.2026.xlsx, sheet "Tất cả cửa hàng")
  └─ tools/build_month.py read_pos(): làm sạch, map cửa hàng bằng dim_store.aliases (store_code)
       └─ m3_sheets(): mỗi HĐ gắn seg (lẻ/tiệc) · service (kênh phục vụ) · source (nguồn khách) · daypart
            ├─ m3_channel  tháng × CH × seg × kênh phục vụ × nguồn × nhãn Nguồn POS
            ├─ m3_daypart  tháng × CH × seg × khung giờ
            ├─ m3_heat     tháng × CH × seg × thứ × giờ vào
            ├─ m3_dwell    tháng × CH × seg: n · tổng phút · loại > 240′ · histogram phút (trung vị chính xác)
            ├─ m3_zone     tháng × CH × kênh × khu vực
            ├─ m3_staff    tháng × CH × tài khoản thu ngân
            ├─ m3_cap      tháng × CH: số bàn có HĐ tại chỗ · số ngày có HĐ
            └─ payment     tháng × CH × PTTT (sheet cũ, dùng lại)
  └─ scripts/build-data.mjs buildM3(): nhóm PTTT (luật $m3.pay_rules) · gộp tài khoản ($m3.staff_alias)
       · dòng đối soát adj = store_month (M1) − Σ bảng kê · mặt nạ ngày có dữ liệu (daily, nguồn M1)
       · chốt QA 18 → src/data/capacity.json.m3 → m3Model.ts → CapacityView
```

Mọi khối dựng từ **cùng một danh sách hoá đơn** nên Σ kênh = Σ PTTT = Σ khung giờ = Σ thứ × giờ tới từng đồng.
Bảng kê lệch báo cáo doanh thu ngày (nguồn M1) ở đâu thì dòng **"Đối soát nguồn (DT ngày − bảng kê)"** hiện riêng
trong mọi bảng → TỔNG mỗi bảng = Net M1. Không vá hằng số trong view (NT1/NT2).

**Net** = cột `Tổng tiền` của bảng kê = cùng base với M1, **đã gồm VAT và phí phục vụ**
(kiểm từ cột thô: `Tổng tiền = Tổng tiền (không bao gồm VAT) + Thuế`; `không bao gồm VAT = Thanh toán sau giảm giá + Phí dịch vụ`).

## 2. Thứ tự khối trên trang

1. **KPI** — Net · TC · AOV (= Net ÷ TC) · TA (= Net ÷ Guest) · Net/bàn/ngày; Δ so kỳ trước cùng độ dài
   (bình quân/ngày + ⚠ nếu có tháng chưa trọn; không có kỳ trước → `—` kèm lý do).
2. **So sánh cửa hàng** (khi phạm vi > 1 CH — đặt ngay sau các thẻ KPI, trước Khung giờ) — nhóm theo brand, CH ngoài 7 CH chính vào nhóm **Khác**, dòng cộng nhóm + TỔNG (gồm Net · % Net · TC · AOV · TA · Net/bàn/ngày · % tiền mặt; đã bỏ cột Δ Net/ngày và dòng mô tả).
3. **Khung giờ** (nút gạt cục bộ Tất cả / Khách lẻ / Khách tiệc) — bảng khung giờ chuẩn hoá · cột đôi **Net/ngày theo khung: kỳ này vs kỳ trước** · heatmap Thứ × Giờ vào (thang 5 bậc màu đậm rõ từ thấp → đỉnh cao điểm, tự thích ứng tương phản sáng/tối) · khu vực bàn (kênh Tại chỗ) · thời gian ngồi (biểu đồ cột TB + trung vị với đường nét đứt TB chuỗi nổi bật kèm nhãn pill phía trên không đè cột, kèm bảng Net/bàn/ngày; đã bỏ dòng mô tả chi tiết).
   **So sánh kỳ trước ở khung giờ** — thêm 02/12/2026 (câu hỏi "Net CH giảm thì giảm ở khung nào?" — cột % Net là tỷ trọng
   trong kỳ nên không trả lời được, còn dễ đọc sai: khung giảm ít hơn trung bình vẫn thấy tỷ trọng *tăng*):
   - Bảng khung giờ thêm cột **Net/ngày (tr đ)**; ba ô Net/ngày · TC · AOV có dòng Δ **bình quân/ngày** (hai kỳ khác số ngày —
     Net hoặc TC ÷ số ngày có dữ liệu `dataDays` của từng kỳ; AOV so thẳng) bằng `DeltaText` + nhãn kỳ (`vs T10/26`). Dòng đối soát không có Δ.
   - Biểu đồ cột đôi đổi thành **Net/ngày theo khung · T11/26 vs T10/26** (xám = kỳ trước, vàng = kỳ đang xem; tooltip có Δ ▲/▼ màu).
   - Kỳ so sánh theo QT2.3: có kỳ liền trước cùng độ dài (`prevMonths`) → so cả kỳ; không có → so **tháng cuối kỳ với tháng liền trước**
     (nhãn `T11/26 vs T10/26`, các cột khác vẫn là cả kỳ); không có cả hai (vd. lọc T1/26 — tháng đầu dữ liệu) → `—` kèm lý do
     và biểu đồ quay về `% thời gian mở cửa vs % Net` cũ.
   - Chịu nút gạt Tất cả / Lẻ / Tiệc như phần còn lại của Khung giờ. Không chỉ số nào áp ngoại lệ "càng thấp càng tốt".
   Ngay dưới hai khung Khu vực bàn / Thời gian ngồi là hàng **Boxplot (phân bố)** — thêm 28/11/2026, chịu nút gạt Tất cả / Lẻ / Tiệc:
   - **Phân bố Net/ngày theo thứ** (dưới Khu vực bàn): mỗi điểm = Σ Net các CH đang chọn trong một ngày, nguồn M1 doanh thu ngày
     (`src/data/daily.json` → `rows` / `party`; lẻ = rows − party). Khách tiệc chỉ lấy ngày có HĐ tiệc, số ngày không có tiệc ghi ở mô tả.
     Hàm `dailyNetByDow()`.
   - **Phân bố thời gian ngồi theo cửa hàng** (1 CH → theo tháng; dưới Thời gian ngồi): cùng tập HĐ với `dwellStats` (Tại chỗ, đã loại > 240′; mô tả thẻ trên giao diện rút gọn không hiện `, đã loại > 240′`),
     tứ phân vị tính chính xác từ histogram phút `m3_dwell`. Hàm `dwellBox()` — trung vị = đúng số trung vị của khung Thời gian ngồi.
   - Cách vẽ chung: hộp = Q1–Q3 · vạch = trung vị (in số đậm ở đầu râu) · râu = **P10–P90** (không dùng 1,5×IQR vì dữ liệu lệch phải mạnh)
     · ◆ = trung bình · nét đứt = trung vị cả phạm vi · trục ghi số ngày / số HĐ (n) từng hộp · tooltip có min/max.
     Phân vị nội suy tuyến tính giữa hai hạng kề (`arrayBox`, `histBox` trong `m3Model.ts`).
   - Mỗi khung có **một dòng đọc nhanh** sinh từ số: thứ có trung vị cao/thấp nhất, thứ dao động rộng nhất; CH có ¼ số HĐ đóng trong ≤ 2′
     (n ≥ 30) → ghi rõ thời gian ở CH đó phản ánh thao tác POS (gọi món & trả tiền tại quầy), không phải thời gian khách ngồi thật.
   - Không phải so sánh kỳ → không gắn icon tăng / giảm (QT2.6).
   - `BoxplotChart` của ECharts đăng ký ngay trong `CapacityView.tsx` (`echarts.use`), **không** sửa `src/components/charts/EChartWrapper.tsx`.
4. **Kênh** — cột chồng kênh × tháng · bảng cơ cấu kênh · bảng kênh × tháng (Δ tháng cuối /ngày) · nguồn khách · Net thực thu theo kênh / phương thức.
5. **Thanh toán** — nhóm PTTT (bấm mở dòng gốc) · tỷ trọng tiền mặt theo CH (1 CH → theo tháng) + đường TB.

*(Đường lưới biểu đồ — cập nhật 28/11/2026: toàn bộ 4 biểu đồ của M3 gồm `% thời gian mở cửa vs % Net`, `Thời gian ngồi theo cửa hàng`, `Net theo kênh phục vụ × tháng`, và `Tỷ trọng tiền mặt theo cửa hàng` đều gắn đường lưới nét đứt chuẩn trên trục giá trị — `#E2DED5` nền sáng / `#2C2C36` nền tối — kèm trục cơ sở nét liền và vạch chia, đồng bộ với phong cách biểu đồ M0 Scorecard.)*

*(Đã bỏ khỏi giao diện theo yêu cầu 27–28/11/2026: thẻ **Đối soát với M1**, nút **Xuất CSV**, khối **Nguồn & định nghĩa**, tiêu đề **Phụ lục**, hai khung **Doanh thu theo tài khoản thu ngân** và **Nhãn Nguồn POS → kênh phục vụ**, cùng các dòng chú thích thừa ở Khung giờ / Nguồn khách / Net thực thu. Phép tính và đối soát với M1 vẫn giữ nguyên trong `m3Model.ts` và kiểm tự động bằng `scripts/test-m3.mjs`.)*

Mọi bảng: dòng TỔNG · Top N + "Khác" thay phân trang.
Định dạng số chuẩn VN (`fmt.ts`, `Intl.NumberFormat('vi-VN')`): một đơn vị mỗi cột — `Net (tr đ)`, `AOV (nghìn đ)`.
**In Báo Cáo**: A4 ngang, mỗi khối không bị cắt giữa trang, giữ màu nền heatmap khi in, dòng "Đang xem …" + số trang ở lề mỗi trang.

## 3. Nhật ký nguyên nhân các khoản lệch (bằng chứng từ dữ liệu)

| Mục brief | Hiện trạng cũ | Nguyên nhân tìm được | Xử lý |
|---|---|---|---|
| 1.1 Thời gian ngồi · Khu vực · Nhân viên không đổi theo lọc | 56,5′ / 105.626 HĐ; Inside·Mett 19.829 HĐ; Huỳnh Ngọc Tiên 8,63 tỷ | Ba khối đọc `02_snapshot.xlsx` (zone/staff/dwell) — bảng **luỹ kế toàn kỳ, tất cả 11 CH, gồm T11**, không có cột tháng | ETL mới xuất `m3_dwell/m3_zone/m3_staff` theo tháng × CH. Bộ B (T10): 59,2′ trên 9.937 HĐ; Inside·Mett 557,4 tr (A: 4.354 tr) |
| 1.2 PTTT cộng 95,4% | 12 dòng ≈ 45,96 tỷ, hở ≈ 2,2 tỷ / 2.229 HĐ | View cắt `.slice(0, 12)` trên **79 dòng PTTT gốc** nhưng % lại chia cho tổng tất cả dòng. 12 dòng đầu = 45.972.285.092 đ; 67 dòng bị cắt = 2.208.223.418 đ (trả kết hợp, công nợ từng người…). Không có HĐ thiếu PTTT (0 HĐ trống) | Gom 7 nhóm theo `$m3.pay_rules`, bấm mở dòng gốc. Σ = 48.179.853.310 đ = M1, Σ% = 100,0% |
| 1.3 Kênh lệch M1 1 HĐ | 97.980 vs 97.979 | **Không phải đếm 2 kênh** — mỗi HĐ đã thuộc 1 nhãn. HĐ **NTC0605 · NJFB The Crest · 18/05/2026 22:11–23:16 · 3 khách · 655.200 đ · TRANSFER · Cashier Bar** có trong bảng kê hoá đơn nhưng báo cáo doanh thu ngày (nguồn M1) ngày 18/05 chỉ ghi 7 HĐ / 12.239.254 đ (bảng kê: 8 HĐ / 12.894.454 đ) | Dòng "Đối soát nguồn" −655.200 đ / −1 HĐ trong mọi bảng; **báo nguồn POS kiểm** vì sao báo cáo ngày thiếu HĐ này |
| 2.1 BOOKING là kênh | BOOKING 7 HĐ trên trục kênh | BOOKING (T9–T11: 10 HĐ) đều có bàn (Lầu 1 · INSIDE), 2,9 khách/HĐ = khách đặt bàn ngồi tại quán | Kênh phục vụ **Tại chỗ**, nguồn khách **Booking** |
| 2.1 GRABFOOD / GRAB | GRABFOOD 260 HĐ AOV 1,03 tr; GRAB 99 HĐ | **GRAB** 99 HĐ: chỉ NCB·The Mett, 0 khách, bàn "Kênh GRAB (GF-…)", hoa hồng = 33,3% Net → giao hàng. **GRABFOOD**: NDC·39 NTMK 188 HĐ (khu OUTSIDE, bàn "GRABFOOD - OUTSIDE", 2 khách, AOV 951k, hoa hồng 0) + NJFB·The Crest 70 HĐ (khu Trệt, bàn "GRAB DEBIT - Trệt", 3 khách, AOV 1,88 tr, hoa hồng 0) → **Grab Dine Out ăn tại chỗ**; NCB·The Mett 44 HĐ (0–1 khách, hoa hồng 33,3%) → giao hàng; NTMK 2 HĐ khu TAKE AWAY, không hoa hồng → mang về | Luật `$m3.service_rules` (cùng luật delivery của `$partner.pos`: có hoa hồng hoặc 0 khách = giao hàng) |
| 2.1 RETAIL | — | 1 HĐ NCB·Gateway T5/2026, 58.000 đ, 0 khách, không bàn | Mang về |
| Khung giờ | HĐ 0h–5h nằm ở "Sáng" | `daypart_of` cũ coi 0–10h là Sáng → 9 HĐ mở sau nửa đêm bị xếp Sáng | Khung Khuya quấn qua nửa đêm (`$m3.daypart`) |

Số tham chiếu sau sửa (7 CH · T1–T10/2026): **Net M1 = 48.179.853.310 đ · TC 97.979 · Guest 191.865**.
Tại chỗ 89.813 HĐ / 45.084,9 tr (cũ 89.587 HĐ / 44.805,4 tr — nay gồm 7 HĐ Booking + 219 HĐ Grab Dine Out).
Mang về 7.909 HĐ · Giao hàng 138 HĐ · Corporate/Tiệc 120 HĐ.

## 4. Luật nghiệp vụ (đặt ở `data_contract.json → $m3`, không hardcode trong JS)

- **Kênh phục vụ** (mỗi HĐ đúng 1): Tại chỗ · Mang về · Giao hàng · Corporate/Tiệc (`service_rules`, xét từ trên xuống).
- **Nguồn khách** (nhãn phụ, không cộng tổng kênh): Walk-in · Booking · Grab Dine Out · GrabFood (giao hàng) · Voucher đối tác
  — lấy đúng `partner_of_bill` của M7/M9 nên Grab Dine Out ở M3 = M9.
- **Nhóm PTTT**: Chuyển khoản (TRANSFER, ATM) · Thẻ (VISA, MASTER, JCB, AMEX) · Tiền mặt · Ví/Nền tảng (GRAB DEBIT, HeoVang Scan)
  · Công nợ doanh nghiệp (CTY…/CÔNG TY…, chuẩn hoá BDS→BĐS, SON KIM→SƠN KIM, khoảng trắng) · Voucher/Trả trước (Cash Voucher, Đặt cọc)
  · **Trả kết hợp** (mọi PTTT có dấu phẩy — bảng kê không có số tiền từng phần nên không phân bổ được) · Chưa ghi nhận PTTT.
- **Phí** (`$m3.fees`, có `from` = ngày hiệu lực): chỉ Tiền mặt = 0. GrabFood, phí cà thẻ, phí ví = `null` → màn hình hiện `—`.
- **Khung giờ** (theo giờ vào): Sáng 06:00–10:59 (5 giờ) · Trưa 11:00–14:59 (4) · Chiều 15:00–17:59 (3) · Tối 18:00–21:59 (4)
  · Khuya 22:00–23:59 (2, + HĐ mở sau 0h). Ngày mở cửa chuẩn 18 giờ. Net/giờ = Net ÷ (số giờ × số ngày có dữ liệu).
- **Thời gian ngồi**: chỉ HĐ kênh Tại chỗ; giờ ra < giờ vào = qua nửa đêm; > 240′ loại và đếm riêng (T1–T10, 7 CH: 2.225 HĐ).
- **Net/bàn/ngày** = Net tại chỗ ÷ Σ(số bàn × số ngày có dữ liệu) theo CH × tháng. Số bàn = mã bàn có HĐ Tại chỗ trong tháng (bỏ bàn ảo mang về/Grab/Corporate).
- **Khách tiệc** = HĐ ≥ 10 khách (`$guest_segment` của M1). Dòng đối soát thuộc **Khách lẻ** (đúng định nghĩa M1: lẻ = daily − daily_party) → Lẻ + Tiệc = Tất cả.
- **Tài khoản thu ngân**: khoá = CH × tên POS. Gộp `Hung Ngo Thanh` → `Ngô Thanh Hùng` (Empress Tower: tên cũ T1→T4, tên mới T4→T11, giao nhau đúng T4 = đổi tên tài khoản; IFC tương tự).
  `Cashier 1` ở NCB·SKC và NJFB·The Crest giữ riêng. `Cashier - JFB SSV` (T3–T6) và `… - Trần Ngọc Trâm` (T6–T11) **chưa đủ căn cứ** — giữ riêng.

## 5. Cấp lọc tối đa từng module (rà theo dữ liệu + code ngày 27/11/2026)

Ghi ở `data_contract.json → $filter_level`.

| Module | Lọc cửa hàng tới cấp | Lọc kỳ | Căn cứ |
|---|---|---|---|
| M0 Scorecard | cửa hàng | tháng | store_month qua `inScope` |
| M1 Doanh thu & Tăng trưởng | cửa hàng | ngày | daily + store_month |
| M2 Menu & Biên lợi nhuận | cửa hàng | tháng | product_month (cogs_flags chỉ tới brand) |
| M3 Công suất & Kênh bán | cửa hàng | tháng | m3_* tháng × CH; ngày có dữ liệu từ daily |
| M4 Ngân sách Marketing | brand (Extra: toàn chuỗi) | quý | budget_brand/channel; budget_extra toàn chuỗi |
| M5 Digital Ads | brand | tháng | brand suy từ tên chiến dịch (6,9% chi tiêu chưa gán — chốt 10) |
| M6 Social Media | brand (fanpage) | tháng | social_month |
| M7 Promotion (7.1, 7.2) | brand (7.2: cửa hàng) | tháng (7.2: ngày · 7.1: kỳ chương trình) | promo_month · fact_promo_day |
| M8 CRM · Voucher (8.1 Zalo OA) | toàn chuỗi | tháng (8.1: ngày) | crm_month · oa_daily |
| M9 Partnership | brand | tháng | partner_fact (có cột store nhưng view lọc brand) |
| M10 Booking & Sự kiện | brand | tháng | booking (Outlet → brand) |
| M11 Đặt bàn | brand | tháng | reservation.json (đơn theo brand là ước tính) |
| III Insight & Cảnh báo | cửa hàng | tháng | theo module nguồn |

## 6. Sổ thiếu dữ liệu (đưa vào D1 — KHÔNG hiện trên M3)

| # | Thiếu | Ảnh hưởng | Ai cung cấp |
|---|---|---|---|
| 1 | **90 HĐ nghi gõ nhầm Số khách trên POS** (Net/khách < 30.000 đ) — nặng nhất: NDC·39 NTMK 10/11/2026 HĐ NMT23214 **773.912.630 khách** / 691.740 đ; NCB·Empress 29/09 NET12214 5.017 khách; NCB·Gateway 12/05 GW0037 1.111 khách; NCB·Mett 29/10 NTM65241 994 khách. Danh sách: `M3_nghiem_thu/L0_HD_nghi_sai_so_khach.csv` | **Guest/TA sai ở M0 · M1 · M3**: NDC·NTMK T11 Guest = 773.914.224 → TA = 1 đ; NCB·Empress T9 TA ≈ 80k thay vì ≈ 220k; HĐ bị xếp nhầm "khách tiệc" | Vận hành sửa Số khách trên iPOS rồi xuất lại bảng kê |
| 2 | HĐ NTC0605 (Crest 18/05) có trong bảng kê, không có trong báo cáo doanh thu ngày | Dòng đối soát −655.200 đ | Kế toán / iPOS kiểm báo cáo ngày |
| 3 | Sơ đồ bàn & số ghế chính thức (`dim_table`) | Net/bàn/ngày đang dùng số bàn đo từ POS; chưa có vòng quay bàn, doanh thu/ghế | Ops |
| 4 | Tỷ lệ phí: hoa hồng GrabFood theo hợp đồng, phí cà thẻ (MDR), phí ví | Net thực thu hiện `—` (POS ghi hoa hồng ≈ 33,3% trên HĐ giao hàng nhưng cần số hợp đồng) | Tài chính nhập vào `$m3.fees` |
| 5 | Số tiền từng phần của HĐ trả tách (1.541 HĐ · 1,50 tỷ T1–T10) | Không phân bổ được về từng PTTT → nhóm "Trả kết hợp" | iPOS: xuất báo cáo thanh toán chi tiết |
| 6 | Giờ công (`fact_cost`) | Chưa tính được năng suất / doanh thu theo giờ lao động | HR |
| 7 | Giờ mở cửa thực tế từng CH | % thời gian mở cửa dùng ngày chuẩn 06:00–24:00 | Ops |
| 8 | Xác nhận `Cashier - JFB SSV` và `… - Trần Ngọc Trâm` là một người hay không | Gộp tài khoản | Quản lý NJFB·SSV |
| 9 | DiningCity / Member CRM ở cấp hoá đơn | Nguồn khách chưa tách được (DiningCity nhập tay ở M9; Member thuộc M8) | Đối tác · CRM |

## 7. Nghiệm thu

`node scripts/test-m3.mjs --md docs/modules/M3_nghiem_thu/ket_qua_test_node.md` — 27/11/2026: **99 PASS · 0 FAIL** trên 6 bộ lọc A–F
(T1–T12, T14, T16, T17, T19–T21, T25). Kiểm trên localhost: T13 (quét DOM: không còn `\d+\.\d{1,2} tỷ|tr`, không còn số ≥ 10.000 thiếu phân cách) PASS ·
T15 PASS · T16 trên giao diện (gạt Khách tiệc ↔ Tất cả: phần trên khối Khung giờ giữ nguyên từng ký tự) PASS ·
T18 in PDF A4 ngang (A 13 trang · B 12 trang), không khối nào cắt, dòng "Đang xem" + số trang mỗi trang PASS.
Thanh lọc chung: T22 · T23 · T24 · T25 · T26 PASS trên giao diện; T27 PASS trong Node. Chi tiết: `M3_nghiem_thu/ket_qua_test_browser.md`.
**Tổng: 27/27 test PASS** (Node 100 lượt PASS · 0 FAIL trên 6 bộ lọc + 10 kiểm trên trình duyệt).

## 8. Thanh lọc chung toàn Hub (mục 0B — làm 27/11/2026, user duyệt sửa code hệ thống)

Ngoại lệ QT1.2 đã được user duyệt; làm theo kiểu tương thích ngược để các cổng không đổi hành vi:

- `src/context/FilterContext.tsx` — thêm `filters.stores` (mã dim_store) là nguồn duy nhất của `inScope()`;
  `filters.scope` / `filters.brand` vẫn còn, **suy ra** từ `stores` (cùng 1 brand → brand đó, ngoài 7 CH chính → 'all');
  `setScope` / `setBrand` cũ vẫn chạy (ghi vào `stores`). Thêm `setStores`, `setPeriod` (Từ > Đến tự đổi chỗ), `resetFilters`, `scopeText`,
  hàm `storeScopeLabel`. URL hash `#<màn>?st=…&from=…&to=…` (đọc khi mở trang / dán link, ghi bằng `replaceState`); link cũ `#m3` vẫn chạy.
  **Tự nâng cấp lọc**: màn có `$filter_level` = brand/chain thì `inScope` dùng phạm vi đã nâng (cả brand / toàn chuỗi) — tử số và mẫu số
  của màn luôn cùng phạm vi, đúng như dòng thông báo.
- `src/components/layout/FilterBar.tsx` — viết lại giao diện: cây Cửa hàng (checkbox, một phần, tìm nhanh, "Cửa hàng khác" mặc định tắt,
  bỏ hết → về Toàn chuỗi + nhắc) · ô Kỳ (2 cột, nút nhanh Tháng này/Tháng trước/Quý này/YTD/12 tháng, ⚠ tháng chưa đủ ngày, dòng "So với")
  · "Đang xem" + Đặt lại · dòng thông báo cấp lọc · bản in là dòng chữ. Props cũ giữ nguyên nên `App.tsx` không phải sửa.
- `scripts/build-data.mjs` — chép `$filter_level.modules` sang `data.json.filter_level`.
- `MenuView` · `InsightsView` · `RevenueView` — chỉ thêm `filters.stores` vào mảng deps của `useMemo` (trước đó nhớ đệm theo brand/scope,
  chọn 1 CH trong cùng brand sẽ không tính lại).

## 9. Biên & hướng tiếp

- Grab giao hàng chỉ 0,04% Net — dưới ngưỡng 1% nên chỉ báo cáo 3 dòng, không dựng slide riêng.
- Trưa + Tối = 63% Net trên 44% thời gian mở cửa; Sáng 19,3% Net / 27,8% thời gian; Khuya 0,5% Net (số cũ "11,8%" là do lỗi gán khung giờ).
- Boxplot (7 CH · T1–T10): Net/ngày trung vị 149,3 tr; Thứ 2 thấp nhất (127,5 tr), Thứ 6 cao nhất (162,2 tr); Thứ 5 – Thứ 6 dao động rộng nhất
  (P90 ≈ 242 tr). Thời gian ngồi: NCB·The Mett Q1 = 1′ / trung vị 10′, NCB·SKC Q1 = 2′ / trung vị 36′ → không dùng làm thời gian ngồi thật
  khi tính vòng quay bàn; NDC·Berkley · NJFB·SSV · NJFB·Crest · NDC·NTMK trung vị 69–79′.
- Thẻ 40,3% · Chuyển khoản 33,9% · Tiền mặt 15,2% Net (T1–T10, 7 CH); NCB·SKC cao nhất 20,8% tiền mặt.
