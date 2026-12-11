/**
 * A1 · /api/hub/data?part=biz|core|campaign — dữ liệu của Hub, chỉ trả cho người đã đăng nhập,
 * và từ 12/2026 CẮT THEO CỔNG: mỗi trường số chỉ được gửi cho người được tích cổng cần trường đó.
 *
 * Các file vẫn do build sinh ra ở `src/data/` như cũ (scripts/build-data.mjs, build-reservation,
 * build-budget-q4 — KHÔNG đổi). Frontend không `import` tĩnh các file này, nên chúng không nằm trong
 * bundle JS công khai. Vercel đóng các file vào function qua `includeFiles` trong vercel.json; local
 * thì vite.config.ts gắn cùng handler này.
 *
 *   biz      = data.json (trừ PRIVATE_HUB_KEYS) + daily.json + product.json + capacity.json
 *              — cần ít nhất 1 cổng bất kỳ (thanh lọc tháng / cửa hàng đọc HUB_DATA ở mọi màn).
 *   core     = data_mkt.json + các trường Marketing của data.json (PRIVATE_HUB_KEYS)
 *              + reservation.json (M11) + budget_q4.json (M4, M5) — cần ít nhất 1 cổng Khối II / III.
 *   campaign = campaign.json (cụm M7 — ~2 MB nên tách riêng) — cần cổng M7.
 *
 * Trong mỗi gói, trường nào người gọi không có cổng cần nó thì bị thay bằng giá trị RỖNG cùng kiểu
 * ([] / {} / null) — không lộ số, mà khung chung (thanh lọc, Sidebar) đọc vào không bị vỡ.
 * Bảng "trường → cổng" ở dưới được rà từ code các màn (docs/modules/A1_Phan_quyen.md §2.1).
 * THÊM TRƯỜNG MỚI vào data.json / data_mkt.json thì PHẢI khai ở đây — chưa khai = chỉ Owner nhận.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { HUB_GATES, hasModule, hubIdentity, json, type HubEnv, type HubIdentity, type HubModule } from './_session.js';

/**
 * Trường Marketing nằm ké trong data.json. vite.config.ts (plugin noire-hub-private) đọc CÙNG danh
 * sách này để gỡ chúng khỏi data.json khi đóng bundle — thêm trường Marketing mới vào data.json
 * thì thêm tên vào đây.
 */
export const PRIVATE_HUB_KEYS = [
  'nature_meta', 'nature', 'promo_month', 'campaigns',
  'booking', 'booking_ads', 'booking_page', 'booking_meta', 'booking_stat',
] as const;

/** File chỉ server được đọc. Frontend import tĩnh một file trong đây → build báo lỗi. */
export const PRIVATE_DATA_FILES = [
  'data_mkt.json', 'campaign.json', 'reservation.json', 'budget_q4.json',
  // Khối I — khoá từ 12/2026: khách chưa đăng nhập không còn xem được M0–M3.
  'data.json', 'daily.json', 'product.json', 'capacity.json',
] as const;

/** 'any' = mọi người đã được vào gói (khung chung) · mảng = cần ít nhất 1 cổng trong đó · 'owner' = chỉ Owner. */
type Need = 'any' | 'owner' | readonly string[];

/* Cổng con đi theo cổng mẹ: M6.2 → m6, M7.1 / M7.2 → m7, M8.1 → m8. D1 / D2 chỉ Owner. */

/** data.json — trường → cổng. Các màn dùng tổng doanh thu của thanh lọc (aggByMonth / periodAgg:
 *  M0, M1, M7, M9, R1) cần store_month + target. */
export const HUB_KEY_GATES: Record<string, Need> = {
  // Khung chung: FilterContext / FilterBar / Sidebar / TopHeader đọc ở mọi màn. Không có số doanh thu.
  meta: 'any', qa: 'any', stores: 'any', core7: 'any', days: 'any', coverage: 'any', filter_level: 'any',
  store_month: ['m0', 'm1', 'm3', 'm5', 'm6', 'm7', 'm9', 'r1'],
  target: ['m0', 'm1', 'm7', 'm9', 'r1'],
  identify: ['m0', 'm6', 'r1'],
  cogs_flags: ['m2'],
  cogs_cov: ['m2'],
  bom_stat: ['m2', 'r1'],
  product_stat: ['r1'],
  // Trường Marketing (PRIVATE_HUB_KEYS) — đi trong gói core.
  nature_meta: ['m7'],
  nature: ['m7', 'r1'],
  promo_month: ['m7'],
  booking: ['m10'], booking_ads: ['m10'], booking_page: ['m10'], booking_meta: ['m10'], booking_stat: ['m10'],
  // Không màn nào đọc (hoặc chỉ D1) — chỉ Owner: recon, daypart, channel, staff, zone, dwell, group…
};

/** data_mkt.json — trường → cổng. */
export const MKT_KEY_GATES: Record<string, Need> = {
  meta: 'any', qa: 'any',
  ads_month: ['m4', 'm5', 'm10'],
  ads_brand: ['m5'],
  gads: ['m5', 'r1'],
  gads_month: ['m4'],
  gads_stat: ['r1'],
  gads_channel: ['m5'],
  gads_kw: ['m5'],
  budget: ['m4', 'm5', 'r1'],
  voucher_month: ['m8'], voucher_stat: ['m8'],
  voucher_join: ['r1'],
  oa_daily: ['m8'], oa_demo: ['m8'], oa_follower: ['m8'],
  member_month: ['m8'],
  crm_month: ['m8'], crm_store: ['m8'], crm_snapshot: ['m8'], crm_dist: ['m8'], crm_rank: ['m8'], crm_target: ['m8'],
  partner_meta: ['m7', 'm9'], partners: ['m7', 'm9'], partner_fact: ['m7', 'm9'],
  partner_voucher: ['m9'], partner_campaigns: ['m9'], partner_plan: ['m9'],
  social: ['m6'],
  // system (D2), ads_campaign, ads_objective, gads_kw_stat, voucher_prog, pre_q3… — chỉ Owner.
};

/** File riêng / cả file → cổng. */
export const FILE_GATES: Record<'daily' | 'product' | 'capacity' | 'reservation' | 'budget_q4', Need> = {
  daily: ['m1', 'm3', 'r1'],
  product: ['m2'],
  capacity: ['m3'],
  reservation: ['m11'],
  budget_q4: ['m4', 'm5'],
};

type Part = 'biz' | 'core' | 'campaign';
const PARTS: readonly Part[] = ['biz', 'core', 'campaign'];
const DATA_DIR = path.join(process.cwd(), 'src', 'data');

/** Gói nào cần quyền gì (bất kỳ một trong các cổng). */
const PART_NEEDS: Record<Part, HubModule | readonly HubModule[]> = {
  biz: HUB_GATES,
  core: 'mkt',
  campaign: 'm7',
};

const allows = (who: HubIdentity, need: Need | undefined): boolean => {
  if (who.role === 'owner') return true;
  if (!need || need === 'owner') return false;
  if (need === 'any') return true;
  return hasModule(who, need);
};

/** Rỗng cùng kiểu — để code khung đọc `.forEach` / `.length` / `[k]` không vỡ. */
const empty = (value: unknown): unknown =>
  Array.isArray(value) ? [] : value && typeof value === 'object' ? {} : null;

const pick = (who: HubIdentity, data: unknown, gates: Record<string, Need>, only?: readonly string[]) => {
  const src = (data ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(src)) {
    if (only && !only.includes(key)) continue;
    out[key] = allows(who, gates[key]) ? value : empty(value);
  }
  return out;
};

/* File gốc đọc 1 lần mỗi instance (production); payload thì cắt theo từng tổ hợp quyền. */
const fileCache = new Map<string, unknown>();
const readJson = async (file: string): Promise<unknown> => {
  if (process.env.NODE_ENV === 'production' && fileCache.has(file)) return fileCache.get(file);
  let value: unknown = null;
  try { value = JSON.parse(await readFile(path.join(DATA_DIR, file), 'utf8')); } catch { value = null; }
  fileCache.set(file, value);
  return value;
};
const outCache = new Map<string, { body: string; gz: Buffer }>();

/** Xuất ra để kiểm thử (scripts ngoài) — handler bên dưới là lối gọi thật. */
export async function buildHubPart(part: Part, who: HubIdentity): Promise<{ body: string; gz: Buffer }> {
  const key = `${part}|${who.role === 'owner' ? '*' : [...who.modules].sort().join(',')}`;
  const hit = outCache.get(key);
  if (hit && process.env.NODE_ENV === 'production') return hit;

  let payload: Record<string, unknown>;
  if (part === 'campaign') {
    payload = { campaign: await readJson('campaign.json') };
  } else if (part === 'biz') {
    const hubKeys = Object.keys((await readJson('data.json') ?? {}) as object)
      .filter(k => !(PRIVATE_HUB_KEYS as readonly string[]).includes(k));
    payload = {
      hub: pick(who, await readJson('data.json'), HUB_KEY_GATES, hubKeys),
      daily: allows(who, FILE_GATES.daily) ? await readJson('daily.json') : null,
      product: allows(who, FILE_GATES.product) ? await readJson('product.json') : null,
      capacity: allows(who, FILE_GATES.capacity) ? await readJson('capacity.json') : null,
    };
  } else {
    payload = {
      mkt: pick(who, await readJson('data_mkt.json'), MKT_KEY_GATES),
      hub: pick(who, await readJson('data.json'), HUB_KEY_GATES, PRIVATE_HUB_KEYS),
      reservation: allows(who, FILE_GATES.reservation) ? await readJson('reservation.json') : null,
      budget_q4: allows(who, FILE_GATES.budget_q4) ? await readJson('budget_q4.json') : null,
    };
  }
  const body = JSON.stringify({ ok: true, part, ...payload });
  const out = { body, gz: gzipSync(body) };
  if (outCache.size > 64) outCache.clear();
  outCache.set(key, out);
  return out;
}

export async function handleHubData(req: Request, env: HubEnv = process.env): Promise<Response> {
  if (req.method !== 'GET') return json(405, { ok: false, error: 'Chỉ nhận GET' });
  const part = (new URL(req.url).searchParams.get('part') ?? 'core') as Part;
  if (!PARTS.includes(part)) return json(400, { ok: false, error: 'part không hợp lệ' });

  let who: HubIdentity | null = null;
  try { who = await hubIdentity(req, env); } catch (error) { console.error('[hub-data]', error); } // lỗi DB → đóng cửa
  if (!who || !hasModule(who, PART_NEEDS[part])) return json(403, { ok: false, error: 'Không có quyền xem' });

  const { body, gz } = await buildHubPart(part, who);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    Vary: 'Cookie, Accept-Encoding',
  };
  if (/\bgzip\b/.test(req.headers.get('accept-encoding') ?? '')) {
    return new Response(new Uint8Array(gz), { status: 200, headers: { ...headers, 'Content-Encoding': 'gzip' } });
  }
  return new Response(body, { status: 200, headers });
}
