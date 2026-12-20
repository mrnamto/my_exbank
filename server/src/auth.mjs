import crypto from 'node:crypto';
import { db, audit } from './db.mjs';
import { config } from './config.mjs';

export const ROLES = { admin: 'Quản trị', totruong: 'Tổ trưởng (duyệt nhãn)', giaovien: 'Giáo viên' };
const COOKIE = 'emb_sid';

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}
export function verifyPassword(pw, stored) {
  const [alg, saltHex, keyHex] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const key = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  return crypto.timingSafeEqual(key, Buffer.from(keyHex, 'hex'));
}

export function createUser({ username, name, password, role = 'giaovien' }) {
  if (!/^[a-z0-9._-]{3,32}$/i.test(username || '')) throw httpError(400, 'Tên đăng nhập 3-32 ký tự: chữ, số, . _ -');
  if (!password || password.length < 6) throw httpError(400, 'Mật khẩu tối thiểu 6 ký tự');
  if (!ROLES[role]) throw httpError(400, 'Vai trò không hợp lệ');
  const r = db.prepare('INSERT INTO users (username, name, pass_hash, role) VALUES (?, ?, ?, ?)')
    .run(username.toLowerCase(), name || username, hashPassword(password), role);
  return Number(r.lastInsertRowid);
}

/** Lần chạy đầu: tạo tài khoản quản trị (ADMIN_USER / ADMIN_PASSWORD hoặc mật khẩu ngẫu nhiên in ra log). */
export function ensureAdmin() {
  const n = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  if (n) return;
  const username = process.env.ADMIN_USER || 'admin';
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('base64url');
  createUser({ username, name: 'Quản trị', password, role: 'admin' });
  console.log(`\n*** Đã tạo tài khoản quản trị: ${username} / ${password}  (đổi mật khẩu sau khi đăng nhập) ***\n`);
}

export function httpError(status, message) { return Object.assign(new Error(message), { status }); }

function parseCookies(h = '') {
  return Object.fromEntries(h.split(';').map((p) => p.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}

export function login(req, res) {
  const { username, password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username || '').toLowerCase());
  if (!u || !u.active || !verifyPassword(String(password || ''), u.pass_hash)) throw httpError(401, 'Sai tên đăng nhập hoặc mật khẩu');
  const token = crypto.randomBytes(32).toString('base64url');
  const exp = Date.now() + config.sessionDays * 864e5;
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, u.id, exp);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.secureCookie, maxAge: config.sessionDays * 864e5, path: '/' });
  audit(u.id, 'login');
  return publicUser(u);
}

export function logout(req, res) {
  const t = parseCookies(req.headers.cookie)[COOKIE];
  if (t) db.prepare('DELETE FROM sessions WHERE token = ?').run(t);
  res.clearCookie(COOKIE, { path: '/' });
}

export function publicUser(u) { return { id: u.id, username: u.username, name: u.name, role: u.role, active: !!u.active }; }

/** Middleware: gắn req.user nếu có phiên hợp lệ. */
export function sessionMiddleware(req, _res, next) {
  const t = parseCookies(req.headers.cookie)[COOKIE];
  if (t) {
    const row = db.prepare('SELECT u.* , s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').get(t);
    if (row && row.expires_at > Date.now() && row.active) req.user = publicUser(row);
  }
  next();
}

export const requireUser = (req, _res, next) => (req.user ? next() : next(httpError(401, 'Cần đăng nhập')));
export const requireRole = (...roles) => (req, _res, next) =>
  (req.user && roles.includes(req.user.role) ? next() : next(httpError(403, 'Không đủ quyền')));
export const canReview = (u) => u && (u.role === 'admin' || u.role === 'totruong');
