/**
 * A1 · Tạo mật khẩu Owner cho Hub.
 *
 *   node scripts/hub-owner-hash.mjs
 *
 * Sinh 1 mật khẩu ngẫu nhiên 16 ký tự và in ra:
 *   · mật khẩu (Owner tự giữ — dùng để đăng nhập)
 *   · dòng HUB_OWNER_PASSWORD_HASH=… để dán vào .env.local và Vercel → Settings → Environment Variables
 * Chạy lại lệnh này = đổi mật khẩu Owner (mọi phiên Owner cũ tự hết hiệu lực khi đổi biến môi trường).
 */
import { randomBytes, randomInt, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
let password = '';
for (let i = 0; i < 16; i += 1) password += alphabet[randomInt(alphabet.length)];

const salt = randomBytes(24);
const hash = await scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });

process.stdout.write([
  '',
  `Mật khẩu Owner (lưu lại, không hiện lần 2):  ${password}`,
  '',
  'Dán 2 dòng sau vào .env.local và Vercel → Settings → Environment Variables:',
  'HUB_OWNER_EMAILS=email-cua-ban@highgate.vn',
  `HUB_OWNER_PASSWORD_HASH=scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`,
  '',
].join('\n'));
