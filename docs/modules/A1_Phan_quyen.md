# A1 · Phân quyền xem Hub

> Màn `#a1` (chỉ Owner) · màn `#login` · API `/api/hub/{auth,users,data}` · bảng `hub_user`, `hub_session`, `hub_auth_attempt`.

## 1. Ai thấy gì

| Người xem | Cổng M0 … M11, R1 | D1 / D2 (ẩn khỏi menu) | Trang A1 |
|---|---|---|---|
| Khách (chưa đăng nhập) | ❌ | ❌ | ❌ |
| Email do Owner tạo | ✅ **chỉ các cổng được tích** ở A1. Cổng không tích: menu, ⌘K, tiêu đề đều không nhắc tới; gõ `#m5`, `#r1`, `#a1`… thì bị đưa về cổng đầu tiên người đó được xem; **số của cổng đó cũng không được gửi về trình duyệt** (§2.1) | ❌ (chỉ Owner) | ❌ |
| Email chưa được tích cổng nào | ❌ — đăng nhập chỉ thấy dòng "chưa được cấp quyền xem cổng nào" + nút đăng xuất, không tải số | ❌ | ❌ |
| Owner (`HUB_OWNER_EMAILS`) | ✅ mọi cổng | ✅ | ✅ |

### 1.1 Phân quyền theo cổng (từ 12/2026)

- Trang A1 vẽ **3 khối ô tích**: I · Kết quả kinh doanh (M0–M3) · II · Marketing & Tăng trưởng (M4–M11) · III · Chiến lược & Cảnh báo (R1).
  Tích tiêu đề khối = tích / bỏ cả khối (khối tích một phần hiện dấu "−"). Tích ngay lúc thêm email, hoặc sửa ở từng người rồi bấm **Lưu quyền**.
- **Cổng con đi theo cổng mẹ:** M6 gồm M6.2 · M7 gồm M7.1, M7.2 · M8 gồm M8.1 · M11 gồm link cũ `#m101`. Tổng 13 ô.
- Danh sách cổng: `HUB_GATE_GROUPS` (`src/data/private.ts`) — **phải khớp** `HUB_BIZ_GATES` / `HUB_MKT_GATES` (`api/hub/_session.ts`).
  Thêm cổng mới thì thêm ở cả hai chỗ.
- Lưu ở cột `hub_user.modules`: mã cổng + dấu `gates:v2`. **Hàng cũ** (trước 12/2026, chỉ có `{mkt}` hoặc `{}`, không có dấu)
  được đọc theo nghĩa cũ — mọi tài khoản thấy M0–M3, có `mkt` thấy thêm M4–M11 + R1 — nên ai đang xem gì vẫn xem đúng vậy cho tới
  khi Owner sửa và bấm Lưu quyền (`effectiveGates()`). Không cần chạy migration.
- Đổi quyền có hiệu lực ở lần gọi API kế tiếp: người đó **tải lại trang** là thấy quyền mới, không phải đăng nhập lại.
- Frontend: `AuthContext.canView(view)` / `homeView` → `visibleNavGroups(canMkt, canView)` (Sidebar, ⌘K, TopHeader) và
  `App.tsx · DashboardContent` (chặn link). `canMkt` = có ít nhất 1 cổng Khối II / III.

**Từ 12/2026 Khối I cũng khoá.** Khách chưa đăng nhập mở Hub chỉ thấy **khung Hub** (`src/components/layout/GuestShell.tsx`,
gọi từ `App.tsx` · `HubGate`): logo, sidebar **không có menu cổng nào** (kể cả M0–M3), vùng nội dung báo "Đăng nhập để xem số liệu" —
**không có số nào**, không nhắc tới màn nào. Nút đăng nhập nằm ở **góc dưới sidebar** (cùng chỗ hiện email + đăng xuất khi đã đăng nhập);
bấm nút đó, bấm nút giữa màn, hoặc mở link `…/#login` thì form email hiện ở vùng nội dung. Đăng nhập xong về `#m0`
(không có quyền M0 thì tự chuyển sang cổng đầu tiên được xem).
`GuestShell` không đọc `HUB_DATA` / `MKT_DATA` và không cần `FilterProvider`.


## 2. Dữ liệu được khoá thật, không chỉ ẩn menu

Trước A1, `data_mkt.json`, `campaign.json`, `reservation.json` và `budget_q4.json` được `import` tĩnh nên nằm trong file JS công khai.
`data.json` cũng chứa ké các trường Marketing. Nay:

- **Không import tĩnh.** Plugin `noire-hub-private` trong `vite.config.ts` báo **lỗi build** nếu frontend import một file trong
  `PRIVATE_DATA_FILES` (4 file trên + từ 12/2026 thêm `data.json`, `daily.json`, `product.json`, `capacity.json`).
  Plugin này cũng gỡ các trường `PRIVATE_HUB_KEYS` (`api/hub/_data.ts`: `nature_meta, nature, promo_month, campaigns, booking*`)
  khỏi `data.json` khi đóng bundle. File trên đĩa vẫn giữ đủ trường cho script, QA và API.
- **Nạp sau đăng nhập.** `src/data/private.ts` gọi `/api/hub/data?part=biz|core|campaign`, server kiểm quyền gói (`PART_NEEDS`)
  rồi **cắt từng trường theo cổng** (§2.1) — mở DevTools cũng chỉ thấy số của cổng mình được tích.
  Dữ liệu được đổ vào đúng các object cũ (`MKT_DATA`, `HUB_DATA`, `CAMPAIGN`, `PRIVATE_JSON`), nên view Khối II không đổi cách đọc.
  `App.tsx` chỉ nạp view (React.lazy) **sau khi** phần dữ liệu của nó đã về (`viewDataParts()`):
  - `biz` (Khối I: `data.json` trừ trường Marketing + `daily.json` + `product.json` + `capacity.json`) — tài khoản có **≥ 1 cổng bất kỳ**
    (thanh lọc tháng / cửa hàng và các màn Khối II đều đọc `HUB_DATA`). `HubGate` tải phần này **trước khi** dựng `FilterProvider` + Sidebar,
    vì chúng đọc `HUB_DATA` ngay lúc khởi tạo.
    `src/data/index.ts` · `daily.ts` · `product.ts` · `capacity.ts` không còn `import` JSON; số được đổ vào qua
    `hydrateHubData()` / `hydrateDaily()` / `Object.assign`;
  - `core` cho mọi màn Khối II, III, D1, D2 — cần ≥ 1 cổng Khối II / III;
  - thêm `campaign` (~2 MB) cho M7 · M7.1 · M7.2 — cần cổng M7.
- **API live khoá theo cổng.** `/api/ads/performance` cần cổng M4 hoặc M5; `/api/zalo/performance` (M8.1) cần cổng M8 — không có thì `403`.
  `/api/ads/export` giữ nguyên cơ chế `CRON_SECRET` / `ADS_EXPORT_SECRET`.
- Vercel đóng `src/data/*.json` vào function `api/hub/[action].ts` qua `functions.includeFiles` trong `vercel.json`.
- Số function: 10 → **11/12** (gói Hobby).

### 2.1 Cắt số theo cổng (từ 12/2026)

`api/hub/_data.ts` có 3 bảng **trường → cổng**: `HUB_KEY_GATES` (data.json), `MKT_KEY_GATES` (data_mkt.json), `FILE_GATES`
(daily / product / capacity / reservation / budget_q4). Trường người gọi không có cổng cần nó bị thay bằng **rỗng cùng kiểu**
(`[]` / `{}` / `null`) — không lộ số, khung chung không vỡ. Owner nhận đủ.

- **Khung chung** (`any` — ai vào được gói đều nhận): `meta, qa, stores, core7, days, coverage, filter_level` — danh mục cửa hàng,
  danh sách tháng, số ngày, kết quả QA. Không có số doanh thu.
- `store_month` (doanh thu cửa hàng × tháng): M0, M1, M3, M5, M6, M7, M9, R1. `target`: M0, M1, M7, M9, R1 (các màn dùng tổng
  doanh thu của thanh lọc). Người chỉ có M8 nhận `store_month` rỗng → thanh lọc vẫn chạy, không có số doanh thu.
- Khối I: `daily` M1 · M3 · R1 · `product` M2 · `capacity` M3 · `identify` M0 · M6 · R1 · `cogs_*` M2 · `bom_stat` M2 · R1 · `product_stat` R1.
- Khối II: Ads (`ads_month` M4 · M5 · M10; `gads*`, `ads_brand` M5; `gads_month` M4; `budget` M4 · M5 · R1; `budget_q4` M4 · M5) ·
  `social` M6 · `nature*`, `promo_month` M7 (+ `nature` R1) · `partner*` M9 (+ `partner_meta/partners/partner_fact` M7) ·
  `crm_*`, `member_month`, `voucher_month/stat`, `oa_*` M8 · `booking*` M10 · `reservation` M11 · `voucher_join`, `gads_stat` R1.
- `campaign.json` cả file: M7.
- **Chỉ Owner:** trường không màn nào đọc hoặc chỉ D1 / D2 đọc (`recon`, `daypart`, `channel`, `staff`, `system`, `ads_campaign`…).
  Vì vậy **D1 / D2 từ 12/2026 chỉ Owner mở được.**
- Bảng được rà từ code các màn ngày 11/12/2026. **Thêm trường mới vào data.json / data_mkt.json thì PHẢI khai cổng ở đây** —
  chưa khai thì chỉ Owner nhận, người xem thấy khung đó trống.

Thêm trường Marketing mới vào `data.json` thì phải thêm tên vào `PRIVATE_HUB_KEYS`.
Thêm file JSON Marketing mới thì thêm vào `PRIVATE_DATA_FILES` và trả qua `_data.ts`.
Thêm file JSON mới cho Khối I thì cũng vậy, trả trong phần `biz`.

**Chạy local:** muốn xem số trên localhost phải cấu hình đăng nhập (`DATABASE_URL`, `HUB_OWNER_EMAILS`,
`HUB_OWNER_PASSWORD_HASH` trong `.env.local`, mục 3). Thiếu thì localhost chỉ dừng ở khung Hub chưa đăng nhập.

## 3. Đăng nhập và mật khẩu

- **Owner:** khai trong biến môi trường, không nằm trong DB nên không bao giờ bị khoá nhầm.
  ```
  node scripts/hub-owner-hash.mjs      → in mật khẩu Owner + dòng HUB_OWNER_PASSWORD_HASH=…
  HUB_OWNER_EMAILS=a@highgate.vn,b@highgate.vn
  HUB_OWNER_PASSWORD_HASH=scrypt$…$…
  ```
  Đặt 2 biến này ở `.env.local` (chạy local) **và** ở Vercel → Settings → Environment Variables. Cần thêm `DATABASE_URL` (đã có sẵn).
  Đổi mật khẩu Owner = chạy lại script và thay biến. Các phiên Owner cũ tự hết hiệu lực.
- **Người xem:** Owner vào `#a1` (biểu tượng chìa khoá ở chân Sidebar) → nhập email → hệ thống sinh mật khẩu 14 ký tự,
  **hiện đúng 1 lần** để Owner copy và gửi riêng. Server chỉ lưu bản băm scrypt.
- **Cấp lại mật khẩu / Khoá / Xoá:** mọi phiên đang mở của email đó bị huỷ ngay.
  Mỗi phiên lưu dấu của mật khẩu lúc đăng nhập, nên đổi mật khẩu là phiên cũ vô hiệu.
- **Phiên:** 7 ngày, cookie `HttpOnly; SameSite=Strict; Secure` (`__Host-noire-hub`).
  Mọi lệnh ghi phải cùng origin và có header `x-hub-action: 1` (chống CSRF).
- **Sai mật khẩu:** 5 lần trong 15 phút từ cùng một IP thì bị chặn 15 phút.
  Email không tồn tại vẫn tốn thời gian như email thật, nên không dò được email nào có tài khoản.
- **Chưa có:** người dùng tự đổi mật khẩu, nút "quên mật khẩu" gửi mail, đăng nhập Microsoft.
  Thêm sau vẫn dùng chung bảng `hub_user`.

## 4. Bảng

`database/migrations/007_hub_auth.sql`. API tự tạo bảng (`create … if not exists`) ở lần đăng nhập đầu tiên, nên chạy tay file này là tuỳ chọn.

## 5. Giới hạn đã biết

- Số chặn theo **trường**, không theo từng dòng: người có M9 nhận cả bảng `store_month` (mọi cửa hàng), vì thanh lọc cần.
- Bảng trường → cổng phải giữ khớp code (§2.1): màn mới đọc thêm trường mà quên khai thì người xem thấy khung đó trống.

- Người đã được cấp quyền vẫn có thể chụp màn hình hoặc copy số. Phân quyền chỉ chặn người **không** có quyền.
- Code giao diện của Khối II (nhãn, chữ cố định) vẫn nằm trong bundle; **số liệu** thì không.
- Repo GitHub phải để **private**: file nguồn L0 cùng `reservation.json` và `budget_q4.json` được commit trong git.
