/**
 * A1 · MỘT Vercel Function cho mọi endpoint /api/hub/<action> (auth · users · data).
 *
 * Gói Hobby giới hạn 12 function/deployment; repo đang dùng 10 → thêm file này là 11.
 * Handler nằm ở các file `_<action>.ts` (tiền tố `_` = Vercel không coi là function).
 */
import { json } from './_session.js';
import { handleHubAuth } from './_auth.js';
import { handleHubUsers } from './_users.js';
import { handleHubData } from './_data.js';

const ROUTES: Record<string, (req: Request) => Promise<Response>> = {
  auth: req => handleHubAuth(req, process.env),
  users: req => handleHubUsers(req, process.env),
  data: req => handleHubData(req, process.env),
};

function dispatch(req: Request): Response | Promise<Response> {
  const action = new URL(req.url).pathname.replace(/\/+$/, '').split('/').pop() ?? '';
  const route = Object.hasOwn(ROUTES, action) ? ROUTES[action] : undefined;
  return route ? route(req) : json(404, { ok: false, error: 'Không có endpoint này' });
}

export const GET = dispatch;
export const POST = dispatch;
export const DELETE = dispatch;
