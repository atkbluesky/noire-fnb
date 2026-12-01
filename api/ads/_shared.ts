/**
 * M5.1 · Ads Auto — hạ tầng dùng chung.
 *
 * Trách nhiệm DUY NHẤT: env · kiểu dữ liệu · luật gán brand/objective/funnel ·
 * upsert dimension + fact. CẤM gọi Meta hay Google ở đây — hai việc đó nằm ở
 * `_meta.ts` và `_google.ts`.
 *
 * Luật M5_1 §0.4: file này IMPORT `api/zalo/_shared.ts`, không sao chép lại logic.
 * M5.1 là module thứ TƯ dùng chung pool đó (sau M8.1 · M11 · M8.2) — khi chạy Vite
 * dev cả bốn nằm trong một tiến trình nên bắt buộc chung một pool.
 */
import { getSql, ictDate, json, requireCron, type Sql } from '../zalo/_shared.js';

export { getSql, ictDate, json, requireCron };
export type { Sql };

export interface AdsEnv extends NodeJS.ProcessEnv {
  DATABASE_URL?: string;
  CRON_SECRET?: string;
  // Meta — FB_GRAPH_VERSION dùng chung với M8.2, KHÔNG khai key thứ hai
  FB_GRAPH_VERSION?: string;
  META_ADS_SYSTEM_TOKEN?: string;
  META_ADS_ACCOUNT_IDS?: string;
  // Google
  GADS_DEVELOPER_TOKEN?: string;
  GADS_CLIENT_ID?: string;
  GADS_CLIENT_SECRET?: string;
  GADS_REFRESH_TOKEN?: string;
  GADS_CUSTOMER_IDS?: string;
  GADS_LOGIN_CUSTOMER_ID?: string;
  GADS_API_VERSION?: string;
  // Vận hành
  ADS_SYNC_WINDOW_DAYS?: string;
  ADS_EXPORT_SECRET?: string;
}

export type Platform = 'meta' | 'google';
export type Funnel = 'store' | 'booking' | 'hr';

export const UNKNOWN_BRAND = 'Không xác định';

/* ─── Luật gán — port NGUYÊN VĂN từ build_mkt.py:114-124 ────────────────────
   Hai nhánh ETL phải ra cùng một kết quả, nếu không số API và số Excel lệch nhau
   mà không ai biết vì sao (QĐ-4, loại lỗi im lặng tệ nhất).

   ⚠ Đây CHỈ là giá trị mặc định lúc SINH dòng `dim_ads_campaign`. Sau đó luật thật
   nằm ở dòng DB đó, không nằm ở đây. Sửa brand = sửa DB, không sửa file này.        */

const norm = (value: unknown): string => String(value ?? '').toLowerCase();

/** Chiến dịch tuyển dụng — KHÔNG phải marketing thương hiệu (M5 §6.2). */
const HR_PAT = /hr |tuyển dụng|tuyen dung|recruit/;

const BRAND_PAT: Array<[string, RegExp]> = [
  /* `jpb` — biến thể gõ tay của NJFB, gặp ở "NOIRE JPB - Combo sáng" (245.276đ).
     Người vận hành xác nhận 27/09/2026. */
  ['NJFB', /\bnjfb\b|\bnfb\b|\bjfb\b|\bjpb\b|japanese|fusion|crest|\bssv\b/],
  /* `noire dc` — biến thể gõ tay của NDC ("NOIRE DC - Engage", "NOIRE DC - Weekly
     Performance"). Người vận hành xác nhận 27/09/2026. */
  ['NDC', /\bndc\b|noire\s*dc\b|dining|39 ?ntmk|berkley/],
  ['NCB', /\bncb\b|bistro|the mett|empress|\bskc\b|café|cafe/],
  /* NEC — NOIRE Events & Catering. KHÔNG có trong build_mkt.py, thêm 27/09/2026 sau
     khi probe đo được 6.521.370đ (13,7% chi tiêu T8) rơi vào 'Không xác định'.
     Đặt CUỐI để không cướp chiến dịch của ba brand trên. */
  ['NEC', /\bnec\b|events? ?&? ?catering|noire events/],
];

const OBJ_PAT: Array<[string, RegExp]> = [
  ['Tuyển dụng', HR_PAT],
  ['Lead tiệc', /\blead\b|tiệc|tiec|\byep\b|booking|party|banquet/],
  ['Tin nhắn', /message|mess\b|tin nhắn|cuộc trò chuyện|inbox/],
  ['Tương tác', /engagement|tương tác|post|reel|clip|video/],
  ['Tiếp cận', /reach|awareness|nhận diện|traffic|lượt xem/],
];

const tag = (text: string, pats: Array<[string, RegExp]>, fallback: string): string => {
  const n = norm(text);
  for (const [label, pattern] of pats) if (pattern.test(n)) return label;
  return fallback;
};

export const isHrCampaign = (name: string): boolean => HR_PAT.test(norm(name));

export const guessBrand = (name: string): string =>
  isHrCampaign(name) ? 'Tuyển dụng' : tag(name, BRAND_PAT, UNKNOWN_BRAND);

export const guessObjective = (name: string, resultType = ''): string =>
  tag(`${name} ${resultType}`, OBJ_PAT, 'Khác');

/**
 * Phễu doanh thu mà chi tiêu nhắm tới — quyết định chi tiêu này so được với mẫu số nào.
 *
 * Luật lấy từ M10 §3 (`$booking.ads`): tên chứa tiệc/booking/party/YEP/sự kiện/event
 * HOẶC mã fanpage NEC. Giữ NGUYÊN luật đó để M5 và M10 không đếm lệch nhau.
 *
 * ⚠ SỬA 27/09/2026 — bản đầu SAI. Nó loại trừ ba brand nhà hàng khỏi `booking`, nên
 * 26 chiến dịch tiệc chạy trên page NCB/NDC/NJFB (**35.568.697đ**, 17,4% chi 8 tháng)
 * bị xếp `store`. Trong khi M10 ĐANG tính đúng các chiến dịch đó là chi phí ads booking
 * → hai module đếm lệch nhau, đúng cái điều đoạn ghi chú trên nói là phải tránh.
 *
 * Cách tách đúng nằm ở ĐỘ MẠNH của tín hiệu, không ở brand:
 *   · tín hiệu MẠNH (tiệc · YEP · party · banquet · sự kiện · event) → booking, bất kể brand.
 *     `NOIRE Dining- YEP` chạy trên page NDC nhưng bán tiệc, không bán bữa ăn tại chỗ.
 *   · riêng chữ "booking" thì YẾU — `NDC | Messages 2026` là tin nhắn ĐẶT BÀN nhà hàng,
 *     không phải tiệc (chính M10 §3 nêu ca này). Chỉ nhận khi brand không phải nhà hàng.
 */
const BANQUET_STRONG = /tiệc|tiec|\byep\b|party|banquet|sự kiện|su kien|\bevent\b/;
const BANQUET_WEAK = /booking|\blead\b/;

export function guessFunnel(name: string, brand: string): Funnel {
  if (isHrCampaign(name)) return 'hr';
  if (brand === 'NEC') return 'booking';
  const n = norm(name);
  if (BANQUET_STRONG.test(n)) return 'booking';
  if (BANQUET_WEAK.test(n) && !['NCB', 'NDC', 'NJFB'].includes(brand)) return 'booking';
  return 'store';
}

/* ─── Kiểu dữ liệu fact ─────────────────────────────────────────────────────── */

export interface CampaignDailyRow {
  platform: Platform;
  campaignId: string;
  campaignName: string;
  accountId: string | null;
  statDate: string;                      // 'YYYY-MM-DD'
  spend: number;                         // VND — Google ĐÃ chia micros trước khi tới đây
  impressions: number;
  clicks: number;
  reach: number | null;                  // Google không có → null, KHÔNG phải 0
  frequency: number | null;
  conversions: number;
  results: number | null;
  resultType: string | null;
  messagingConversations: number;
  /** Meta action `link_click`. Google: 0 (Google dùng `clicks`). */
  linkClicks: number;
  /** Meta action `lead` — form đặt tiệc. */
  leads: number;
  /** Meta action `video_view` = lượt xem video ≥ 3 giây. */
  videoViews: number;
  /** Meta trường `video_thruplay_watched_actions` = xem hết / ≥ 15 giây. */
  thruplays: number;
  status: string | null;
  raw: Record<string, unknown>;
}

export interface NetworkDailyRow {
  campaignId: string;
  network: string;
  statDate: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
}

export interface SearchTermDailyRow {
  campaignId: string;
  searchTerm: string;
  statDate: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  hasBrandTerm: boolean;
}

/* ─── Bẫy đơn vị — chặn ngay ở tầng map (M5_1 §3c) ─────────────────────────── */

/**
 * Meta trả `spend` dạng CHUỖI ("1234.56"). Cộng thẳng là nối chuỗi.
 * Giá trị không parse được thì THROW — tuyệt đối không lặng lẽ thành 0,
 * vì 0 trông giống "không chi" và lọt qua mọi QA gate.
 */
export function num(value: unknown, label: string): number {
  if (value == null || value === '') return 0;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`ADS_NOT_A_NUMBER:${label}:${String(value).slice(0, 40)}`);
  return n;
}

/** Trần tỉnh táo cho chi tiêu một ngày một chiến dịch — bắt lỗi quên chia micros. */
export const SANE_SPEND_MAX = 1e10;

export function assertSaneSpend(row: CampaignDailyRow): void {
  if (row.spend >= SANE_SPEND_MAX) {
    throw new Error(`ADS_SPEND_INSANE:${row.platform}:${row.campaignId}:${row.statDate}:${row.spend}`);
  }
  // Bẫy M5 §6.3 — export Excel có dòng cộng dồn. API lẽ ra không trả, nhưng kiểm vẫn hơn tin.
  if (/^tổng số/i.test(row.campaignName.trim())) {
    throw new Error(`ADS_TOTAL_ROW_LEAKED:${row.campaignId}:${row.campaignName.slice(0, 40)}`);
  }
}

/* ─── Riêng tư: cụm từ tìm kiếm (M5_1 §2g) ─────────────────────────────────── */

/** Chuỗi ≥9 chữ số = nghi số điện thoại. Không lưu truy vấn nhận dạng được cá nhân. */
const PHONE_ISH = /\d{9,}/;
export const REDACTED_TERM = '[đã lược]';

export function redactSearchTerm(term: string): { term: string; redacted: boolean } {
  const cleaned = String(term ?? '').trim();
  if (PHONE_ISH.test(cleaned.replace(/[\s.\-()]/g, ''))) return { term: REDACTED_TERM, redacted: true };
  return { term: cleaned, redacted: false };
}

export const hasBrandTerm = (term: string): boolean => /noire/i.test(term);

/* ─── Ghi xuống DB ──────────────────────────────────────────────────────────── */

export async function upsertAccount(
  sql: Sql,
  a: { platform: Platform; accountId: string; name?: string | null; currency?: string | null; timezone?: string | null },
): Promise<void> {
  await sql`insert into dim_ads_account (platform, account_id, name, currency, timezone)
    values (${a.platform}, ${a.accountId}, ${a.name ?? null}, ${a.currency ?? null}, ${a.timezone ?? null})
    on conflict (platform, account_id) do update set
      name = excluded.name, currency = excluded.currency,
      timezone = excluded.timezone, updated_at = now()`;
}

/**
 * Chèn dòng dimension cho chiến dịch chưa từng thấy, đoán brand/objective/funnel
 * bằng regex MỘT LẦN. Chiến dịch đã có thì chỉ làm mới `campaign_name`.
 *
 * `mapping_locked = true` → KHÔNG đụng vào brand/objective/funnel/store_code nữa,
 * kể cả khi tên chiến dịch đổi (QA gate 12).
 */
export async function upsertCampaignDim(sql: Sql, rows: CampaignDailyRow[]): Promise<void> {
  const seen = new Map<string, CampaignDailyRow>();
  for (const r of rows) seen.set(`${r.platform}:${r.campaignId}`, r);

  for (const r of seen.values()) {
    const brand = guessBrand(r.campaignName);
    await sql`insert into dim_ads_campaign (
        platform, campaign_id, account_id, campaign_name, brand, objective, funnel
      ) values (
        ${r.platform}, ${r.campaignId}, ${r.accountId}, ${r.campaignName},
        ${brand}, ${guessObjective(r.campaignName, r.resultType ?? '')}, ${guessFunnel(r.campaignName, brand)}
      )
      on conflict (platform, campaign_id) do update set
        account_id = excluded.account_id,
        campaign_name = excluded.campaign_name,
        -- chỉ đoán lại khi người CHƯA sửa tay
        brand     = case when dim_ads_campaign.mapping_locked then dim_ads_campaign.brand     else excluded.brand     end,
        objective = case when dim_ads_campaign.mapping_locked then dim_ads_campaign.objective else excluded.objective end,
        funnel    = case when dim_ads_campaign.mapping_locked then dim_ads_campaign.funnel    else excluded.funnel    end,
        updated_at = now()`;
  }
}

/**
 * Chia lô để một câu lệnh không mang quá nhiều tham số.
 * 500 dòng × 15 cột = 7.500 giá trị, còn xa trần 65.535 của Postgres.
 */
const CHUNK = 500;

function chunked<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Upsert fact theo khoá tự nhiên → chạy lại không cộng đôi (QA gate 8).
 *
 * Ghi theo LÔ bằng `unnest`: mỗi lô là MỘT lượt đi-về database.
 * Bản đầu ghi từng dòng một — T3/2026 có 403 dòng thành 403 lượt đi-về Neon, đo
 * 27/09/2026 là chậm thấy rõ và sẽ **timeout** trên Vercel (10s Hobby / 60s Pro).
 *
 * Dùng `unnest` chứ không dùng helper `sql(rows, …)` vì cột `raw` là `jsonb`:
 * với `unnest` thì ép kiểu từng mảng một cách tường minh, không phụ thuộc suy đoán.
 */
export async function upsertCampaignDaily(sql: Sql, rows: CampaignDailyRow[]): Promise<number> {
  if (!rows.length) return 0;
  for (const r of rows) assertSaneSpend(r);

  let written = 0;
  for (const part of chunked(rows)) {
    /* Cả lô đi dưới dạng MỘT tài liệu JSON, bóc bằng `jsonb_to_recordset` với kiểu
       từng cột khai tường minh.

       ⚠ Truyền MẢNG OBJECT, tuyệt đối không truyền chuỗi đã JSON.stringify.
       postgres.js hỏi server kiểu tham số, thấy `jsonb` thì TỰ stringify thêm một
       lần. Bản trước (unnest + `JSON.stringify(raw)::jsonb[]`) vì thế lưu `raw`
       thành chuỗi-bọc-chuỗi trên cả 2.224 dòng — sửa dữ liệu ở 006_ads_meta_detail.sql.
       Đã thử cả ba cách trên Neon 28/09/2026 trước khi chọn cách này. */
    const payload = part.map(r => ({
      platform: r.platform,
      campaign_id: r.campaignId,
      stat_date: r.statDate,
      account_id: r.accountId,
      spend: r.spend,
      impressions: r.impressions,
      clicks: r.clicks,
      reach: r.reach,
      frequency: r.frequency,
      conversions: r.conversions,
      results: r.results,
      result_type: r.resultType,
      messaging_conversations: r.messagingConversations,
      link_clicks: r.linkClicks,
      leads: r.leads,
      video_views: r.videoViews,
      thruplays: r.thruplays,
      status: r.status,
      raw: r.raw ?? {},
    }));
    await sql`insert into ads_campaign_daily (
        platform, campaign_id, stat_date, account_id, spend, impressions, clicks, reach,
        frequency, conversions, results, result_type, messaging_conversations,
        link_clicks, leads, video_views, thruplays, status, raw, synced_at
      )
      select t.platform, t.campaign_id, t.stat_date, t.account_id, t.spend, t.impressions,
             t.clicks, t.reach, t.frequency, t.conversions, t.results, t.result_type,
             t.messaging_conversations, t.link_clicks, t.leads, t.video_views, t.thruplays,
             t.status, t.raw, now()
        from jsonb_to_recordset(${payload as never}::jsonb) as t(
          platform text, campaign_id text, stat_date date, account_id text,
          spend numeric, impressions bigint, clicks bigint, reach bigint, frequency numeric,
          conversions numeric, results numeric, result_type text, messaging_conversations bigint,
          link_clicks bigint, leads bigint, video_views bigint, thruplays bigint,
          status text, raw jsonb)
      on conflict (platform, campaign_id, stat_date) do update set
        account_id = excluded.account_id, spend = excluded.spend,
        impressions = excluded.impressions, clicks = excluded.clicks, reach = excluded.reach,
        frequency = excluded.frequency, conversions = excluded.conversions,
        results = excluded.results, result_type = excluded.result_type,
        messaging_conversations = excluded.messaging_conversations,
        link_clicks = excluded.link_clicks, leads = excluded.leads,
        video_views = excluded.video_views, thruplays = excluded.thruplays,
        status = excluded.status, raw = excluded.raw, synced_at = now()`;
    written += part.length;
  }
  return written;
}

/* ─── Meta cấp NHÓM QUẢNG CÁO (thêm 01/12/2026 — 008_ads_meta_adset.sql) ──────
   Grain khác ads_campaign_daily: KHÔNG cộng chung. Chỉ dùng để chuyển phần chi của một
   adset (vd. "Quà Tết") sang mảng khác ở màn M5. */

export interface AdsetDailyRow {
  campaignId: string;
  adsetId: string;
  adsetName: string;
  accountId: string;
  statDate: string;
  spend: number;
  impressions: number;
  clicks: number;
  linkClicks: number;
  messagingConversations: number;
  leads: number;
  videoViews: number;
  thruplays: number;
}

/**
 * Thay TRỌN cửa sổ [from, to] của một tài khoản: xoá rồi ghi lại. Meta không trả dòng
 * adset không phân phối, nên upsert thuần sẽ để sót dòng cũ đã về 0 — xoá trước là cách
 * giữ bảng khớp đúng Meta. Chạy lại hai lần ra cùng kết quả.
 */
export async function replaceAdsetDaily(
  sql: Sql, accountId: string, from: string, to: string, rows: AdsetDailyRow[],
): Promise<number> {
  await sql`delete from ads_adset_daily
    where platform = 'meta' and account_id = ${accountId}
      and stat_date between ${from}::date and ${to}::date`;
  let written = 0;
  for (const part of chunked(rows)) {
    const payload = part.map(r => ({
      adset_id: r.adsetId, stat_date: r.statDate, campaign_id: r.campaignId, adset_name: r.adsetName,
      account_id: r.accountId, spend: r.spend, impressions: r.impressions, clicks: r.clicks,
      link_clicks: r.linkClicks, messaging_conversations: r.messagingConversations, leads: r.leads,
      video_views: r.videoViews, thruplays: r.thruplays,
    }));
    await sql`insert into ads_adset_daily (
        platform, adset_id, stat_date, campaign_id, adset_name, account_id, spend, impressions,
        clicks, link_clicks, messaging_conversations, leads, video_views, thruplays, synced_at
      )
      select 'meta', t.adset_id, t.stat_date, t.campaign_id, t.adset_name, t.account_id, t.spend,
             t.impressions, t.clicks, t.link_clicks, t.messaging_conversations, t.leads,
             t.video_views, t.thruplays, now()
        from jsonb_to_recordset(${payload as never}::jsonb) as t(
          adset_id text, stat_date date, campaign_id text, adset_name text, account_id text,
          spend numeric, impressions bigint, clicks bigint, link_clicks bigint,
          messaging_conversations bigint, leads bigint, video_views bigint, thruplays bigint)
      on conflict (platform, adset_id, stat_date) do update set
        campaign_id = excluded.campaign_id, adset_name = excluded.adset_name,
        account_id = excluded.account_id, spend = excluded.spend, impressions = excluded.impressions,
        clicks = excluded.clicks, link_clicks = excluded.link_clicks,
        messaging_conversations = excluded.messaging_conversations, leads = excluded.leads,
        video_views = excluded.video_views, thruplays = excluded.thruplays, synced_at = now()`;
    written += part.length;
  }
  return written;
}

/* ─── Reach & tần suất theo kỳ (M5_1 §2h) ──────────────────────────────────── */

export interface PeriodReachRow {
  level: 'account' | 'campaign';
  entityId: string;
  periodKind: 'month' | 'last7d';
  periodStart: string;
  periodEnd: string;
  reach: number | null;
  impressions: number | null;
  frequency: number | null;
  spend: number | null;
}

export async function upsertPeriodReach(sql: Sql, rows: PeriodReachRow[]): Promise<number> {
  if (!rows.length) return 0;
  const payload = rows.map(r => ({
    level: r.level, entity_id: r.entityId, period_kind: r.periodKind,
    period_start: r.periodStart, period_end: r.periodEnd,
    reach: r.reach, impressions: r.impressions, frequency: r.frequency, spend: r.spend,
  }));
  await sql`insert into ads_period_reach (
      platform, level, entity_id, period_kind, period_start, period_end,
      reach, impressions, frequency, spend, synced_at
    )
    select 'meta', t.level, t.entity_id, t.period_kind, t.period_start, t.period_end,
           t.reach, t.impressions, t.frequency, t.spend, now()
      from jsonb_to_recordset(${payload as never}::jsonb) as t(
        level text, entity_id text, period_kind text, period_start date, period_end date,
        reach bigint, impressions bigint, frequency numeric, spend numeric)
    on conflict (platform, level, entity_id, period_kind, period_start) do update set
      period_end = excluded.period_end, reach = excluded.reach, impressions = excluded.impressions,
      frequency = excluded.frequency, spend = excluded.spend, synced_at = now()`;
  return rows.length;
}

export async function upsertNetworkDaily(sql: Sql, rows: NetworkDailyRow[]): Promise<number> {
  for (const part of chunked(rows)) {
    const payload = part.map(r => ({ campaign_id: r.campaignId, network: r.network, stat_date: r.statDate,
      spend: r.spend, impressions: r.impressions, clicks: r.clicks, conversions: r.conversions }));
    await sql`insert into ads_network_daily (
      platform, campaign_id, network, stat_date, spend, impressions, clicks, conversions, synced_at
    ) select 'google', t.campaign_id, t.network, t.stat_date, t.spend, t.impressions, t.clicks, t.conversions, now()
      from jsonb_to_recordset(${payload as never}::jsonb) as t(
        campaign_id text, network text, stat_date date, spend numeric, impressions bigint, clicks bigint, conversions numeric)
      on conflict (platform, campaign_id, network, stat_date) do update set
        spend = excluded.spend, impressions = excluded.impressions, clicks = excluded.clicks,
        conversions = excluded.conversions, synced_at = now()`;
  }
  return rows.length;
}

export async function upsertSearchTermDaily(sql: Sql, rows: SearchTermDailyRow[]): Promise<number> {
  for (const part of chunked(rows)) {
    const payload = part.map(r => ({ campaign_id: r.campaignId, search_term: r.searchTerm, stat_date: r.statDate,
      spend: r.spend, impressions: r.impressions, clicks: r.clicks, conversions: r.conversions, has_brand_term: r.hasBrandTerm }));
    await sql`insert into ads_search_term_daily (
      platform, campaign_id, search_term, stat_date, spend, impressions, clicks, conversions, has_brand_term, synced_at
    ) select 'google', t.campaign_id, t.search_term, t.stat_date, t.spend, t.impressions, t.clicks, t.conversions, t.has_brand_term, now()
      from jsonb_to_recordset(${payload as never}::jsonb) as t(
        campaign_id text, search_term text, stat_date date, spend numeric, impressions bigint, clicks bigint,
        conversions numeric, has_brand_term boolean)
      on conflict (platform, campaign_id, search_term, stat_date) do update set
        spend = excluded.spend, impressions = excluded.impressions, clicks = excluded.clicks,
        conversions = excluded.conversions, has_brand_term = excluded.has_brand_term, synced_at = now()`;
  }
  return rows.length;
}

/** Dựng lại mart. Gọi SAU khi fact đã ghi xong, nếu không mart sẽ thiếu. */
export async function refreshMart(sql: Sql, from: string, to: string): Promise<number> {
  const [row] = await sql<{ n: number }[]>`select ads_refresh_daily_metric(${from}::date, ${to}::date) as n`;
  // Mart theo MẢNG (006) — nguồn đọc của màn hình M5 ba tầng. Dựng cùng lúc với mart cũ.
  await sql`select ads_refresh_daily_segment(${from}::date, ${to}::date)`;
  return Number(row?.n ?? 0);
}

/* ─── Tiện ích ngày ─────────────────────────────────────────────────────────── */

export const isoDate = (d: Date): string => d.toISOString().slice(0, 10);

export function shiftDays(value: string, days: number): string {
  const d = new Date(`${value}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDate(d);
}

/** Ngày cuối của 'YYYY-MM'. */
export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

export const isMonth = (value: string): boolean => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

export const accountList = (raw?: string): string[] =>
  (raw ?? '').split(',').map(s => s.trim().replace(/^act_/, '').replace(/-/g, '')).filter(Boolean);
