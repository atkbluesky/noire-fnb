/**
 * A1 · Phân quyền xem Hub — hạ tầng phiên đăng nhập.
 *
 * Mô hình (docs/modules/A1_Phan_quyen.md):
 *   · Quyền theo CỔNG (từ 12/2026): Owner tích ở A1 từng cổng M0…M11, R1 cho mỗi email.
 *     Cổng con đi theo cổng mẹ (M6.2→M6, M7.1/M7.2→M7, M8.1→M8). `mkt` = có ít nhất 1 cổng
 *     Khối II / III (dùng cho gói số `core`, D1/D2). Khách chưa đăng nhập không xem được gì.
 *   · Owner khai trong env: HUB_OWNER_EMAILS (1 hoặc nhiều, cách nhau dấu phẩy) +
 *     HUB_OWNER_PASSWORD_HASH (tạo bằng `node scripts/hub-owner-hash.mjs`). Owner không nằm
 *     trong DB nên không bao giờ bị khoá nhầm; Owner có mọi quyền và quản lý được trang A1.
 *   · Người xem do Owner tạo ở A1: bảng hub_user, mật khẩu ngẫu nhiên hiện 1 lần, chỉ lưu scrypt.
 *   · Phiên lưu ở hub_session (cookie HttpOnly, SameSite=Strict). Mỗi phiên ghi kèm dấu của
 *     mật khẩu lúc đăng nhập → cấp lại mật khẩu / khoá / xoá là phiên cũ hết hiệu lực ngay.
 */
import { createHash, randomBytes, randomInt, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { getSql, json, type Sql } from '../zalo/_shared.js';

export { getSql, json };

export interface HubEnv extends NodeJS.ProcessEnv {
  DATABASE_URL?: string;
  HUB_OWNER_EMAILS?: string;
  HUB_OWNER_PASSWORD_HASH?: string;
}

/** Các cổng phân quyền được — PHẢI khớp HUB_GATE_GROUPS ở src/data/private.ts. */
export const HUB_BIZ_GATES = ['m0', 'm1', 'm2', 'm3'] as const;
export const HUB_MKT_GATES = ['m4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10', 'm11', 'r1'] as const;
export const HUB_GATES: readonly string[] = [...HUB_BIZ_GATES, ...HUB_MKT_GATES];
/** Giữ tên cũ cho nơi khác import: danh sách giá trị hợp lệ của cột hub_user.modules. */
export const HUB_MODULES = HUB_GATES;
/** `mkt` = có ít nhất 1 cổng Khối II / III; còn lại là mã cổng (m0…m11, r1). */
export type HubModule = 'mkt' | string;

/**
 * Dấu đánh dấu hàng đã lưu theo cổng. Hàng cũ (trước 12/2026) chỉ có `{mkt}` hoặc `{}` — không có dấu
 * này thì đọc theo nghĩa cũ để AI ĐANG XEM GÌ VẪN XEM ĐÚNG VẬY: mọi tài khoản thấy M0–M3, có `mkt`
 * thấy thêm M4–M11 + R1. Owner lưu lại ở A1 là hàng được ghi theo cổng (kèm dấu).
 */
export const HUB_GATE_MARKER = 'gates:v2';

export function effectiveGates(modules: readonly string[] | null | undefined): string[] {
  const list = modules ?? [];
  if (list.includes(HUB_GATE_MARKER) || list.some(m => HUB_GATES.includes(m))) {
    return HUB_GATES.filter(g => list.includes(g));
  }
  return [...HUB_BIZ_GATES, ...(list.includes('mkt') ? HUB_MKT_GATES : [])];
}

export interface HubIdentity {
  email: string;
  role: 'owner' | 'viewer';
  /** Mã các cổng được xem (đã quy đổi từ hàng cũ nếu cần). Owner: mọi cổng. */
  modules: string[];
}

const SESSION_SECONDS = 7 * 24 * 60 * 60;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const SCRYPT_OPTIONS = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
export const normEmail = (value: unknown): string =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';
export const validEmail = (email: string): boolean =>
  email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export const ownerEmails = (env: HubEnv): string[] =>
  (env.HUB_OWNER_EMAILS ?? '').split(',').map(normEmail).filter(validEmail);

const validHash = (value: string | undefined): string | null => {
  const parts = (value ?? '').trim().split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return null;
  if (Buffer.from(parts[1], 'base64url').length < 16 || Buffer.from(parts[2], 'base64url').length !== 64) return null;
  return parts.join('$');
};

export const ownerHash = (env: HubEnv): string | null => validHash(env.HUB_OWNER_PASSWORD_HASH);

export const hubAuthConfigured = (env: HubEnv): boolean =>
  Boolean(env.DATABASE_URL?.trim() && ownerEmails(env).length && ownerHash(env));

/* ─── Mật khẩu ─────────────────────────────────────────────────────────── */

const derive = (password: string, salt: Buffer, length: number) =>
  new Promise<Buffer>((resolve, reject) => {
    scryptCallback(password, salt, length, SCRYPT_OPTIONS, (error, out) => (error ? reject(error) : resolve(out)));
  });

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(24);
  const digest = await derive(password, salt, 64);
  return `scrypt$${salt.toString('base64url')}$${digest.toString('base64url')}`;
}

/** Băm giả có cùng chi phí — email không tồn tại vẫn tốn thời gian như thật (chống dò email). */
const DUMMY_HASH = `scrypt$${randomBytes(24).toString('base64url')}$${randomBytes(64).toString('base64url')}`;

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const hash = validHash(stored ?? '') ?? DUMMY_HASH;
  if (password.length < 8 || password.length > 256) {
    await derive('x'.repeat(16), Buffer.alloc(16), 64);
    return false;
  }
  const [, salt, digest] = hash.split('$');
  const expected = Buffer.from(digest, 'base64url');
  const actual = await derive(password, Buffer.from(salt, 'base64url'), expected.length);
  return timingSafeEqual(actual, expected) && hash !== DUMMY_HASH;
}

/** 14 ký tự, bỏ các ký tự dễ nhầm (0/O, 1/l/I) — Owner đọc/gửi qua chat không bị gõ sai. */
export function generatePassword(length = 14): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[randomInt(alphabet.length)];
  return out;
}

/* ─── Bảng ─────────────────────────────────────────────────────────────── */

let schemaReady: Promise<void> | undefined;

/** Giống hệt database/migrations/007_hub_auth.sql — chạy 1 lần mỗi instance. */
export function ensureHubSchema(sql: Sql): Promise<void> {
  schemaReady ??= (async () => {
    await sql`create table if not exists hub_user (
      email text primary key,
      password_hash text not null,
      modules text[] not null default '{mkt}',
      active boolean not null default true,
      created_at timestamptz not null default now(),
      password_set_at timestamptz not null default now(),
      last_login_at timestamptz)`;
    await sql`create table if not exists hub_session (
      token_hash text primary key,
      email text not null,
      credential_tag text not null,
      created_at timestamptz not null default now(),
      expires_at timestamptz not null)`;
    await sql`create index if not exists hub_session_email on hub_session (email)`;
    await sql`create index if not exists hub_session_expires on hub_session (expires_at)`;
    await sql`create table if not exists hub_auth_attempt (
      client_key text primary key,
      attempts integer not null default 0,
      window_start timestamptz not null default now(),
      blocked_until timestamptz)`;
  })().catch(error => { schemaReady = undefined; throw error; });
  return schemaReady;
}

export async function hubSql(env: HubEnv): Promise<Sql> {
  const sql = getSql(env);
  await ensureHubSchema(sql);
  return sql;
}

/* ─── Cookie & nguồn gốc ───────────────────────────────────────────────── */

export function originSecure(req: Request): boolean {
  const url = new URL(req.url);
  return url.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

const cookieName = (req: Request) =>
  new URL(req.url).protocol === 'https:' ? '__Host-noire-hub' : 'noire-hub-local';

function cookieToken(req: Request): string | null {
  const name = cookieName(req);
  const pair = (req.headers.get('cookie') ?? '').split(';').map(x => x.trim()).find(x => x.startsWith(`${name}=`));
  const token = pair?.slice(name.length + 1) ?? '';
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export function sessionCookie(req: Request, token: string | null): string {
  const secure = new URL(req.url).protocol === 'https:';
  return `${cookieName(req)}=${token ?? ''}; Path=/; HttpOnly; SameSite=Strict; ${secure ? 'Secure; ' : ''}Max-Age=${token ? SESSION_SECONDS : 0}`;
}

/** Chặn CSRF cho mọi lệnh ghi: cùng origin + header riêng mà form ngoài không gửi được. */
export function validMutation(req: Request): boolean {
  const origin = req.headers.get('origin');
  const fetchSite = req.headers.get('sec-fetch-site');
  return origin === new URL(req.url).origin
    && (!fetchSite || fetchSite === 'same-origin')
    && req.headers.get('x-hub-action') === '1';
}

/* ─── Phiên ────────────────────────────────────────────────────────────── */

/** Tra người đang đăng nhập. null = khách (chưa đăng nhập, phiên hết hạn, bị khoá, đổi mật khẩu). */
export async function hubIdentity(req: Request, env: HubEnv): Promise<HubIdentity | null> {
  if (!originSecure(req) || !hubAuthConfigured(env)) return null;
  const token = cookieToken(req);
  if (!token) return null;
  // MỘT truy vấn (phiên + người dùng) — hàm này chạy trước mọi API Khối II nên giữ thật nhẹ:
  // không chạy ensureHubSchema ở đây (bảng được tạo lúc đăng nhập); chưa có bảng = chưa ai đăng nhập.
  let rows: Array<{ email: string; credential_tag: string; password_hash: string | null; modules: string[] | null }>;
  try {
    rows = await getSql(env)`
      select s.email, s.credential_tag, u.password_hash, u.modules
      from hub_session s left join hub_user u on u.email = s.email and u.active
      where s.token_hash = ${sha256(token)} and s.expires_at > now() limit 1`;
  } catch (error) {
    if ((error as { code?: string }).code === '42P01') return null; // bảng chưa tồn tại
    throw error;
  }
  const [row] = rows;
  if (!row) return null;

  if (ownerEmails(env).includes(row.email)) {
    return row.credential_tag === sha256(ownerHash(env) ?? '')
      ? { email: row.email, role: 'owner', modules: [...HUB_GATES] }
      : null;
  }
  if (!row.password_hash || row.credential_tag !== sha256(row.password_hash)) return null;
  return { email: row.email, role: 'viewer', modules: effectiveGates(row.modules) };
}

/** true khi người dùng xem được ÍT NHẤT MỘT trong các cổng `module` (`mkt` = bất kỳ cổng Khối II / III). */
export function hasModule(who: HubIdentity | null, module: HubModule | readonly HubModule[]): boolean {
  if (!who) return false;
  if (who.role === 'owner') return true;
  const wanted = (Array.isArray(module) ? module : [module]) as string[];
  return wanted.some(m => (m === 'mkt'
    ? HUB_MKT_GATES.some(g => who.modules.includes(g))
    : who.modules.includes(m)));
}

/**
 * Dùng cho API khác (M4/M5 /api/ads/performance, M8.1 /api/zalo/performance): true khi người gọi
 * xem được ít nhất một cổng trong `module`. Lỗi DB → false (đóng cửa an toàn).
 */
export async function hubAllows(req: Request, env: HubEnv, module: HubModule | readonly HubModule[] = 'mkt'): Promise<boolean> {
  try {
    return hasModule(await hubIdentity(req, env), module);
  } catch (error) {
    console.error('[hub-auth]', error);
    return false;
  }
}

export async function createSession(req: Request, env: HubEnv, email: string, passwordHash: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const sql = await hubSql(env);
  await deleteSession(req, env);
  await sql`delete from hub_session where expires_at <= now()`;
  await sql`insert into hub_session (token_hash, email, credential_tag, expires_at)
    values (${sha256(token)}, ${email}, ${sha256(passwordHash)}, now() + (${SESSION_SECONDS} * interval '1 second'))`;
  return sessionCookie(req, token);
}

export async function deleteSession(req: Request, env: HubEnv): Promise<void> {
  const token = cookieToken(req);
  if (token) await (await hubSql(env))`delete from hub_session where token_hash = ${sha256(token)}`;
}

export async function revokeSessions(env: HubEnv, email: string): Promise<void> {
  await (await hubSql(env))`delete from hub_session where email = ${email}`;
}

/* ─── Giới hạn thử sai: 5 lần / 15 phút / địa chỉ IP ───────────────────── */

function clientKey(req: Request): string {
  const address = req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  return sha256(`hub-login|${address}`);
}

export async function loginBlocked(req: Request, env: HubEnv): Promise<boolean> {
  const rows = await (await hubSql(env))<Array<{ blocked_until: Date | null }>>`
    select blocked_until from hub_auth_attempt where client_key = ${clientKey(req)}`;
  return Boolean(rows[0]?.blocked_until && new Date(rows[0].blocked_until).getTime() > Date.now());
}

export async function recordLoginFailure(req: Request, env: HubEnv): Promise<void> {
  const key = clientKey(req);
  const sql = await hubSql(env);
  await sql.begin(async tx => {
    await tx`insert into hub_auth_attempt (client_key) values (${key}) on conflict do nothing`;
    const [row] = await tx<[{ attempts: number; window_start: Date }]>`
      select attempts, window_start from hub_auth_attempt where client_key = ${key} for update`;
    const within = Date.now() - new Date(row.window_start).getTime() < ATTEMPT_WINDOW_MS;
    const attempts = within ? row.attempts + 1 : 1;
    await tx`update hub_auth_attempt set attempts = ${attempts},
      window_start = ${within ? row.window_start : new Date()},
      blocked_until = ${attempts >= MAX_ATTEMPTS ? new Date(Date.now() + ATTEMPT_WINDOW_MS) : null}
      where client_key = ${key}`;
  });
}

export async function clearLoginFailures(req: Request, env: HubEnv): Promise<void> {
  await (await hubSql(env))`delete from hub_auth_attempt where client_key = ${clientKey(req)}`;
}
