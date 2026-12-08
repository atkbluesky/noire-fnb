# M6 · SOCIAL MEDIA (FANPAGE + TIKTOK)

| | |
|---|---|
| **Câu hỏi** | Kênh sở hữu có đang lớn lên không, và nội dung nào đáng nhân bản? |
| **`activeView`** | `m6` |
| **View** | `src/views/SocialView.tsx` |
| **Loader** | `scripts/build-data.mjs` §5b `buildSocial()` |
| **Nguồn** | `monthly/YYYY-MM.xlsx` — `social_month` *(bắt buộc)* · `social_post` · `social_target`<br>`02_snapshot.xlsx` — `social_format` |
| **ETL** | `tools/build_month.py` — `read_facebook_pages()` |
| **Giai đoạn** | P7.5 |
| **Trạng thái** | ✅ **4 kênh Fanpage + TikTok · T7 → T11/2026** (TikTok T11 nạp 02/12/2026) |

> **TikTok T11/2026 (02/12/2026): đã nạp — đủ 5 kênh T11.**
> - Nguồn: `Phan_tich_TikTok Thang11.2026.xlsx` (sheet `Tong_quan_So_lieu`, ảnh TikTok Studio). File này **không khớp mẫu `TikTok*.xlsx`
>   và không có sheet `Tong_hop_thang`** nên hệ thống bỏ qua; đã tạo file luỹ kế `TikTok_Tong_hop_T11.2026.xlsx` (chép T7–T10 từ file T10
>   + dòng T11, kèm sheet `Ghi_chu_T11` và 2 sheet số gốc T11). File gốc giữ nguyên.
> - Số T11: lượt xem 33,7K · hồ sơ 1,8K · thích 410 · bình luận 5 · chia sẻ 252 · follower ròng +2 · **tổng follower 611** · ER 2,0%.
>   So T10 (50,3K): lượt xem −33%.
> - **Kỳ TikTok T11 là 3/11–30/11 = 28 ngày** (thiếu 1–2/11), còn T10 là 30/9–30/10 = 31 ngày → so T11 vs T10 nghiêng về giảm.
>   Theo chính TikTok (so 28 ngày liền trước): lượt xem −30,3% · hồ sơ −20,8% · thích −40,6% · chia sẻ −33,3%.
> - Tổng follower 611 ("từ trước tới nay", chụp cuối kỳ) dùng làm tồn cuối T11 → thẻ "Tổng follower tích luỹ" lấy 611 thay cho 593 (T9).
>   Ảnh T10 chụp ~3/11 cũng ghi 611, ròng 3/11–30/11 = +2 → khớp trong sai số làm tròn. Chốt QA #13 xanh (611 − 593 = 18, dưới ngưỡng 20).
> - `Số bài đăng` T11 để trống (ảnh không có). Người xem 15,2K · mới 9,7K chỉ ghi chú, không nạp.
> - Dựng lại: `python tools/build_month.py 2026-11 --parts=social` → `monthly/2026-11.xlsx` social_month 5 dòng (4 fanpage giữ nguyên số).
> - **Tháng sau:** thêm dòng vào sheet `Tong_hop_thang` của file luỹ kế mới nhất, hoặc đặt tên file bắt đầu bằng `TikTok` và có sheet đó.

> **T11/2026 (01/12/2026): đủ 4 fanpage NCB · NDC · NJFB · NEC — TikTok T11 nạp sau (xem trên).**
> - File: `Facebook_Tong_hop_11_2026.xlsx` (sheet `Tong_hop_thang` 4 dòng NCB · NDC · NJFB · NEC + sheet `Ghi_chu`) và thư mục
>   `Tháng 11.2026/<BRAND>-T11/` (6 CSV theo ngày, cùng định dạng UTF-16 `sep=,` + file "Hiệu quả nhắn tin").
> - Số NDC T11: lượt xem 493.667 · **người xem cả tháng 242.897** (cộng ngày 365.565) · tương tác với nội dung 5.324 · click 2.537 ·
>   truy cập 13.968 · theo dõi 167 · bỏ theo dõi 15 (ròng +152) · liên hệ 601 · bắt đầu trò chuyện 589. ER 2,2%. Follower tồn 01/12/2026 = 4.325 (view vẫn hằng số 4.044).
> - **Cờ NDC:** Bảng điều khiển chuyên nghiệp hiện cảnh báo "Meta hạn chế Trang" (thấy 01/12/2026). NDC cũng sụt 20–22/11 (1.946 · 828 · 5.094 lượt xem) — trùng ngày với NCB.
> - Số NJFB T11: lượt xem 210.908 · **người xem cả tháng 75.551** (cộng ngày 127.896) · tương tác với nội dung 2.110 · click 1.232 ·
>   truy cập 7.413 · theo dõi 121 · bỏ theo dõi 20 (ròng +101) · liên hệ 456 · bắt đầu trò chuyện 458. ER 2,8%. Follower tồn 01/12/2026 = 2.666 (view vẫn hằng số 2.428).
> - **Cờ NJFB:** cũng có cảnh báo "Meta hạn chế Trang"; sụt 20–22/11 (903 · 648 · 3.158 lượt xem). Cả 3 page sụt cùng 3 ngày → nghi phía Meta / tài khoản quản trị.
> - Số NEC T11 (`brand = OTHER`): lượt xem 139.351 · **người xem cả tháng 58.251** (cộng ngày 97.309) · tương tác với nội dung 313 · click 1.455 ·
>   truy cập 4.467 · theo dõi 683 (số cả kỳ; chuỗi ngày cộng ra 700) · bỏ theo dõi 39 (ròng +644) · liên hệ 225 · bắt đầu trò chuyện 224. ER 0,5%. Follower tồn 01/12/2026 = 2.367 (view vẫn hằng số 862).
> - **Cờ NEC:** lượt theo dõi mới gần như dừng từ 18/11 (0–2/ngày, trước đó 22–74/ngày) — nghi chiến dịch `NEC | LikePage` ngừng hoặc do page bị hạn chế. Cũng có cảnh báo "Meta hạn chế Trang" và sụt 20–22/11 (324 · 62 · 1.308 lượt xem).
> - **Cả 4 page** đều hiện cảnh báo "Meta hạn chế Trang" ngày 01/12/2026 (NCB chưa kiểm lại trên trang chủ) và đều sụt 20–22/11.
> - Nguồn: Meta Business Suite › Thông tin chi tiết › Kết quả, kỳ "Tháng trước" = 01–30/11/2026; theo dõi / bỏ theo dõi và tin nhắn lấy ở
>   Bảng điều khiển chuyên nghiệp (Đối tượng · Nhắn tin) cùng kỳ. CSV được dựng lại từ số liệu biểu đồ trên trang, không phải file "Xuất".
> - Số NCB T11: lượt xem 362.210 · **người xem cả tháng 176.496** · tương tác với nội dung 5.669 · click liên kết 1.850 · truy cập 10.993 ·
>   theo dõi 165 · bỏ theo dõi 29 (ròng +136) · liên hệ 192 · bắt đầu trò chuyện 189.
> - **Reach T11 là số CẢ THÁNG của Meta** (cộng 30 ngày ra 290.408) → so được với T7–T9, **không so trực tiếp với T10** (T10 là số cộng ngày, thổi phồng).
>   Hệ quả: ER NCB T11 3,2% so với 1,7% T10 phần lớn do đổi mẫu số, không phải tương tác tăng gấp đôi.
> - Lượt tương tác dùng định nghĩa "Lượt tương tác với nội dung" của Business Suite (5.669 = tổng ngày). Bảng điều khiển chuyên nghiệp ghi 9.514 — định nghĩa rộng hơn, không dùng.
> - **Cờ nguồn:** 20–22/11 lượt xem gần như mất (874 · 713 · 2.375/ngày) và click liên kết rơi về 0–8/ngày từ 18/11 — cần kiểm tra page / quảng cáo.
> - Follower tồn 4 page tại 01/12/2026: NCB 8.210 · NDC 4.325 · NJFB 2.666 · NEC 2.367 — hằng số `fbFollowers` trong `SocialView.tsx` (7.946 · 4.044 · 2.428 · 862) đã cũ; loader chưa đọc cột tồn nên chưa thay.

> **T10/2026 (05/11/2026): đủ 4 fanpage + TikTok.**
> - **Fanpage** — `Facebook_Tong_hop_10_2026.xlsx`: NCB · NDC · NEC · NJFB, lượt xem / tương tác / click / truy cập / theo dõi là tổng 31 ngày CSV Meta Business Suite
>   (`Tháng 10.2026/<BRAND>-T10`); `Tổng số người liên hệ` + `Lượt bắt đầu trò chuyện` lấy từ file "Hiệu quả nhắn tin" của từng page
>   (NCB 284/292 · NDC 639/627 · NEC 152/149 · NJFB 559/572).
> - **`Người xem trong kỳ` (reach) T10 = số CỘNG 31 ngày** từ `<BRAND>-T10/Người xem.csv` (điền 05/11/2026 theo yêu cầu): NCB 279.034 · NDC 253.148 · NEC 114.608 · NJFB 142.259. **Có đếm trùng** người xem nhiều ngày (cao hơn reach cả tháng của Meta ~35%) — không so trực tiếp với T7–T9 lấy số cả kỳ. Có số cả tháng từ Meta Business Suite thì thay vào cột `Người xem trong kỳ`.
>   Cần số reach cả tháng 10 từ Meta Business Suite (chọn 01–31/10) để điền vào cột `Người xem trong kỳ`.
> - **TikTok** — `TikTok_Tong_hop_T10.2026.xlsx` được thêm sheet `Tong_hop_thang` (T7–T10, luỹ kế) từ sheet "Tổng quan & Chỉ số" của chính file:
>   lượt xem 50,3K · hồ sơ 2,5K · thích 709 · bình luận 5 · chia sẻ 414 · follower ròng +23. Kỳ TikTok là **30/9–30/10** (lệch 1 ngày với tháng lịch),
>   số làm tròn theo TikTok hiển thị. `Số bài đăng` và `Tổng follower` T10 **để trống**: ảnh ghi tổng 611 nhưng chụp ~3/11 và 611 − 593 (T9) = 18 ≠ +23 → chốt QA #13 đỏ,
>   nên chưa dùng làm tồn cuối T10.
> - **Hệ thống chọn file TikTok mới nhất theo giờ sửa** (`l0_latest`): file nào mới sửa sau cùng phải có sheet `Tong_hop_thang`, nếu không mất cả chuỗi T7–T9.
> - Thẻ "Tiếp cận Facebook (4 page)": khi tháng nào chưa có `Người xem trong kỳ` thì thẻ **không cộng tháng đó** và ghi rõ "chưa gồm T10/26"; chọn riêng T10 thì hiện `—` thay vì `0`.
> - Tiêu đề màn hình chỉ còn `M6 · Social Media (…)` — đã bỏ dòng kicker phía trên và đoạn mô tả phía dưới (áp dụng chung M0–M11, 05/11/2026).
> - NEC: "+838 follower ròng" thật ra là lượt theo dõi MỚI — export không có bỏ theo dõi; tăng mạnh từ 14/10 trùng chiến dịch `NEC | LikePage | 2026`.
> - View: thẻ "Tổng follower tích luỹ" lấy follower TikTok từ dòng **mới nhất có khai** (trước đây rơi về hằng số 574 khi tháng cuối trống). Follower Facebook (7946 + 4044 + 862 + 2428)
>   vẫn là hằng số trong `SocialView.tsx` vì export Meta không có số tồn — cần nguồn thật.

---

## 1. Chuỗi trace

```
Meta Business Suite  →  export Page Insights   ┐
TikTok Analytics     →  export tổng quan kênh  ┘
        │
        ├─ tools/build_month.py → data_input/monthly/YYYY-MM.xlsx
        │                    sheet social_month  (BẮT BUỘC)
        │                    sheet social_post · social_format · social_target (tuỳ chọn)
        │
        └─ scripts/build-data.mjs §5b buildSocial()
                 → MKT_DATA.social.month           một dòng / tháng × nền tảng × brand × kênh
                 → MKT_DATA.social.platform_month  mức gộp DUY NHẤT được phép
                 → MKT_DATA.social.page            danh mục kênh
                 → MKT_DATA.social.post · .format · .target · .stat
                 → chốt QA #12 · #13
                        → SocialView
```

Khối này **không đi qua lane thô Python**. Dữ liệu Meta/TikTok đã được làm sạch tay
nên vào thẳng lane đã xử lý — xem [`../15_PROCESSED_INPUT_CONTRACT.md`](../15_PROCESSED_INPUT_CONTRACT.md).

---

## 2. ❗ CẤM cộng reach của Facebook với views của TikTok

Đây là cái bẫy gốc của cả module, và nó **không phải sai số — nó là sai bản chất**.

| | Facebook đếm | TikTok đếm |
|---|---|---|
| Tên gọi | *reach* — người tiếp cận | *views* — lượt xem video |
| Đơn vị | **tài khoản duy nhất** | **lượt** |
| Một người xem 5 lần | vẫn là **1** | thành **5** |

Cộng hai cột này ra một KPI “tổng tiếp cận” sẽ tạo ra một con số không tương ứng
với bất kỳ thực thể nào ngoài đời. Nó cũng luôn nghiêng về TikTok, nên mọi so sánh
ngân sách dựa trên nó đều lệch.

**Hệ thống chặn sẵn ở ba tầng:**

1. **Loader** — `audienceOf()` chọn đúng mẫu số cho từng nền tảng và luôn giữ
   `platform` trong khoá gộp. Không tồn tại đường đi nào sinh ra tổng chéo nền tảng.
2. **Kiểu dữ liệu** — mỗi con số tiếp cận đi kèm trường `unit`
   (`"tài khoản tiếp cận"` / `"lượt xem"`), nên view không thể tự bịa nhãn.
3. **`social.stat`** — cố ý **không có** trường `audience` tổng, chỉ có
   `audience_by_platform`. Muốn viết ra một con số tổng thì phải tự cộng bằng tay,
   và lúc đó là một quyết định có ý thức chứ không phải tai nạn.

### Hai chỉ số so chéo nền tảng ĐƯỢC

| Chỉ số | Vì sao hợp lệ |
|---|---|
| **Người theo dõi tăng thêm** (`net_follow`) | “người theo dõi” mang nghĩa giống nhau ở mọi nền tảng |
| **Tỷ lệ tương tác ER** (`engage ÷ audience`) | là tỷ lệ trên chính mẫu số của nền tảng đó, nên đã tự chuẩn hoá |

Màn hình chỉ dùng đúng hai chỉ số này cho biểu đồ gộp. Phần tiếp cận được vẽ
thành **một khung riêng cho mỗi nền tảng**, cố ý không dùng chung trục.

---

## 3. Màn hình hiển thị gì

| Khối | Nội dung | Nguồn |
|---|---|---|
| Thẻ KPI | Người theo dõi cuối kỳ · ER từng nền tảng · nhịp đăng | `social.month` |
| Tăng trưởng | Người theo dõi tăng thêm theo tháng, cột chồng theo nền tảng | `net_follow` |
| Tiếp cận & ER | **Một biểu đồ cho mỗi nền tảng** — cột tiếp cận + đường ER | `audience` · `er` |
| Bảng kênh | Từng (nền tảng × brand × page) **trong kỳ đang chọn**: follower, tăng, tiếp cận, ER | `social.month` *(gộp trong view — xem dưới)* |
| Top nội dung | Bài/video xếp theo tiếp cận, kèm ER và thời lượng xem | `social.post` |
| Định dạng nào ăn | ER theo định dạng, xếp giảm dần | `social.format` |
| Đối chiếu doanh thu | Người theo dõi tăng vs Net Sales trên cùng trục thời gian | `HUB_DATA.store_month` |
| *(Đã gỡ 02/12/2026)* | Bỏ hậu tố `(4 Fanpages & 1 TikTok)` ở tiêu đề M6, gỡ băng *Quy chuẩn đo lường tách bạch* và 2 khung **Chốt QA #12 · #13** khỏi màn hình M6 *(chốt QA #12 · #13 vẫn chạy trong `build-data.mjs` và hiển thị ở D1)* | `SocialView.tsx` |

**Bảng Tổng Hợp Chi Tiết 5 Kênh — chạy theo kỳ (sửa 01/12/2026).** Trước đây bảng đọc `social.page` = tổng **mọi tháng đã nạp**
(T7–T11) và chỉ lọc brand → chọn kỳ nào số cũng y nguyên, lệch với các biểu đồ phía trên. Nay `SocialView.tsx` gộp `social.month`
đã lọc **kỳ + brand + tab nền tảng** theo (platform × brand × page), cùng luật với `build-data`: tiếp cận / tương tác / click / ghé trang
cộng các tháng trong kỳ · `net_follow` chỉ cộng khi có tháng được đo (không thì `—`) · **follower là số tồn của tháng gần nhất có khai
trong kỳ** (không cộng) · ER = tương tác của tháng có mẫu số ÷ tổng tiếp cận. Đối chiếu: kỳ T7–T11 ra đúng `social.page` cũ;
kỳ T11 ra NDC 242.897 · ER 2,2% / NCB 176.496 · 3,2% / NJFB 75.551 · 2,8% / NEC 58.251 · 0,5%.
- Kỳ T11 đủ 5 dòng từ 02/12/2026 (TikTok T11 đã nạp). Trước đó chỉ 4 dòng — chip "4 KÊNH" khi ấy là đúng.
- Cột Follower của 4 fanpage vẫn `—`: loader chưa đọc cột follower tồn (xem ghi chú T11) — việc riêng ở tầng nạp số.

**Trạng thái rỗng.** Khi chưa có `social_month`, màn hình hiện hợp đồng dữ liệu
và hướng dẫn nộp — không dựng biểu đồ rỗng, không sinh số giả.

---

## 4. Chỉ số & công thức

Toàn bộ do loader tính (NT2 — view không được tính lại):

| Chỉ số | Công thức | Ghi chú |
|---|---|---|
| `audience` | `reach` với FB · `views` với TikTok | mẫu số đúng của nền tảng |
| `net_follow` | `follows − unfollows` | `null` nếu chưa khai cột nào |
| `engage` | cột `engage`, nếu trống thì `likes + comments + shares + saves` | chỉ cộng khi có ít nhất một ô được đo |
| `er` | `engage ÷ audience` | chỉ số so chéo nền tảng được |
| `reach_rate` | `reach ÷ followers` | chỉ có nghĩa với Facebook |
| `per_post` | `audience ÷ posts` | |
| `cpm` | `spend × 1000 ÷ audience` | chỉ tính khi có chi boost |

**Follower là số TỒN, không phải số phát sinh.** Màn hình lấy tháng cuối cùng có khai
rồi cộng ngang các kênh — tuyệt đối không cộng dồn qua các tháng.

**Ô trống ≠ 0.** Chỉ số Meta/TikTok không xuất ra thì để trống, màn hiện `—`.
Điền 0 sẽ bị hiểu là “đã đo và bằng không” và kéo sai mọi tỷ lệ trung bình.

---

## 5. Hai chốt QA của khối

| # | Chốt | Bắt lỗi gì |
|---|---|---|
| **12** | Khoá `month × platform × brand × page` không trùng · nhãn nền tảng hợp lệ · tháng đúng `YYYY-MM` | nộp trùng tháng, gõ sai tên nền tảng |
| **13** | `engage ≤ audience` · chênh lệch `followers` giữa hai tháng khớp `net_follow` (±10%, bỏ qua nền dưới 20) | **dán nhầm cột** — lỗi hay gặp nhất ở bảng làm tay |

Chốt 13 là chốt đáng giá nhất của module. Một bảng làm tay hầu như luôn sai theo
kiểu dán lệch một cột, và hai phép thử này bắt được gần hết các trường hợp đó
mà không cần đối chiếu nguồn ngoài.

Cả hai **không phải chốt gác cổng** — sai thì vẫn build và hiện đỏ ở D1 *(khung QA #12 · #13 đã gỡ khỏi giao diện M6 ngày 02/12/2026)*.

---

## 6. Meta Page Insights API: metric mới và giới hạn

Probe ngày 08/09/2026 cho thấy nhiều metric cũ không trả dữ liệu trên token thử.
Theo [thông báo v25 của Meta](https://developers.facebook.com/blog/post/2026/02/18/introducing-graph-api-v25-and-marketing-api-v25/), nhóm Reach/Impressions cũ bị ngừng trên mọi phiên bản trong 06/2026. Meta khuyên dùng `page_media_view`, `page_total_media_view_unique` và bản cấp bài viết tương ứng. **Media Views/Viewers khác định nghĩa Reach CSV lịch sử**; không ghi đè cột `reach` hoặc nối hai chuỗi trên cùng biểu đồ mà không đánh dấu điểm đổi định nghĩa.

Theo [Page Insights reference](https://developers.facebook.com/docs/graph-api/reference/page/insights/), cần Page token của người có task `ANALYZE` cùng `read_insights` và `pages_read_engagement`. Chạy probe từng metric với từng Page: một metric không hợp lệ có thể làm hỏng cả batch; `data: []` cũng không chứng minh giá trị bằng 0. Trường `contacts`/`msgs`, reach CSV lịch sử và TikTok vẫn cần nguồn riêng.

Xem [khảo sát API, audit UI và thiết kế DB](M6_META_API_FEASIBILITY.md) để triển khai và đối chiếu từng trường trước khi đưa lên Vercel.

---

## 7. Bộ lọc

Dùng chung thanh lọc của khối II: **Brand · Từ · Đến**.

- Lọc **theo brand** được: mọi bảng, vì `brand` nằm trong khoá của `social_month`.
- Lọc **theo cửa hàng** không được: Fanpage và TikTok là kênh cấp thương hiệu,
  không cấp cửa hàng. Thanh lọc vì thế không hiện ô Phạm vi ở tab này.

---

## 8. Đang chặn bởi gì

| Thiếu | Chặn cái gì |
|---|---|
| `social_month` | toàn bộ màn hình |
| cột `follows` / `unfollows` | biểu đồ tăng trưởng người theo dõi + chốt QA #13 vế sau |
| sheet `social_post` | bảng Top nội dung + suy ra `social_format` |
| cột `spend` | tỷ lệ tiếp cận phải trả tiền, và ghép với M5 Digital Ads |
| cột `watch_avg` | đo chất lượng giữ chân của video |

---

## 9. Checklist nâng cấp

- [ ] Nộp `social_month` cho T1–T8/2026 để có chuỗi so được với doanh thu
- [ ] Bổ sung `follows` / `unfollows` — mở khoá chốt QA #13 và biểu đồ tăng trưởng
- [ ] Nộp `social_post` top ~50 bài mỗi tháng — mở khoá phân tích định dạng
- [ ] Gắn `spend` boost theo bài → tách reach tự nhiên vs reach mua
- [ ] Cập nhật `_stats` → `ads_stat.missing`: bỏ `"TikTok"` khỏi danh sách nền tảng còn thiếu
- [ ] Khi có OAuth Meta: tự động hoá **chỉ** phần metric còn sống ở §6

---

## 10. Liên quan

- Song hành: [`M5_Digital_Ads.md`](M5_Digital_Ads.md) — một bên **mua** lượt tiếp cận, một bên **tự tạo ra**
- Hợp đồng sheet: [`../15_PROCESSED_INPUT_CONTRACT.md`](../15_PROCESSED_INPUT_CONTRACT.md) §4
- Chốt QA toàn hệ: [`../40_QA_GATES.md`](../40_QA_GATES.md)

---

## Nguồn thật của khối này (từ 09/2026)

`05 Data Raw/4. Social Media/Facebook/Tháng N.YYYY/<BRAND>/` — sáu file CSV export từ Meta
Business Suite. ETL ánh xạ tên file sang trường:

| File CSV | Trường | Ý nghĩa |
|---|---|---|
| `Người xem.csv` | `reach` | số **tài khoản** tiếp cận |
| `Lượt xem.csv` | `views` | số **lượt** xem — khác reach, không cộng chung |
| `Lượt tương tác.csv` | `engage` | tương tác với nội dung |
| `Lượt theo dõi.csv` | `follows` | người theo dõi mới |
| `Lượt truy cập.csv` | `profile_views` | lượt truy cập trang |
| `Lượt click vào liên kết.csv` | `clicks` | click ra ngoài |

**BẪY:** các file này mã hoá **UTF-16**, dòng đầu là `sep=,`, dòng hai là tựa đề biểu đồ,
dòng ba mới là header thật. Đọc bằng trình `csv` mặc định ra toàn ký tự rác.

**Bốn kênh đang có:** NCB · NDC · NJFB · và **NOIRE Events & Catering** (viết tắt `NEC`, thư mục `NEC`).
Kênh NEC không thuộc ba brand chính nên gắn `brand = OTHER` — nó vẫn hiện ở chế độ "tất cả"
nhưng không lẫn vào số của brand nào.

**Hai cột luôn trống với nguồn này:** `followers` (số tồn) và `posts` (số bài) — bản xuất tay
của Meta Business Suite không có. Màn hình hiện `—` chứ **không** hiện `0`: `0 bài` là nói
rằng tháng đó không đăng gì, sai hẳn nghĩa. Thẻ KPI đầu tiên tự đổi nhãn thành "Người Theo
Dõi Tăng Thêm" khi chưa có số tồn.

**TikTok:** thư mục `Tiktok/Tháng N.YYYY/` hiện chỉ có ảnh chụp màn hình, chưa có export số.
Khi có, điền vào `social_month` với `platform = TIKTOK` và cột `views` (không phải `reach`).
