# M8.1 · ZALO OA PERFORMANCE

| | |
|---|---|
| **Câu hỏi** | OA đang tăng follower và xử lý bao nhiêu tương tác chat? |
| **`activeView`** | `m81` |
| **View** | `src/views/ZaloOAView.tsx` |
| **Nguồn** | GỘP, mỗi chỉ số lấy từ nguồn có số (§1b): export OA Manager › Thống kê › Tổng quan (L0 `S12`, thả hằng tháng) + Zalo OA OpenAPI `getoa` + Webhook realtime · sổ tay S26 chỉ để bù tổng follower trước ngày nối API |
| **Grain** | OA × ngày (`Asia/Bangkok`) |
| **Phạm vi** | Performance only — không CRM, không gửi tin tự động |
| **Trạng thái** | 🟢 28/09/2026 — màn hình GỘP export + API (bỏ nút chuyển API/Export). API đã sống từ 27/09/2026 (smoke-test M8.2: OA "NOIRE Cafe & Bistro", 651 follower) · export T1–T8/2026 |

---

## 1. Kiến trúc

```text
Zalo OA Webhook ──POST /api/zalo/webhook──▶ verify X-ZEvent-Signature
                                             │
                                             ├─ dedupe event
                                             ├─ HMAC user_id
                                             ├─ bỏ text/attachment
                                             ▼
                                  zalo_oa_webhook_event
                                             │
                                             ▼
                                  zalo_oa_daily_metric

Vercel Cron 00:05 ICT ─▶ /api/zalo/snapshot ─▶ GET /v2.0/oa/getoa
                                             │
                                             ├─ refresh OAuth v4 khi cần
                                             ▼
                                  zalo_oa_daily_snapshot

Dashboard ─┬─ GET /api/zalo/performance?period=range&start=…&end=…   (kỳ này + kỳ trước)
           ├─ data_mkt.json.oa_daily    ← L0 S12 · OA Zalo T*.xls (theo ngày)
           └─ data_mkt.json.oa_follower ← L0 S26 · Zalo_OA_Follower*.xlsx (nhập tay)
                      │
                      ▼  src/views/zalo/oaModel.ts — gộp THEO NGÀY, luật §1b
           7D · 30D · Tháng · YTD — neo hôm nay khi API sống, neo ngày cuối có export khi API tắt
```

Một bố cục duy nhất, không còn nút API | Export. API lỗi/chưa khai báo → màn hình vẫn chạy bằng
export + S26, ẩn hàng chỉ số chat 2 chiều và hiện cảnh báo.

### 1b. Trường dữ liệu theo nguồn

| Trường | Export Tổng quan (S12) | Sổ tay (S26) | OpenAPI + Webhook |
|---|---|---|---|
| Tổng người quan tâm | — | ✓ nhập tay | ✓ `getoa.num_follower` |
| Quan tâm mới | ✓ theo ngày (`follows`) | — | ✓ webhook `follow` (migration 002) |
| Bỏ quan tâm | — | ✓ nếu có | ✓ webhook `unfollow` (migration 002) |
| Gửi tin nhắn đến OA | ✓ lượt/ngày (`msgs`) | — | ✓ `user_send_*` |
| Tin OA gửi đi · Unique chat user · Hội thoại · Loại tin | — | — | ✓ |
| Xem trang thông tin OA · Tương tác thanh menu · Xem nội dung | ✓ theo ngày | — | ✗ API không trả |

**Luật gộp** (`src/views/zalo/oaModel.ts`, tính theo từng ngày):

| Chỉ số | Nguồn chính | Bù khi thiếu |
|---|---|---|
| Quan tâm mới · Gửi tin nhắn đến OA | Export — ngày có file | API webhook — ngày chưa có file, từ ngày nối API (`first_metric`) |
| Xem trang · Tương tác menu · Xem nội dung | Export | — (API không có) |
| Tổng follower (+ ròng) | API `getoa` snapshot | Sổ tay S26 |
| Bỏ quan tâm | API webhook `unfollow` | Sổ tay S26 |
| Tin OA gửi · Người chat · Hội thoại · Loại tin | API | — (export không có) |

- Ngày có cả hai nguồn → **lấy export** (số chính thức của OA Manager).
- Ngày không nguồn nào phủ = **null (thiếu số)**, không phải 0. Từ `first_metric` trở đi, ngày không có
  dòng API = 0 thật (không có event).
- So kỳ chỉ hiện khi cả hai kỳ đủ số; tỉ lệ Quan tâm/Xem trang chỉ tính trên ngày có export.
- **Không** suy tổng follower từ luỹ kế `Quan tâm` (thiếu Bỏ quan tâm nên luôn thổi phồng).

**Nhịp hằng tháng:** API chạy tự động; đầu tháng thả file export tháng trước vào
`L0_input/04_CRM/02_Zalo_OA` → `CAP_NHAT.bat`. File vào thì số export tự thay số API cho các ngày đó.

> **Bẫy khi nạp (phát hiện 02/11/2026, nạp T10/2026):**
> - OA Manager xuất file Tổng quan tên `Thống kê theo ngày.xls` — phải đổi thành `OA Zalo T<tháng>.<năm>.xls`, nếu không `S12` không nhận tháng đó.
> - Đổi file `S12` thì `update.py` chỉ dựng phần `oa_follower`, **không** dựng phần `oa` (`_part_map()` ghi đè vì một nguồn nuôi hai phần).
>   Cho tới khi sửa: chạy thêm `python tools/build_month.py <tháng> --parts=oa` rồi `node scripts/build-data.mjs`, và kiểm tra `oa.days`.
> - T10/2026 không có file `Giới tính & độ tuổi`, nên khối đó hiện T9 (có ghi nhãn tháng).
>
> **Nạp T11/2026 (01/12/2026, đủ 01–30/11):** cả hai bẫy trên vẫn còn — đã đổi tên `Thống kê theo ngày.xls`
> → `OA Zalo T11.2026.xls` và chạy tay `build_month.py 2026-11 --parts=oa`. Kết quả: `oa.days` = 30 ·
> Quan tâm 109 · Tin nhắn 127 · Xem trang 181 · Menu 132 · Xem nội dung 49 · tổng follower 901 (30/11) ·
> giới tính/tuổi T11 có lại (nam 29,3% · nữ 70,7%). File mới `Thống kê phiên chat theo ngày.xls`
> (số phiên chat · được phản hồi · TG phản hồi đầu tiên) **chưa có bộ đọc** — chưa lên màn hình.

Zalo quy định OA access token hiệu lực 25 giờ; refresh token dùng một lần và được xoay sau
mỗi lần refresh. Vì vậy token mới được mã hoá AES-256-GCM rồi ghi lại database, không giữ
refresh token cũ trong code. Tham khảo tài liệu chính thức:

- [Xác thực và ủy quyền OA OAuth v4](https://stc-developers.zdn.vn/docs/v2/official-account/bat-dau/xac-thuc-va-uy-quyen-cho-ung-dung-new)
- [Lấy thông tin OA — `num_follower`](https://stc-developers.zdn.vn/docs/v2/official-account/quan-ly/quan-ly-thong-tin-oa/lay-thong-tin-zalo-official-account)
- [Webhook OA gửi tin và công thức `X-ZEvent-Signature`](https://stc-developers.zdn.vn/docs/v2/official-account/webhook/tin-nhan/su-kien-official-account-gui-tin-nhan-cho-nguoi-dung?lang=vi)

## 2. Data model

| Bảng | Grain | Mục đích |
|---|---|---|
| `zalo_oa_webhook_event` | 1 event | Event tối thiểu, không chứa nội dung tin nhắn hay user id thô |
| `zalo_oa_daily_snapshot` | OA × ngày | Tổng follower tại thời điểm cron chạy |
| `zalo_oa_daily_metric` | OA × ngày | Bảng phục vụ dashboard |
| `zalo_oa_token` | OA | Access/refresh token đã mã hoá |
| `zalo_oa_sync_run` | 1 lần chạy | Audit snapshot thành công/thất bại |

Migration: `database/migrations/001_zalo_oa_performance.sql`.

## 3. Metric contract

| Metric | Công thức | Lưu ý |
|---|---|---|
| **Tổng follower** | `num_follower` từ snapshot cuối kỳ | Không cộng event follow |
| **Follower net** | snapshot cuối kỳ − snapshot gần nhất trước đầu kỳ | Cần ít nhất 2 snapshot |
| **Incoming message** | event có `event_name LIKE 'user_send_%'` | Realtime |
| **Outgoing message** | event có `event_name LIKE 'oa_send_%'` | Gồm tin do OA Admin gửi; module này không tự gửi |
| **Unique chat user** | `COUNT(DISTINCT user_hash)` trên toàn kỳ | API tính lại từ event, không cộng daily unique |
| **Loại tin nhắn** | suffix của event: text/image/audio/video/file/sticker/gif/location/link/other | Không đọc nội dung |
| **Cuộc hội thoại** | incoming đầu tiên sau ≥24 giờ không event với cùng user | Session start, không phải thread CRM |

Daily table vẫn lưu `unique_chat_users` để vẽ trend. KPI unique trên Today/7D/MTD/Month
được khử trùng lại từ event để tránh double count một người chat nhiều ngày.

## 4. API contract

| Endpoint | Method | Quyền | Chức năng |
|---|---|---|---|
| `/api/zalo/webhook` | POST | `X-ZEvent-Signature` | Nhận + dedupe event realtime |
| `/api/zalo/snapshot` | GET/POST | `Authorization: Bearer CRON_SECRET` | Refresh token, lấy follower, lưu snapshot |
| `/api/zalo/performance?period=7d` | GET | Quyền đọc dashboard hiện hữu | Tổng hợp KPI + daily trend |

`period` nhận `today`, `7d`, `mtd`, `month` (kèm `month=YYYY-MM`), `range` (kèm `start`, `end` dạng
`YYYY-MM-DD`, dài ≤ 1 năm — màn hình gộp dùng cái này). `freshness.first_metric` = ngày đầu có số API.

## 5. Cài đặt production

0. **Giới hạn App liên kết OA** (đã gỡ được — API sống từ 27/09/2026; giữ lại để tham khảo khi cài OA khác): vào OA Manager › Cài đặt › Ứng dụng đã liên kết
   (hoặc developers.zalo.me › App › Official Account) — gỡ App không còn dùng để lấy slot; hoặc dùng
   chung một App đã liên kết mà NOIRE nắm quyền quản trị (cần App ID + App Secret + quyền đặt webhook
   của App đó — App của bên thứ ba thường không cấp webhook). Webhook đặt theo App, nên App dùng chung
   phải trỏ webhook về `/api/zalo/webhook` hoặc chuyển tiếp nguyên payload + header chữ ký.
1. Tạo PostgreSQL và chạy `database/migrations/001_zalo_oa_performance.sql`, rồi `002_zalo_oa_follow_events.sql`.
2. Copy các tên biến trong `.env.example` vào Vercel Settings. Không commit giá trị thật.
   `ZALO_APP_SECRET_KEY` dùng cho OAuth; `ZALO_OA_SECRET_KEY` là secret riêng để kiểm tra webhook — không gộp hai giá trị.
3. Trong Zalo Developers, liên kết App với OA và cấp tối thiểu:
   - quyền quản lý thông tin OA;
   - quyền nhận sự kiện quản lý tin nhắn;
   - không cần quyền gửi tin cho scope M8.1.
4. Lấy OA access/refresh token ban đầu từ OAuth v4 hoặc API Explorer, khai báo một lần vào env.
5. Đăng ký webhook URL: `https://<domain>/api/zalo/webhook` và bật các event message cần đo + `follow`/`unfollow`.
6. Deploy. Vercel cron chạy `17:05 UTC` = `00:05 Asia/Bangkok` mỗi ngày.
7. Gọi `/api/zalo/snapshot` thủ công một lần với bearer token để tạo snapshot đầu tiên.

## 6. QA và vận hành

- Gửi cùng một payload webhook 2 lần: lần hai phải trả `duplicate: true` và metric không tăng.
- Payload sai chữ ký / không phải JSON: trả **200** `{ignored: INVALID_SIGNATURE | INVALID_JSON}` và KHÔNG chạm database. Không trả 401 vì Zalo chỉ nhận Webhook URL khi request kiểm tra (không chữ ký) được 200.
- So `follower_total` với OA Manager sau cron; lệch phải điều tra token/OA ID, không chỉnh tay.
- `incoming + outgoing` theo ngày phải bằng tổng message event cùng ngày.
- Month/7D/MTD phải dùng timezone Bangkok, không dùng ngày UTC.
- Nếu snapshot trễ >36 giờ, kiểm tra `zalo_oa_sync_run.error_message` và Vercel Cron log.

## 7. Chủ động loại khỏi scope

- Không lưu tên, SĐT, text, media URL hoặc Zalo user id thô.
- Không xoay `ZALO_USER_HASH_KEY` nếu muốn giữ khả năng khử trùng user xuyên suốt lịch sử.
- Không đổi `ZALO_TOKEN_ENCRYPTION_KEY` trực tiếp; phải giải mã/mã hoá lại token hoặc cấp quyền OAuth lại.
- Không có bảng customer/profile/lead.
- Không gọi API gửi tin và không có workflow automation — **việc ghi nội dung lên OA thuộc
  [`M8.2 · Social Auto`](M8_2_Social_Auto.md)**. M8.1 chỉ ĐỌC. Ranh giới này là cố ý: hỏng M8.1
  thì tab trống, hỏng M8.2 thì đăng nhầm ra công chúng — hai mức rủi ro khác nhau nên tách đôi.
- M8.2 dùng lại `validAccessToken()` · `getSql()` · `requireCron()` của module này. Vì vậy
  `api/zalo/_shared.ts` **chỉ được thêm export, cấm đổi chữ ký hàm có sẵn**
  (xem `M8_2_Social_Auto.md` §0 Luật 2).
- Không nối user Zalo với hóa đơn, member hay voucher.
- Export `.xls` là nguồn ② (không realtime): cấp số khi API chưa nối và lịch sử trước ngày kết nối.
