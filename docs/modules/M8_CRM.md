# M8 · CRM · VOUCHER

| | |
|---|---|
| **Câu hỏi** | Bán cho ai, họ có quay lại? |
| **`activeView`** | `m8` |
| **View** | `src/views/CRMView.tsx` |
| **ETL** | `build_hub.py` mục K *(nhận diện/quay lại)* + `build_mkt.py` §2 *(voucher)* · §4 *(member/KPI)* |
| **Giai đoạn** | P6 — ✅ xong |
| **Trạng thái** | ⚠️ **Chạy đủ, nhưng tỷ lệ nhận diện khách chỉ 8,6%** |

---

## 1. Chuỗi trace

```
S02 bill → clean_txt(Số điện thoại)  ← BẮT BUỘC: ô rỗng iPOS là ký tự vô hình ​
   → lọc SĐT ≥ 8 chữ số → identify[] (bills · id_bills · rate)
   → đếm số bill/SĐT     → repeat[] · repeat_stat
S11 voucher → khử trùng theo Mã khuyến mãi → voucher_prog · voucher_month · voucher_stat
   → join "Mã giao dịch" ↔ bill_index.pkl → voucher_join (chốt QA #11)
S13 member · S14 KPI CRM → member_month · member_stat · crm_target
   → CRMView
```

## 2. Màn hình hiển thị gì

| Khối | Nội dung | Khoá |
|---|---|---|
| Thẻ KPI | Tỷ Lệ Nhận Diện · Khách Nhận Diện Được · Tỷ Lệ Quay Lại · Khách Đi Nhiều Nhất · Đo bằng nhận diện | `identify · repeat_stat` |
| **Tỷ lệ nhận diện khách theo tháng** | | `identify` |
| **Phân bố tần suất khách ghé thăm** | 1 lần · 2–3 · 4–9 · 10+ | `repeat` |
| **Độ khớp voucher ↔ hoá đơn POS** | | `voucher_join` |

> Zalo OA đã tách khỏi M8 sang [`M8.1 · Zalo OA Performance`](M8_1_Zalo_OA.md).

**Tăng/giảm so tháng trước** *(chuẩn hoá 02/10/2026 theo `AGENTS.md` QT2)*: thẻ Khách đăng ký mới · Lượt chi tiêu · Doanh thu ·
AOV thành viên · Tổng khách luỹ kế và cột “DT vs Tx” của bảng cửa hàng vẽ bằng `DeltaText` — icon + xanh khi tăng, icon + đỏ khi giảm,
nhãn `vs T8/26`. Đã sửa lỗi thẻ Tổng khách luôn ghép dấu `+` kể cả khi số khách giảm.

## 3. ⛔ Điểm nghẽn lớn nhất — nhận diện khách 8,6%

**Chỉ ~8,6% hoá đơn có số điện thoại.** Trong nhóm nhận diện được thì tỷ lệ quay lại rất tốt
(46% quay lại từ 2 lần trở lên, cá biệt có khách 25 lượt/tháng), **nhưng mẫu quá nhỏ để kết luận**.

> **Nâng tỷ lệ nhận diện lên 30–40% là một dự án riêng, và là điều kiện tiên quyết
> để module CRM có ý nghĩa.**

Đây cũng là lý do hệ thống **cấm dùng ROAS** — không đủ dữ liệu quy doanh thu về quảng cáo.

⚠️ **Bẫy đã chặn:** iPOS xuất ô rỗng thành ký tự vô hình `​`. Nếu không có `clean_txt()`,
`notna()` sẽ báo nhầm và **tỷ lệ nhận diện hiện 100% thay vì 8,6%**. Đừng gỡ hàm này.

## 3b. CRM iPOS theo tháng (thêm 02/10/2026)

> **Soát 16/11/2026 — T11/2026 tới 15/11:** chưa có `CRM khách hàng T11.2026.xlsx` nên khối CRM iPOS vẫn dừng ở T10
> (chọn kỳ T11 thì thẻ hiện số T10, so `vs T9/26`). Phần lấy từ POS đã có T11: nhận diện khách **16,7%** (894 / 5.341 HĐ có SĐT).
> → **Đã nạp đủ tháng 01/12/2026** — xem §8d.

Khối đầu màn M8 (`src/views/crm/CRMCustomerSection.tsx`) đọc `crm_*` trong `data_mkt.json`, dựng bởi
`tools/crm_reader.py` (phần `crm` của `tools/build_month.py`):

| Nguồn L0 | File | Cho tháng |
|---|---|---|
| `S27_crm_customer` · `04_CRM/06_CRM_Khach_Hang` | `CRM khách hàng T9.2026.xlsx` (4 sheet iPOS) | từ T9/2026 — **thả mỗi tháng một file** |
| `S28_crm_history` · `04_CRM/07_CRM_Lich_Su` | `CRM_Dashboard_T1-T8.2026.xlsx` | T1–T8 (lượt chi tiêu, voucher T6–T8, ảnh chụp T7–T8) |
| `S30_crm_variance` · `04_CRM/08_Bien_Dong_KH` | `Biến động khách hàng T8.2026.xlsx` | bù cơ cấu lần đầu/2/≥3 + theo cửa hàng + lên hạng cho tháng chưa có file CRM T* (T8 chỉ tới 30/08) |
| `S29_member_revenue` · `04_CRM/05_Doanh_Thu_Thanh_Vien` | `revenue-report_thanh vien T*.csv` | T1–T8 theo cửa hàng |

Bảng: `crm_month` (tháng) · `crm_store` (tháng × cửa hàng) · `crm_snapshot` (ảnh chụp luỹ kế) ·
`crm_dist` (giới tính/kênh/chi tiêu/tuổi) · `crm_rank` (lên hạng, giao dịch theo hạng). Hợp đồng: `data_contract.json`.

**Luật đọc số**
- Ô nguồn không có = `null`, hiện "—", không vẽ 0 (T8 thiếu cơ cấu lần đầu/2/≥3).
- File iPOS lưu `1.517` thành số thực 1,517 → `cnt()` đưa về số nguyên 1517 và đối chiếu bằng tổng cửa hàng.
- **Sheet "Báo cáo voucher" trùng hệt tháng trước bị loại** + cảnh báo (T9: trùng T8 7.780 phát / 2.551 dùng).
- Ảnh chụp luỹ kế khác grain với số trong tháng — không cộng, không so trực tiếp.
- Đăng ký member: số theo NGÀY (member_actual) ưu tiên → tổng tháng file CRM (S27) → CRM_Dashboard (S28).
  T7: ngày = 116, dashboard cũ = 124 (nhập từ ảnh).

---

## 4. Ngược lại — voucher là kênh đo được gần như hoàn hảo

Trước đây ghi nhận liên kết voucher ↔ hoá đơn “gần như chết (2/95)”.
Kiểm tra lại trên toàn bộ 19 file log với đúng khoá join (`Mã giao dịch` ↔ `Mã hoá đơn`):
**tỷ lệ khớp 99,0%** trong phạm vi có dữ liệu hoá đơn.
873 lượt không khớp đều là voucher dùng **năm 2025**, trước khi bảng kê bắt đầu —
**giới hạn phạm vi, không phải lỗi chất lượng**.

> Điều này thay đổi hẳn câu chuyện đo lường: **attribution quảng cáo bị chặn ở 8,6% nhận diện,
> nhưng attribution qua voucher gần như hoàn hảo.**
> **Cơ chế có phát mã nên được ưu tiên hơn giảm giá trực tiếp tại quầy** —
> không chỉ vì kiểm soát chi phí, mà vì **đo được**.

Đây là kết luận có tác động trực tiếp tới thiết kế chương trình khuyến mãi (M7.1) và pre-analytics (M6).

## 5. Cầu nối CRM → doanh thu

`Phiếu GG` và `Thuế` **không** bị trừ khỏi Net. Nghĩa là giá trị voucher đã dùng
vẫn nằm nguyên trong doanh thu — **đây chính là cầu nối để đo đóng góp thật của CRM
sang doanh thu mà không lo double-count**.

## 6. Bộ lọc — nguyên tắc trung thực

Brand · Từ · Đến. Thanh lọc ghi rõ tỷ lệ nhận diện là số toàn chuỗi.

| Lọc brand áp cho | Không tách được |
|---|---|
| voucher *(brand suy từ cột `Nhà hàng sử dụng`)* | tỷ lệ nhận diện |

## 7. Checklist nâng cấp

- [ ] **Dự án nâng tỷ lệ nhận diện lên 30–40%** — điều kiện tiên quyết, nằm ngoài phạm vi code
- [x] ~~Dùng `voucher_month` · `voucher_stat`~~ ✅ phễu 6.264 phát · 2.129 dùng · **4.135 nằm im**
- [x] ~~Dùng `member_month` · `member_stat`~~ ✅ phơi bày bảng tay **mới điền 1/6 tháng**
- [x] ~~Dùng `crm_target`~~ ✅ cột % đạt KPI tô theo 3 ngưỡng
- [ ] **Phễu CRM đầy đủ**: phát → dùng → doanh thu *(hiện chỉ có tỷ lệ khớp)*
- [ ] **Redeem % theo campaign và theo cửa hàng**
- [ ] **So sánh chi tiêu member vs khách vãng lai** — dữ liệu đã đủ trong `fact_bill`
- [ ] **Đóng góp doanh thu từ member** = `Net từ hoá đơn có member ÷ tổng Net`
- [x] Tách Zalo OA sang M8.1 và thay export tay bằng OpenAPI + Webhook

## 8. File `CRM khách hàng T10.2026.xlsx` — bố cục mới (19/10/2026)

Bản xuất T10 (kỳ 01–18/10) khác T9: **mỗi dòng là một chuỗi `Nhãn,Giá trị,Đơn vị` nằm trong ô A**, sheet 3 voucher
chỉ có tổng quan + chi tiết **theo chương trình** (không còn bảng theo cửa hàng), sheet 4 không còn.
`tools/crm_reader.py` được **THÊM** nhánh đọc bản này (nhận biết bằng dòng `Chỉ số,Giá trị`); bản T9 đọc y như cũ (đã đối chiếu: số T9 không đổi).

| Khối | Cách đọc bản T10 |
|---|---|
| Lượt chi tiêu · khách đăng ký | nhãn `Khách đăng ký` · `Lượt chi tiêu` (T9 ghi `Khách hàng đăng ký mới` · `Tổng lượt chi tiêu`) |
| Doanh thu thành viên theo cửa hàng | đã nằm trong sheet 2 (header `Số lượng hóa đơn`) |
| Voucher | `Đã phát hành` · `Đã dùng` · `Tổng doanh thu` (= trước giảm) · `Tổng giảm giá`; **không có voucher theo cửa hàng** nên cột voucher của bảng cửa hàng để trống |
| Ảnh chụp khách | quy về bố cục T9 rồi dùng chung `parse_snapshot_sheet`; nhóm tuổi T10 chỉ có `18-24` · `Không xác định` · `Khác` |
| Tháng chưa trọn | `crm_month.note` = `tháng chưa trọn — số tới 18/10/2026` |

Hạng thành viên: T10 chỉ có bảng *lên hạng*, không có *số giao dịch theo hạng*.

### 8b. Voucher theo chi nhánh T10 (20/10/2026)

File T10 xuất lại có thêm bảng `STT,Chi nhánh,Voucher sử dụng,Tỷ trọng volume (%),Doanh thu trước giảm giá,…`
(10 chi nhánh, dòng `TỔNG CỘNG` = 1.567 dùng · 1,05 tỷ trước giảm · 202,7 tr chi phí giảm).
`tools/crm_reader.py` **THÊM** `_voucher_branch_table()` gọi trong nhánh bản T10 (bản T9 không đổi — đã đối chiếu).

- **Phạm vi khác nhau trong cùng sheet:** tổng quan (`Đã phát hành 1.054 · Đã dùng 269`) chỉ cộng 5 chương trình liệt kê;
  bảng chi nhánh đếm **mọi voucher**. T6–T9 tổng tháng = Σ chi nhánh, nên khi có bảng chi nhánh thì
  `crm_month.v_used / v_rev_* / v_disc` lấy dòng TỔNG CỘNG, còn `v_issued` để **trống** (không ghép phát hành 5 chương trình
  với số dùng mọi voucher). `crm_month.note` ghi rõ.
- **Lệch trong file nguồn** (báo nguồn, không vá): Σ giảm giá 5 chương trình = 21.711.713đ ≠ `Tổng giảm giá` 32.551.400đ.
- View: khối "Báo cáo voucher của CRM iPOS" thêm **bảng Voucher theo chi nhánh** của tháng đang xem
  (Đã dùng · Tỷ trọng · DT trước/sau giảm · Chi phí giảm · % giảm · Giảm TB/voucher + dòng tổng). Không có cột so tháng trước
  vì T10 chưa trọn tháng; tỷ trọng / % giảm là tỷ lệ, không gắn icon (QT2.6). Cột "Dùng ÷ phát" không gắn ⚠ khi thiếu phát hành.
- Bản xuất Excel theo tháng: `bao_cao/M8/M8_Voucher_theo_chi_nhanh_T6-T10.2026.xlsx`.

### 8c. File T10 đủ tháng — bố cục 5 sheet (02/11/2026)

Bản đủ tháng `CRM khách hàng T10.2026.xlsx` (01–31/10) đổi bố cục lần nữa: 5 sheet tên mới (`Tổng Quan & Phân Khúc` ·
`Biểu Đồ & Nhân Khẩu Học` · `Doanh thu thành viên` · `Biến động khách hàng` · `Báo cáo voucher`), hai sheet cuối là chuỗi `a,b,c`
không dấu. `crm_reader.py` cần sheet `2. Biến động khách hàng` nên trả rỗng → **chạy trước** `python tools/crm_normalize.py <tháng>`:
dựng lại file theo bố cục T9, dừng nếu các tổng trong file không khớp, bản gốc dời sang `L0_input/_GOC_iPOS/`. Không sửa `crm_reader.py`.

| Khối | Bản T10 đủ tháng |
|---|---|
| Chỉ số tháng | 880 đăng ký · 1.843 lượt chi tiêu (831 lần đầu · 93 lần 2 · 919 từ 3 lần) · DT thành viên 1,71 tỷ · giảm 177,6 tr |
| Ảnh chụp luỹ kế | 3.812 khách · 7,56 tỷ · 14.144 HĐ · 3 phân khúc |
| Lên hạng | 579 khách (không có *giao dịch theo hạng*) |
| Nhân khẩu học · kênh · mức chi tiêu | **không nạp** — bản gốc chỉ có tỷ lệ *ước tính từ biểu đồ*, không có số khách |
| Voucher | **không nạp** — bản gốc chỉ có e-voucher theo chương trình (1.018 phát · 188 dùng · giá trị 92,4 tr / 14,5 tr), khác phạm vi số voucher T6–T9; số voucher theo chi nhánh của bản tới 18/10 (§8b) bị thay |

`update.py` đổi file `S27` chỉ dựng phần `crm`, bỏ phần `member` (cùng lỗi `_part_map` ghi ở M8.1) → dựng tay:
`python tools/build_month.py <tháng> --parts=member,crm` rồi `node scripts/build-data.mjs`.
Nguồn cần sửa: dòng `IFC Signature by Noire` ở sheet Doanh thu thành viên có Giảm giá 292.500 nhưng trống Doanh thu.

### 8d. T11/2026 đủ tháng — export thẳng từ crm.ipos.vn (01/12/2026)

Kỳ **01/11 – 30/11/2026**, lấy 6 báo cáo trong mục *Báo cáo* của crm.ipos.vn (Doanh thu thành viên · Biến động khách hàng ·
Phản hồi khách hàng · Voucher · Bức tranh khách hàng · So sánh nhóm khách) bằng đúng số trang trả về — **không ước tính từ biểu đồ**.
Dựng thành `CRM khách hàng T11.2026.xlsx` theo **bố cục T9** (4 sheet `1.`–`4.` + phụ lục) nên **không cần `crm_normalize.py`**,
`crm_reader.py` đọc không cảnh báo. Không sửa code.

| Khối | T11/2026 | so T10 |
|---|---|---|
| Đăng ký mới | 749 *(Σ 30 ngày khớp)* | 880 |
| Lượt chi tiêu | 1.708 = 708 lần đầu · 94 lần 2 · 906 từ 3 lần *(Σ 8 cửa hàng khớp)* | 1.843 |
| DT thành viên | 1,518 tỷ · giảm 118,4 tr · 1.708 HĐ *(= lượt chi tiêu)* | 1,714 tỷ |
| Lên hạng | 472 khách *(Bronze→Silver 434)* + giao dịch theo hạng 6 nhóm | 579 |
| Voucher | **6.917 phát · 3.122 dùng** · DT trước giảm 1,975 tỷ · chi phí giảm 347,3 tr · 10 chi nhánh *(Σ chi nhánh = Σ 72 chương trình)* | T10 không nạp |
| Ảnh chụp luỹ kế | 4.541 khách · 9,02 tỷ · 15.822 HĐ · 3 phân khúc | 3.812 |
| Nhân khẩu học · kênh · mức chi tiêu | **số khách thật** (17 dòng `crm_dist`) | T10 không nạp |

- **Voucher cùng phạm vi T6–T9** (mọi voucher dùng tại quầy, có DT trước/sau giảm) → `crm_month.v_*` có lại số, `v_issued` = 6.917.
  Phát hành gồm cả chương trình không gắn cửa hàng (3 chương trình *btaskee Reward* 3.300 mã) nên Σ phát hành theo chi nhánh (2.709) < tổng.
- **Ảnh chụp luỹ kế chụp lúc 01/12/2026** (trang iPOS không có bộ lọc ngày) — lẫn khách phát sinh sáng 01/12. Nhóm tuổi `35-44` iPOS trả rỗng → không ghi.
- Phụ lục trong file (bộ đọc bỏ qua): voucher theo 72 chương trình · So sánh nhóm khách (không quay lại 7/14/30/90/180 ngày, giới tính/tuổi/chi tiêu theo nhóm) · Phản hồi (1 đánh giá 5★ SKC).
- Giao dịch theo hạng (Σ 3.811) **khác** lượt chi tiêu (1.708) — số iPOS trả như vậy, giữ nguyên, không so trực tiếp.
- Dựng: `python tools/build_month.py 2026-11 --parts=member,crm` rồi `node scripts/build-data.mjs` (chốt QA giữ 16/18 — #8, #10 đỏ từ trước).

### 8e. Hai khung dưới — vì sao không thấy T10/T11 (01/12/2026)

- **Member đăng ký mới so với KPI** (`member_month` · `crm_target`): số T10 = 880 / KPI 1.800 và T11 = 749 / KPI 2.000 đã có,
  nhưng bảng xếp tháng cũ → mới, 7 dòng/trang nên T10–T11 nằm ở trang 2. **Sửa:** `CRMView.tsx` xếp tháng **mới nhất lên đầu**.
- **Phễu voucher — phát ra so với dùng thật** (`voucher_month` · `voucher_stat`): nguồn là **nhật ký voucher S11**
  (`04_CRM/01_Voucher_iPOS/exportVoucherLogOfCampaign_*`), lần xuất cuối **tới 10/09/2026** → dữ liệu dừng ở T9 (T9 chỉ 10 ngày).
  Không phải lỗi code. Số voucher theo tháng của báo cáo CRM iPOS (khối trên, §8d) **khác phạm vi** — không ghép vào phễu.
  → **Đã nạp lại tới 30/11/2026** — xem §8f.

### 8f. Nạp lại nhật ký voucher S11 tới 30/11/2026 (01/12/2026)

**Cách lấy:** nút *Xuất file* ở crm.ipos.vn › Quản lý e-voucher › *Xem danh sách mã* chỉ **gửi file qua email**. Vì vậy lần này
lấy thẳng API của chính trang đó (`/marketing/get-voucher-of-campaign`, ngày tạo 01/01/2025 → 01/12/2026, đủ mọi trang) cho
**đúng 11 chiến dịch cũ**. Từ đó dựng lại 11 file `exportVoucherLogOfCampaign_<id>_ từ … đến 01-12-2026-<tên>.xlsx`, cùng sheet
`VOUCHER_OF_CAMPAIGN` và cùng cột với bản email. **Bỏ trống** `Người nhận` · `Người sử dụng` · `Nội dung tin nhắn`
(số điện thoại; phễu không dùng). Bản cũ (tới 10/09 và 07/08) dời sang `L0_input/_GOC_iPOS/04_CRM/01_Voucher_iPOS/xuat_truoc_2026-12-01/`.

**Chữ `Trạng thái`** (trang web tự tính, API chỉ trả mã số) — luật đối chiếu khớp **3.951/3.951** mã của bản cũ:

| API | Trạng thái |
|---|---|
| `status 2` + `has_sale_manager 1` | Đã sử dụng *(phễu chỉ đếm dòng này)* |
| `status 2` + `has_sale_manager 0` | Tạm khóa |
| `status 3` / `4` | Hết hạn nếu `date_end` < lúc lấy, ngược lại Chưa sử dụng |

**Kết quả:** 6.185 mã (cũ 3.951) · **3.167 đã dùng** (cũ 2.521) · redeem 51,2%. Lượt dùng theo tháng: T8 317 · T9 292 · **T10 238 · T11 195**.
Đối chiếu: T11 = 195 **trùng khớp** tổng 11 chiến dịch này trong báo cáo Voucher CRM iPOS T11 (§8d). Chốt QA #11 voucher ↔ hoá đơn
**2.272/2.293 = 99,1%** (phạm vi T1–T11/2026).

- `export_derived.py` sinh thêm `monthly/2026-12.xlsx` chỉ chứa 1 lượt voucher ngày 01/12 → **bỏ**, vì T12 chưa có POS (để lại sẽ thành một tháng chỉ có voucher).
  Lần chạy `CAP_NHAT.bat` sau sẽ sinh lại file này — bình thường khi đã có POS T12.
- Bản commit chỉ thay `voucher_month` · `voucher_join` (monthly T8–T11) và `voucher_prog` + các dòng `voucher_stat` / `voucher_join` của `_stats`
  (`02_snapshot.xlsx`). Không kèm `gads_kw_stat` và các sheet ads của M5 đang làm dở.
- Mô tả khung phễu trong `CRMView.tsx` đổi “→ 10/09/2026” thành “→ 30/11/2026”.
- Các chương trình mới ngoài 11 chiến dịch (72 chương trình trong báo cáo T11) **chưa** đưa vào phễu — muốn thêm thì lấy log thêm chiến dịch.
