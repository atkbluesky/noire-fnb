-- M5 · Meta cấp NHÓM QUẢNG CÁO (adset) — tách "Quà Tết" khỏi mảng Tiệc (01/12/2026)
-- Chạy lại an toàn: chỉ `create … if not exists`. Luật M5_1 §0.6: CẤM drop / rename / alter type.
--
-- Vì sao cần: Quà Tết T11/2026 không phải chiến dịch riêng mà là adset nằm TRONG chiến dịch
-- `NEC | Messages | 2026` (772.496 đ, từ 17/11) — ở cấp chiến dịch không tách được.
--
-- ⚠ GRAIN KHÁC `ads_campaign_daily`: tổng các adset của một chiến dịch = chính chiến dịch đó.
-- TUYỆT ĐỐI không cộng bảng này với `ads_campaign_daily` (nhân đôi chi phí — bẫy M5 §6.1).
-- Bảng này chỉ dùng để CHUYỂN một phần chi của chiến dịch sang mảng khác (xem api/ads/_dashboard.ts).
-- Mart `ads_daily_segment` (M4, M10 đang đọc) GIỮ NGUYÊN, không đọc bảng này.

create table if not exists ads_adset_daily (
  platform                text not null default 'meta',
  adset_id                text not null,
  stat_date               date not null,
  campaign_id             text not null,
  adset_name              text not null,
  account_id              text,
  spend                   numeric(16,2) not null default 0,
  impressions             bigint not null default 0,
  clicks                  bigint not null default 0,
  link_clicks             bigint not null default 0,
  messaging_conversations bigint not null default 0,
  leads                   bigint not null default 0,
  video_views             bigint not null default 0,
  thruplays               bigint not null default 0,
  synced_at               timestamptz not null default now(),
  primary key (platform, adset_id, stat_date)
);

create index if not exists ads_adset_daily_date_idx on ads_adset_daily (stat_date);
create index if not exists ads_adset_daily_campaign_idx on ads_adset_daily (platform, campaign_id);
