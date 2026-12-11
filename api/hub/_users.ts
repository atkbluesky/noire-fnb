/**
 * A1 · /api/hub/users — chỉ Owner.
 *   GET  → danh sách người xem
 *   POST → { op: 'create' | 'reset' | 'disable' | 'enable' | 'delete' | 'modules', email, modules? }
 *          modules = mã các cổng được tích (m0…m11, r1). Lưu kèm HUB_GATE_MARKER (xem _session.ts).
 *          create / reset trả về `password` — hiện ĐÚNG 1 LẦN, server chỉ lưu bản băm.
 */
import {
  effectiveGates, generatePassword, hashPassword, HUB_GATE_MARKER, HUB_GATES, hubIdentity, hubSql, json,
  normEmail, originSecure, ownerEmails, revokeSessions, validEmail, validMutation, type HubEnv,
} from './_session.js';

/** Chỉ giữ mã cổng hợp lệ, theo thứ tự HUB_GATES, kèm dấu "đã lưu theo cổng". Không gửi = không cổng nào. */
const cleanModules = (value: unknown): string[] => {
  const picked = Array.isArray(value) ? value.filter((m): m is string => typeof m === 'string') : [];
  return [HUB_GATE_MARKER, ...HUB_GATES.filter(g => picked.includes(g))];
};

export async function handleHubUsers(req: Request, env: HubEnv = process.env): Promise<Response> {
  if (!['GET', 'POST'].includes(req.method)) return json(405, { ok: false, error: 'Sai phương thức' });
  if (!originSecure(req)) return json(403, { ok: false, error: 'Cần HTTPS' });
  if (req.method === 'POST' && !validMutation(req)) return json(403, { ok: false, error: 'Yêu cầu không cùng nguồn gốc' });

  try {
    const who = await hubIdentity(req, env);
    if (who?.role !== 'owner') return json(403, { ok: false, error: 'Chỉ Owner được quản lý quyền' });
    const sql = await hubSql(env);

    if (req.method === 'GET') {
      const users = await sql<Array<Record<string, unknown>>>`
        select u.email, u.modules, u.active, u.created_at, u.password_set_at, u.last_login_at,
          (select count(*)::int from hub_session s where s.email = u.email and s.expires_at > now()) as sessions
        from hub_user u order by u.created_at desc`;
      for (const u of users) u.modules = effectiveGates(u.modules as string[] | null);
      return json(200, { ok: true, owners: ownerEmails(env), modules: HUB_GATES, users });
    }

    let body: Record<string, unknown>;
    try { body = await req.json() as Record<string, unknown>; }
    catch { return json(400, { ok: false, error: 'Dữ liệu gửi lên không hợp lệ' }); }
    const op = typeof body.op === 'string' ? body.op : '';
    const email = normEmail(body.email);
    if (!validEmail(email)) return json(400, { ok: false, error: 'Email không hợp lệ' });
    if (ownerEmails(env).includes(email)) {
      return json(400, { ok: false, error: 'Đây là email Owner (khai trong biến môi trường), không sửa ở đây' });
    }

    const [existing] = await sql<Array<{ email: string }>>`select email from hub_user where email = ${email}`;

    switch (op) {
      case 'create': {
        if (existing) return json(409, { ok: false, error: 'Email này đã có. Dùng "Cấp lại mật khẩu" nếu cần.' });
        const password = generatePassword();
        await sql`insert into hub_user (email, password_hash, modules)
          values (${email}, ${await hashPassword(password)}, ${cleanModules(body.modules)})`;
        return json(200, { ok: true, email, password });
      }
      case 'reset': {
        if (!existing) return json(404, { ok: false, error: 'Không có email này' });
        const password = generatePassword();
        await sql`update hub_user set password_hash = ${await hashPassword(password)}, password_set_at = now()
          where email = ${email}`;
        await revokeSessions(env, email);
        return json(200, { ok: true, email, password });
      }
      case 'disable':
      case 'enable': {
        if (!existing) return json(404, { ok: false, error: 'Không có email này' });
        await sql`update hub_user set active = ${op === 'enable'} where email = ${email}`;
        if (op === 'disable') await revokeSessions(env, email);
        return json(200, { ok: true, email });
      }
      case 'modules': {
        if (!existing) return json(404, { ok: false, error: 'Không có email này' });
        await sql`update hub_user set modules = ${cleanModules(body.modules)} where email = ${email}`;
        // Phiên đang mở đọc quyền mới ngay ở lần gọi kế tiếp (hubIdentity đọc modules mỗi lần) —
        // người đó chỉ cần tải lại trang, không phải đăng nhập lại.
        return json(200, { ok: true, email });
      }
      case 'delete': {
        await sql`delete from hub_user where email = ${email}`;
        await revokeSessions(env, email);
        return json(200, { ok: true, email });
      }
      default:
        return json(400, { ok: false, error: 'Thao tác không hợp lệ' });
    }
  } catch (error) {
    console.error('[hub-users]', error);
    return json(503, { ok: false, error: 'Không xử lý được, thử lại sau' });
  }
}
