/**
 * A1 · /api/hub/auth
 *   GET    → { authenticated, email, role, modules }   (khách: authenticated=false)
 *   POST   → đăng nhập { email, password }
 *   DELETE → đăng xuất
 */
import {
  clearLoginFailures, createSession, deleteSession, hubAuthConfigured, hubIdentity, hubSql, json,
  loginBlocked, normEmail, originSecure, ownerEmails, ownerHash, recordLoginFailure, sessionCookie,
  validMutation, verifyPassword, type HubEnv,
} from './_session.js';

const ANON = { ok: true, authenticated: false };

export async function handleHubAuth(req: Request, env: HubEnv = process.env): Promise<Response> {
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) return json(405, { ok: false, error: 'Sai phương thức' });
  if (!originSecure(req)) return json(403, { ok: false, error: 'Cần HTTPS' });

  if (req.method === 'GET') {
    // Chưa cấu hình / DB lỗi → coi như khách: Khối I vẫn xem bình thường.
    if (!hubAuthConfigured(env)) return json(200, { ...ANON, configured: false });
    try {
      const who = await hubIdentity(req, env);
      return json(200, who ? { ok: true, authenticated: true, ...who } : ANON);
    } catch (error) {
      console.error('[hub-auth]', error);
      return json(200, ANON);
    }
  }

  if (!validMutation(req)) return json(403, { ok: false, error: 'Yêu cầu không cùng nguồn gốc' });
  if (!hubAuthConfigured(env)) {
    return json(503, { ok: false, code: 'AUTH_NOT_CONFIGURED', error: 'Hệ thống đăng nhập chưa được cấu hình' });
  }

  try {
    if (req.method === 'DELETE') {
      await deleteSession(req, env);
      const response = json(200, ANON);
      response.headers.set('Set-Cookie', sessionCookie(req, null));
      return response;
    }

    if (await loginBlocked(req, env)) {
      return json(429, { ok: false, error: 'Đã nhập sai quá nhiều lần. Vui lòng đợi 15 phút.' });
    }
    let body: Record<string, unknown>;
    try { body = await req.json() as Record<string, unknown>; }
    catch { return json(400, { ok: false, error: 'Dữ liệu gửi lên không hợp lệ' }); }

    const email = normEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    const sql = await hubSql(env);

    let stored: string | null = null;
    if (ownerEmails(env).includes(email)) {
      stored = ownerHash(env);
    } else if (email) {
      const [user] = await sql<Array<{ password_hash: string }>>`
        select password_hash from hub_user where email = ${email} and active limit 1`;
      stored = user?.password_hash ?? null;
    }

    if (!stored || !await verifyPassword(password, stored)) {
      if (!stored) await verifyPassword(password, null);
      await recordLoginFailure(req, env);
      return json(401, { ok: false, error: 'Email hoặc mật khẩu không đúng' });
    }

    const cookie = await createSession(req, env, email, stored);
    await clearLoginFailures(req, env);
    await sql`update hub_user set last_login_at = now() where email = ${email}`;
    const who = await hubIdentity(new Request(req.url, { headers: { cookie: cookie.split(';')[0] } }), env);
    const response = json(200, who ? { ok: true, authenticated: true, ...who } : ANON);
    response.headers.set('Set-Cookie', cookie);
    return response;
  } catch (error) {
    console.error('[hub-auth]', error);
    return json(503, { ok: false, error: 'Không xác thực được, thử lại sau' });
  }
}
