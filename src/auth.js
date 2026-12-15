import crypto from 'crypto';
import { apiIngestKey, adminUser, adminPassword, sessionSecret } from './config.js';

// Freno simple contra fuerza bruta al login (memoria, sin dependencias).
const loginAttempts = new Map();
export function loginThrottled(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.reset) {
    loginAttempts.set(ip, { count: 0, reset: now + 10 * 60 * 1000 });
    return false;
  }
  return entry.count >= 10;
}
export function registerFailedLogin(ip) {
  const now = Date.now();
  let entry = loginAttempts.get(ip);
  if (!entry || now > entry.reset) entry = { count: 0, reset: now + 10 * 60 * 1000 };
  entry.count += 1;
  loginAttempts.set(ip, entry);
}
export function clearFailedLogins(ip) {
  loginAttempts.delete(ip);
}

export function requireApiKey(req, res, next) {
  if (!apiIngestKey) return next();
  const authorization = req.get('authorization') ?? '';
  if (authorization === `Bearer ${apiIngestKey}`) return next();
  return res.status(401).json({ error: 'Credencial de aplicación inválida' });
}

export function parseCookies(req) {
  return Object.fromEntries(String(req.headers.cookie ?? '').split(';').map(v => v.trim()).filter(Boolean).map(v => {
    const i = v.indexOf('='); return i < 0 ? [v, ''] : [v.slice(0, i), decodeURIComponent(v.slice(i + 1))];
  }));
}

export function sessionToken() {
  const payload = `${adminUser}|${Date.now()}`;
  const sig = crypto.createHmac('sha256', sessionSecret).update(payload).digest('hex');
  return Buffer.from(`${payload}|${sig}`).toString('base64url');
}
export function validSession(token) {
  try {
    const [user, issued, sig] = Buffer.from(token, 'base64url').toString('utf8').split('|');
    if (user !== adminUser || !issued || !sig) return false;
    if (Date.now() - Number(issued) > 8 * 60 * 60 * 1000) return false;
    const payload = `${user}|${issued}`;
    const expected = crypto.createHmac('sha256', sessionSecret).update(payload).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch (_) { return false; }
}
export function requireAdmin(req, res, next) {
  if (!adminUser || !adminPassword) return next();
  const token = parseCookies(req).app_vocacional_admin;
  if (token && validSession(token)) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Sesión administrativa requerida' });
  return res.redirect('/login');
}
