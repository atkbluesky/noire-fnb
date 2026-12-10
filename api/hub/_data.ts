/**
 * A1 · /api/hub/data?part=biz|core|campaign — dữ liệu của Hub, chỉ trả cho người đã đăng nhập.
 *
 * Các file vẫn do build sinh ra ở `src/data/` như cũ (scripts/build-data.mjs, build-reservation,
 * build-budget-q4 — KHÔNG đổi). Điểm khác: frontend không còn `import` tĩnh các file này, nên
 * chúng không nằm trong bundle JS công khai. Vercel đóng các file vào function qua `includeFiles`
 * trong vercel.json; local thì vite.config.ts gắn cùng handler này.
 *
 *   biz      = Khối I (M0–M3): data.json (trừ PRIVATE_HUB_KEYS) + daily.json + product.json
 *              + capacity.json — MỌI tài khoản đã đăng nhập (khách không xem được gì).
 *   core     = data_mkt.json + các trường Marketing của data.json (PRIVATE_HUB_KEYS)
 *              + reservation.json (M11) + budget_q4.json (M4) — cần quyền `mkt`
 *   campaign = campaign.json (cụm M7 — ~2 MB nên tách riêng, chỉ tải khi mở M7)
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { hubAllows, hubIdentity, json, type HubEnv } from './_session.js';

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

type Part = 'biz' | 'core' | 'campaign';
const PARTS: readonly Part[] = ['biz', 'core', 'campaign'];
const DATA_DIR = path.join(process.cwd(), 'src', 'data');
const cache = new Map<Part, { body: string; gz: Buffer }>();

const readJson = async (file: string): Promise<unknown> => {
  try { return JSON.parse(await readFile(path.join(DATA_DIR, file), 'utf8')); }
  catch { return null; }
};

async function build(part: Part): Promise<{ body: string; gz: Buffer }> {
  const hit = cache.get(part);
  if (hit && process.env.NODE_ENV === 'production') return hit;
  let payload: Record<string, unknown>;
  if (part === 'campaign') {
    payload = { campaign: await readJson('campaign.json') };
  } else if (part === 'biz') {
    const hub = (await readJson('data.json') ?? {}) as Record<string, unknown>;
    for (const key of PRIVATE_HUB_KEYS) delete hub[key];
    payload = {
      hub,
      daily: await readJson('daily.json'),
      product: await readJson('product.json'),
      capacity: await readJson('capacity.json'),
    };
  } else {
    const hub = (await readJson('data.json') ?? {}) as Record<string, unknown>;
    payload = {
      mkt: await readJson('data_mkt.json'),
      hub: Object.fromEntries(PRIVATE_HUB_KEYS.filter(k => k in hub).map(k => [k, hub[k]])),
      reservation: await readJson('reservation.json'),
      budget_q4: await readJson('budget_q4.json'),
    };
  }
  const body = JSON.stringify({ ok: true, part, ...payload });
  const out = { body, gz: gzipSync(body) };
  cache.set(part, out);
  return out;
}

/** Khối I: chỉ cần đăng nhập (mọi vai trò). Lỗi DB → false (đóng cửa an toàn). */
async function signedIn(req: Request, env: HubEnv): Promise<boolean> {
  try {
    return Boolean(await hubIdentity(req, env));
  } catch (error) {
    console.error('[hub-data]', error);
    return false;
  }
}

export async function handleHubData(req: Request, env: HubEnv = process.env): Promise<Response> {
  if (req.method !== 'GET') return json(405, { ok: false, error: 'Chỉ nhận GET' });
  const part = (new URL(req.url).searchParams.get('part') ?? 'core') as Part;
  if (!PARTS.includes(part)) return json(400, { ok: false, error: 'part không hợp lệ' });
  const allowed = part === 'biz' ? await signedIn(req, env) : await hubAllows(req, env, 'mkt');
  if (!allowed) return json(403, { ok: false, error: 'Không có quyền xem' });

  const { body, gz } = await build(part);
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
