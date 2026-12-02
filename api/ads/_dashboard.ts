/**
 * M5 ba tầng — phần dữ liệu bổ sung cho `/api/ads/performance` (28/09/2026).
 *
 * Chỉ trả SỐ CỘNG ĐƯỢC. Mọi tỉ lệ (CPM, CTR, chi phí/tin nhắn…) do view tính từ tổng
 * (`src/views/ads/adsModel.ts`) — cộng hay trung bình tỉ lệ là sai số học.
 *
 * Trục phân tách chính là MẢNG (M5_1 §9.1):
 *   funnel `booking` → TIEC (bất kể page) · `hr` → HR · còn lại → brand của page.
 *   Chiến dịch tên "Quà Tết" → QUA_TET; adset tên "Quà Tết" trong chiến dịch khác → chỉ adset đó (xem GIFT_PAT).
 */
import { shiftDays, type Sql } from './_shared.js';
import { googleDashboard } from './_googleDashboard.js';

const num = (v: unknown): number => Number(v) || 0;

/** Biểu thức SQL gán MẢNG — một chỗ duy nhất, dùng lại ở mọi truy vấn bên dưới. */
const SEGMENT_SQL = `case
  when funnel = 'gift' then 'QUA_TET'
  when funnel = 'booking' then 'TIEC'
  when funnel = 'hr' then 'HR'
  when brand in ('NCB','NDC','NJFB') then brand
  else 'KHAC' end`;

const ADDITIVE_SQL = `
  coalesce(sum(spend), 0)::float                   as spend,
  coalesce(sum(impressions), 0)::float             as impressions,
  coalesce(sum(clicks), 0)::float                  as clicks,
  coalesce(sum(link_clicks), 0)::float             as link_clicks,
  coalesce(sum(messaging_conversations), 0)::float as messages,
  coalesce(sum(leads), 0)::float                   as leads,
  coalesce(sum(video_views), 0)::float             as video_views,
  coalesce(sum(thruplays), 0)::float               as thruplays,
  coalesce(sum(conversions), 0)::float             as conversions`;

/**
 * Quà Tết (thêm 01/12/2026, mở rộng 02/12/2026 theo luật người vận hành chốt):
 *   · TÊN CHIẾN DỊCH chứa "Quà Tết" (vd. `NEC | Engagement | Quà Tết`) → CẢ chiến dịch sang QUA_TET.
 *   · Chiến dịch khác (vd. `NEC | Messages | 2026` — Booking Tiệc) có NHÓM QUẢNG CÁO tên "Quà Tết"
 *     → chỉ phần adset đó sang QUA_TET (lấy từ `ads_adset_daily`), phần còn lại giữ mảng gốc.
 * Tên được chuẩn hoá NFC trước khi so (tên gõ kiểu tổ hợp dấu vẫn bắt được). Bắt "Quà Tết" / "QUA TET" / "quà-tết".
 */
const GIFT_PAT = 'qu[aàáảãạAÀÁẢÃẠ][[:space:]_-]*t[eêếềểễệEÊẾỀỂỄỆ]t';
const giftName = (col: string) => `normalize(coalesce(${col}, ''), NFC) ~* '${GIFT_PAT}'`;
/** Chiến dịch Quà Tết (theo tên chiến dịch). `c` = alias của dim_ads_campaign. */
const GIFT_CAMPAIGN = (c: string) => giftName(`${c}.campaign_name`);
/** Adset Quà Tết nằm trong chiến dịch KHÔNG mang tên Quà Tết (tránh trừ hai lần). */
const GIFT_ADSET = (a: string, c: string) => `${giftName(`${a}.adset_name`)} and not ${GIFT_CAMPAIGN(c)}`;

/** Mảng ở cấp CHIẾN DỊCH (truy vấn join dim): chiến dịch tên Quà Tết → QUA_TET, còn lại theo phễu / brand. */
const CAMPAIGN_SEGMENT_SQL = (c: string) => `case when ${GIFT_CAMPAIGN(c)} then 'QUA_TET' else ${SEGMENT_SQL} end`;

/** Cột cộng được của mart, theo đúng thứ tự — dùng cho bút toán chuyển mảng bên dưới. */
const SEG_COLS = `stat_date, platform, brand, funnel, spend, impressions, clicks, link_clicks,
  messaging_conversations, leads, video_views, thruplays, conversions`;
const giftAdsetRows = (sign: '-' | '', funnel: string) => `
  select a.stat_date, a.platform, coalesce(nullif(c.brand, ''), 'Không xác định'), ${funnel},
         ${sign}a.spend, ${sign}a.impressions, ${sign}a.clicks, ${sign}a.link_clicks,
         ${sign}a.messaging_conversations, ${sign}a.leads, ${sign}a.video_views, ${sign}a.thruplays, 0::numeric
    from ads_adset_daily a
    left join dim_ads_campaign c on c.platform = a.platform and c.campaign_id = a.campaign_id
   where ${GIFT_ADSET('a', 'c')}`;
/** Cùng cách dựng brand / funnel như `ads_refresh_daily_segment` để dòng âm rơi đúng mảng gốc. */
const giftCampaignRows = (sign: '-' | '', funnel: string) => `
  select f.stat_date, f.platform, coalesce(nullif(c.brand, ''), 'Không xác định'), ${funnel},
         ${sign}f.spend, ${sign}f.impressions, ${sign}f.clicks, ${sign}f.link_clicks,
         ${sign}f.messaging_conversations, ${sign}f.leads, ${sign}f.video_views, ${sign}f.thruplays, ${sign}coalesce(f.conversions, 0)
    from ads_campaign_daily f
    join dim_ads_campaign c on c.platform = f.platform and c.campaign_id = f.campaign_id
   where ${GIFT_CAMPAIGN('c')}`;

/**
 * Nguồn MẢNG của màn M5 = mart `ads_daily_segment` + bút toán chuyển Quà Tết (chiến dịch + adset):
 * dòng ÂM ở mảng gốc, dòng DƯƠNG ở funnel ảo `gift` (→ QUA_TET). Tổng không đổi.
 * Mart gốc (M4, M10 đang đọc) GIỮ NGUYÊN — tách chỉ xảy ra ở màn M5.
 */
const SEGMENT_SRC = `(
  select ${SEG_COLS} from ads_daily_segment
  union all ${giftCampaignRows('-', "coalesce(c.funnel, 'store')")}
  union all ${giftCampaignRows('', "'gift'")}
  union all ${giftAdsetRows('-', "coalesce(c.funnel, 'store')")}
  union all ${giftAdsetRows('', "'gift'")}
) seg_src`;

type Raw = Record<string, unknown>;

const additive = (r: Raw) => ({
  spend: num(r.spend),
  impressions: num(r.impressions),
  clicks: num(r.clicks),
  linkClicks: num(r.link_clicks),
  messages: num(r.messages),
  leads: num(r.leads),
  videoViews: num(r.video_views),
  thruplays: num(r.thruplays),
  conversions: num(r.conversions),
});

const EMPTY = additive({});

/**
 * Kỳ trước = cùng SỐ NGÀY, liền trước. Không lấy "tháng trước" vì tháng đang chạy
 * dở (T9 mới 27 ngày) so với tháng đủ 31 ngày là so lệch — tháng nào cũng "giảm".
 */
export function previousWindow(start: string, end: string): { start: string; end: string } {
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
  const prevEnd = shiftDays(start, -1);
  return { start: shiftDays(prevEnd, -(days - 1)), end: prevEnd };
}

/**
 * Mẫu số ĐÚNG cho chi phí trên kết quả (sửa 28/09/2026 sau khi chụp màn hình):
 *   CPTB = chi của chiến dịch MỤC TIÊU "Tin nhắn" ÷ tin nhắn của CHÍNH các chiến dịch đó
 *          — giữ nguyên định nghĩa của màn hình M5 gốc (`cpmMessage`).
 *   CPL  = chi của chiến dịch CÓ PHÁT SINH lead ÷ số lead.
 * Bản đầu chia TOÀN BỘ chi của mảng cho tin nhắn → NCB ra 214.368đ/tin, vì 16tr của NCB
 * là chiến dịch Engagement vốn không nhằm ra tin nhắn. Con số đó sai nghĩa, không sai số học.
 */
async function efficiency(sql: Sql, start: string, end: string) {
  const seg = sql.unsafe(CAMPAIGN_SEGMENT_SQL('d'));
  const gift = sql.unsafe(GIFT_ADSET('a', 'd'));
  /* Adset Quà Tết: trừ khỏi mảng gốc của chiến dịch, cộng sang QUA_TET — cùng chiến dịch, cùng mục tiêu. */
  return sql<Raw[]>`
    with b as (
      select ${seg} as segment, f.campaign_id, d.objective,
             f.spend, f.messaging_conversations as messages, f.leads
        from ads_campaign_daily f
        join dim_ads_campaign d on d.platform = f.platform and d.campaign_id = f.campaign_id
       where f.platform = 'meta' and f.stat_date between ${start}::date and ${end}::date
      union all
      select ${seg}, a.campaign_id, d.objective, -a.spend, -a.messaging_conversations, -a.leads
        from ads_adset_daily a
        join dim_ads_campaign d on d.platform = a.platform and d.campaign_id = a.campaign_id
       where a.platform = 'meta' and ${gift} and a.stat_date between ${start}::date and ${end}::date
      union all
      select 'QUA_TET', a.campaign_id, d.objective, a.spend, a.messaging_conversations, a.leads
        from ads_adset_daily a
        join dim_ads_campaign d on d.platform = a.platform and d.campaign_id = a.campaign_id
       where a.platform = 'meta' and ${gift} and a.stat_date between ${start}::date and ${end}::date
    ), c as (
      select segment, campaign_id, objective,
             sum(spend) as spend, sum(messages) as messages, sum(leads) as leads
        from b group by 1, 2, 3
    )
    select segment,
           coalesce(sum(spend)    filter (where objective = 'Tin nhắn'), 0)::float as msg_spend,
           coalesce(sum(messages) filter (where objective = 'Tin nhắn'), 0)::float as msg_messages,
           coalesce(sum(spend)    filter (where leads > 0), 0)::float            as lead_spend,
           coalesce(sum(leads), 0)::float                                        as leads
      from c group by 1`;
}

/**
 * Chi + kết quả theo MẢNG × CHIẾN DỊCH (thêm 02/12/2026) — M5 gom theo hình thức chạy.
 * Kết quả Tương tác (`post_engagement`) và Like page (`like`) chỉ có trong `raw.actions` cấp chiến dịch.
 * Adset Quà Tết: chuyển sang QUA_TET như `efficiency()`. Bảng adset không có `raw` nên phần
 * tương tác / like của adset Quà Tết chia theo TỶ LỆ CHI trong ngày (chiến dịch chạy toàn Quà Tết → đúng 100%).
 */
async function segmentCampaigns(sql: Sql, start: string, end: string) {
  const seg = sql.unsafe(CAMPAIGN_SEGMENT_SQL('d'));
  const gift = sql.unsafe(GIFT_ADSET('a', 'd'));
  return sql<Raw[]>`
    with f as (
      select f.stat_date, f.campaign_id, f.spend, f.impressions, f.link_clicks,
             f.messaging_conversations as messages, f.leads,
             coalesce(x.pe, 0) as pe, coalesce(x.pl, 0) as pl
        from ads_campaign_daily f
        left join lateral (
          select sum((a->>'value')::numeric) filter (where a->>'action_type' = 'post_engagement') as pe,
                 sum((a->>'value')::numeric) filter (where a->>'action_type' = 'like') as pl
            from jsonb_array_elements(case when jsonb_typeof(f.raw->'actions') = 'array' then f.raw->'actions' else '[]'::jsonb end) a
        ) x on true
       where f.platform = 'meta' and f.stat_date between ${start}::date and ${end}::date
    ), g as (
      select a.stat_date, a.campaign_id, sum(a.spend) as spend, sum(a.impressions) as impressions,
             sum(a.link_clicks) as link_clicks, sum(a.messaging_conversations) as messages, sum(a.leads) as leads
        from ads_adset_daily a
        join dim_ads_campaign d on d.platform = a.platform and d.campaign_id = a.campaign_id
       where a.platform = 'meta' and ${gift} and a.stat_date between ${start}::date and ${end}::date
       group by 1, 2
    ), j as (
      select f.*, coalesce(g.spend, 0) as g_spend, coalesce(g.impressions, 0) as g_impr,
             coalesce(g.link_clicks, 0) as g_lc, coalesce(g.messages, 0) as g_msg, coalesce(g.leads, 0) as g_leads,
             case when f.spend > 0 then least(coalesce(g.spend, 0) / f.spend, 1) else 0 end as g_share
        from f left join g on g.stat_date = f.stat_date and g.campaign_id = f.campaign_id
    ), u as (
      select ${seg} as segment, j.campaign_id, d.campaign_name, d.objective,
             j.spend - j.g_spend as spend, j.impressions - j.g_impr as impressions, j.link_clicks - j.g_lc as link_clicks,
             j.messages - j.g_msg as messages, j.leads - j.g_leads as leads,
             j.pe * (1 - j.g_share) as pe, j.pl * (1 - j.g_share) as pl
        from j join dim_ads_campaign d on d.platform = 'meta' and d.campaign_id = j.campaign_id
      union all
      select 'QUA_TET', j.campaign_id, d.campaign_name || ' · adset Quà Tết', d.objective,
             j.g_spend, j.g_impr, j.g_lc, j.g_msg, j.g_leads, j.pe * j.g_share, j.pl * j.g_share
        from j join dim_ads_campaign d on d.platform = 'meta' and d.campaign_id = j.campaign_id
       where j.g_spend <> 0
    )
    select segment, campaign_id, campaign_name, objective,
           coalesce(sum(spend), 0)::float as spend, coalesce(sum(impressions), 0)::float as impressions,
           coalesce(sum(link_clicks), 0)::float as link_clicks, coalesce(sum(messages), 0)::float as messages,
           coalesce(sum(leads), 0)::float as leads, coalesce(sum(pe), 0)::float as pe, coalesce(sum(pl), 0)::float as pl
      from u group by 1, 2, 3, 4
    having abs(sum(spend)) > 0.5`;
}

const scRow = (period: 'cur' | 'prev', r: Raw) => ({
  period,
  segment: String(r.segment),
  campaignId: String(r.campaign_id),
  campaignName: String(r.campaign_name ?? r.campaign_id),
  objective: String(r.objective ?? 'Khác'),
  spend: num(r.spend),
  impressions: num(r.impressions),
  linkClicks: num(r.link_clicks),
  messages: num(r.messages),
  leads: num(r.leads),
  postEngagements: num(r.pe),
  pageLikes: num(r.pl),
});

export async function dashboardExtras(sql: Sql, start: string, end: string) {
  const prev = previousWindow(start, end);
  const seg = sql.unsafe(SEGMENT_SQL);
  const add = sql.unsafe(ADDITIVE_SQL);
  const src = sql.unsafe(SEGMENT_SRC);
  const gift = sql.unsafe(GIFT_ADSET('a', 'd'));
  const giftCamp = sql.unsafe(GIFT_CAMPAIGN('c'));

  const [effCur, effPrev] = await Promise.all([efficiency(sql, start, end), efficiency(sql, prev.start, prev.end)]);
  // Thêm 02/12/2026 — chi theo hình thức chạy (M5). Lỗi ở đây không làm hỏng phần còn lại của màn hình.
  const [scCur, scPrev, adsetSync] = await Promise.all([
    segmentCampaigns(sql, start, end),
    segmentCampaigns(sql, prev.start, prev.end),
    sql<Raw[]>`select max(stat_date)::text as d from ads_adset_daily where platform = 'meta'`,
  ]).catch((error) => {
    console.error('[ads-dashboard:segmentCampaigns]', error);
    return [null, null, null] as const;
  });
  const [cur, before, daily, monthly, tiec, tiecNet, campaigns, reachRows, synced] = await Promise.all([
    sql<Raw[]>`select ${seg} as segment, ${add} from ${src}
      where platform = 'meta' and stat_date between ${start}::date and ${end}::date group by 1`,
    sql<Raw[]>`select ${seg} as segment, ${add} from ${src}
      where platform = 'meta' and stat_date between ${prev.start}::date and ${prev.end}::date group by 1`,
    sql<Raw[]>`select stat_date::text as date, ${seg} as segment, ${add} from ${src}
      where platform = 'meta' and stat_date between ${start}::date and ${end}::date group by 1, 2 order by 1`,
    // TOÀN BỘ tháng — biểu đồ ACR & kế hoạch cần lịch sử, không cắt theo kỳ đang xem.
    sql<Raw[]>`select to_char(stat_date, 'YYYY-MM') as month, ${seg} as segment, ${add}
      from ${src} where platform = 'meta' group by 1, 2 order by 1`,
    // Chi tiệc theo PAGE chạy: cho thấy dịch chuyển sang page NEC từ T7/2026.
    // M4 (Q4) cũng đọc trường này — GIỮ đọc mart gốc để số M4 không đổi.
    sql<Raw[]>`select to_char(stat_date, 'YYYY-MM') as month, brand as page, coalesce(sum(spend), 0)::float as spend
      from ads_daily_segment where platform = 'meta' and funnel = 'booking' group by 1, 2 order by 1`,
    // Bản cho M5: đã trừ adset Quà Tết (thêm 01/12/2026).
    sql<Raw[]>`select to_char(stat_date, 'YYYY-MM') as month, brand as page, coalesce(sum(spend), 0)::float as spend
      from ${src} where platform = 'meta' and funnel = 'booking' group by 1, 2 having sum(spend) <> 0 order by 1`,
    sql<Raw[]>`
      with f as (
        select f.platform, f.campaign_id, ${add}
          from ads_campaign_daily f
         where f.platform = 'meta' and f.stat_date between ${start}::date and ${end}::date
         group by 1, 2
        having sum(f.spend) > 0
      ), r as (
        select entity_id, reach, frequency from ads_period_reach
         where platform = 'meta' and level = 'campaign' and period_kind = 'month'
           and period_start = date_trunc('month', ${end}::date)::date
      ), g as (
        -- Chi adset Quà Tết của từng chiến dịch trong kỳ — chiến dịch chỉ chạy Quà Tết thì xếp mảng QUA_TET.
        select a.campaign_id, sum(a.spend)::float as gift_spend from ads_adset_daily a
          join dim_ads_campaign d on d.platform = a.platform and d.campaign_id = a.campaign_id
         where a.platform = 'meta' and ${gift} and a.stat_date between ${start}::date and ${end}::date
         group by 1
      )
      select f.*, c.campaign_name, c.brand, c.funnel, c.objective, c.mapping_locked,
             r.reach::float as month_reach, r.frequency::float as month_frequency,
             coalesce(g.gift_spend, 0) as gift_spend, coalesce(${giftCamp}, false) as gift_campaign
        from f
        left join dim_ads_campaign c on c.platform = f.platform and c.campaign_id = f.campaign_id
        left join r on r.entity_id = f.campaign_id
        left join g on g.campaign_id = f.campaign_id
       order by f.spend desc`,
    sql<Raw[]>`
      (select 'month' as kind, period_start::text as ps, period_end::text as pe,
              reach::float, impressions::float, frequency::float
         from ads_period_reach
        where platform = 'meta' and level = 'account' and period_kind = 'month'
          and period_start = date_trunc('month', ${end}::date)::date
        limit 1)
      union all
      (select 'last7d', period_start::text, period_end::text, reach::float, impressions::float, frequency::float
         from ads_period_reach
        where platform = 'meta' and level = 'account' and period_kind = 'last7d'
        order by period_start desc limit 1)`,
    sql<Raw[]>`select max(window_to)::text as d from ads_sync_run where ok and platform = 'meta'`,
  ]);

  const SEGS = ['NCB', 'NDC', 'NJFB', 'TIEC', 'QUA_TET', 'HR', 'KHAC'];
  const segments = SEGS.map(s => ({
    segment: s,
    current: cur.find(r => r.segment === s) ? additive(cur.find(r => r.segment === s)!) : EMPTY,
    previous: before.find(r => r.segment === s) ? additive(before.find(r => r.segment === s)!) : EMPTY,
  }));

  const segmentOf = (funnel: unknown, brand: unknown): string =>
    funnel === 'booking' ? 'TIEC'
      : funnel === 'hr' ? 'HR'
        : ['NCB', 'NDC', 'NJFB'].includes(String(brand)) ? String(brand) : 'KHAC';

  const reachOf = (kind: string) => {
    const r = reachRows.find(x => x.kind === kind);
    return r ? {
      periodStart: String(r.ps), periodEnd: String(r.pe),
      reach: r.reach == null ? null : num(r.reach),
      impressions: r.impressions == null ? null : num(r.impressions),
      frequency: r.frequency == null ? null : num(r.frequency),
    } : null;
  };

  return {
    google: await googleDashboard(sql, start, end, prev.start),
    previous: prev,
    segments,
    segmentDaily: daily.map(r => ({ date: String(r.date), segment: String(r.segment), ...additive(r) })),
    segmentMonthly: monthly.map(r => ({ month: String(r.month), segment: String(r.segment), ...additive(r) })),
    tiecByPage: tiec.map(r => ({ month: String(r.month), page: String(r.page), spend: num(r.spend) })),
    tiecByPageNet: tiecNet.map(r => ({ month: String(r.month), page: String(r.page), spend: num(r.spend) })),
    campaigns: campaigns.map(r => ({
      platform: String(r.platform),
      campaignId: String(r.campaign_id),
      campaignName: String(r.campaign_name ?? r.campaign_id),
      brand: String(r.brand ?? 'Không xác định'),
      // Chiến dịch mà ≥ 99,9% chi trong kỳ là adset Quà Tết (vd. `NEC | Engagement` 30/11) → QUA_TET.
      // Tên chiến dịch chứa "Quà Tết" (02/12/2026) → QUA_TET cả chiến dịch.
      segment: r.gift_campaign === true || (num(r.gift_spend) > 0 && num(r.gift_spend) >= num(r.spend) * 0.999)
        ? 'QUA_TET' : segmentOf(r.funnel, r.brand),
      giftSpend: num(r.gift_spend),
      objective: String(r.objective ?? 'Khác'),
      locked: Boolean(r.mapping_locked),
      monthReach: r.month_reach == null ? null : num(r.month_reach),
      monthFrequency: r.month_frequency == null ? null : num(r.month_frequency),
      ...additive(r),
    })),
    reach: { month: reachOf('month'), last7d: reachOf('last7d') },
    efficiency: SEGS.map(s => {
      const pick = (rows: Raw[]) => {
        const r = rows.find(x => x.segment === s) ?? {};
        return { msgSpend: num(r.msg_spend), msgMessages: num(r.msg_messages), leadSpend: num(r.lead_spend), leads: num(r.leads) };
      };
      return { segment: s, current: pick(effCur), previous: pick(effPrev) };
    }),
    syncedThrough: synced[0]?.d ? String(synced[0].d) : null,
    segmentCampaigns: scCur && scPrev ? [
      ...scCur.map(r => scRow('cur', r)),
      ...scPrev.map(r => scRow('prev', r)),
    ] : undefined,
    adsetSyncedThrough: adsetSync ? (adsetSync[0]?.d ? String(adsetSync[0].d) : null) : undefined,
  };
}
