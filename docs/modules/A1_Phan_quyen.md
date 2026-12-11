# A1 · Phân quyền xem Hub

> Màn `#a1` (chỉ Owner) · màn `#login` · API `/api/hub/{auth,users,data}` · bảng `hub_user`, `hub_session`, `hub_auth_attempt`.

## 1. Ai thấy gì

| Người xem | Khối I (M0–M3) | Khối II (M4–M11) + Khối III (R1) + D1/D2 | Trang A1 |
|---|---|---|---|
| Khách (chưa đăng nhập) | ❌ | ❌ | ❌ |
| Email không có quyền `mkt` | ✅ | ❌ — menu, ⌘K, tiêu đề, bộ đếm QA đều không nhắc tới; gõ `#m5`, `#r1`, `#a1`… thì bị đưa về `#m0` | ❌ |
| Email được cấp quyền `mkt` | ✅ | ✅ | ❌ |
| Owner (`HUB_OWNER_EMAILS`) | ✅ | ✅ | ✅ |

**Từ 12/2026 Khối I cũng khoá.** Khách chưa đăng nhập mở Hub chỉ thấy **khung Hub** (`src/components/layout/GuestShell.tsx`,
gọi từ `App.tsx` · `HubGate`): logo, sidebar **không có menu cổng nào** (kể cả M0–M3), vùng nội dung báo "Đăng nhập để xem số liệu" —
**không có số nào**, không nhắc tới màn nào. Nút đăng nhập nằm ở **góc dưới sidebar** (cùng chỗ hiện email + đăng xuất khi đã đăng nhập);
bấm nút đó, bấm nút giữa màn, hoặc mở link `…/#login` thì form email hiện ở vùng nội dung. Đăng nhập xong về `#m0`.
`GuestShell` không đọc `HUB_DATA` / `MKT_DATA` và không cần `FilterProvider`.

Quyền hiện có **1 mức**: `mkt` = Khối II + III. Khối I chỉ cần đăng nhập (mọi tài khoản). Cột `hub_user.modules` (mảng) để dành cho việc chia theo cổng sau này.

## 2. Dữ liệu được khoá thật, không chỉ ẩn menu

Trước A1, `data_mkt.json`, `campaign.json`, `reservation.json` và `budget_q4.json` được `import` tĩnh nên nằm trong file JS công khai.
`data.json` cũng chứa ké các trường Marketing. Nay:

- **Không import tĩnh.** Plugin `noire-hub-private` trong `vite.config.ts` báo **lỗi build** nếu frontend import một file trong
  `PRIVATE_DATA_FILES` (4 file trên + từ 12/2026 thêm `data.json`, `daily.json`, `product.json`, `capacity.json`).
  Plugin này cũng gỡ các trường `PRIVATE_HUB_KEYS` (`api/hub/_data.ts`: `nature_meta, nature, promo_month, campaigns, booking*`)
  khỏi `data.json` khi đóng bundle. File trên đĩa vẫn giữ đủ trường cho script, QA và API.
- **Nạp sau đăng nhập.** `src/data/private.ts` gọi `/api/hub/data?part=core|campaign`, server chỉ trả khi phiên có quyền `mkt`.
  Dữ liệu được đổ vào đúng các object cũ (`MKT_DATA`, `HUB_DATA`, `CAMPAIGN`, `PRIVATE_JSON`), nên view Khối II không đổi cách đọc.
  `App.tsx` chỉ nạp view (React.lazy) **sau khi** phần dữ liệu của nó đã về (`viewDataParts()`):
  - `biz` (Khối I: `data.json` trừ trường Marketing + `daily.json` + `product.json` + `capacity.json`) — mọi tài khoản đã
    đăng nhập. `HubGate` tải phần này **trước khi** dựng `FilterProvider` + Sidebar, vì chúng đọc `HUB_DATA` ngay lúc khởi tạo.
    `src/data/index.ts` · `daily.ts` · `product.ts` · `capacity.ts` không còn `import` JSON; số được đổ vào qua
    `hydrateHubData()` / `hydrateDaily()` / `Object.assign`;
  - `core` cho mọi màn Khối II, III, D1, D2;
  - thêm `campaign` (~2 MB) cho M7 · M7.1 · M7.2.
- **API live cũng khoá.** `/api/ads/performance` (M4, M5) và `/api/zalo/performance` (M8.1) trả `403` nếu không có quyền `mkt`.
  `/api/ads/export` giữ nguyên cơ chế `CRON_SECRET` / `ADS_EXPORT_SECRET`.
- Vercel đóng `src/data/*.json` vào function `api/hub/[action].ts` qua `functions.includeFiles` trong `vercel.json`.
- Số function: 10 → **11/12** (gói Hobby).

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

- Người đã được cấp quyền vẫn có thể chụp màn hình hoặc copy số. Phân quyền chỉ chặn người **không** có quyền.
- Code giao diện của Khối II (nhãn, chữ cố định) vẫn nằm trong bundle; **số liệu** thì không.
- Repo GitHub phải để **private**: file nguồn L0 cùng `reservation.json` và `budget_q4.json` được commit trong git.
