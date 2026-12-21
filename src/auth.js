import crypto from 'crypto';
import { apiIngestKey, adminUser, adminPassword, sessionSecret, developmentMode } from './config.js';

// Freno simple contra fuerza bruta al login (memoria, sin dependencias).
const loginAttempts = new Map();
let loginAttemptChecks = 0;
function pruneLoginAttempts(now) {
  for (const [key, value] of loginAttempts) if (now > value.reset) loginAttempts.delete(key);
  while (loginAttempts.size > 10000) loginAttempts.delete(loginAttempts.keys().next().value);
}
export function loginThrottled(ip) {
  const now = Date.now();
  if (++loginAttemptChecks % 256 === 0 || loginAttempts.size > 10000) pruneLoginAttempts(now);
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

// Límite básico para las escrituras públicas de la app. Es deliberadamente
// amplio para redes escolares compartidas; el proxy de producción debe añadir
// su propio límite y monitoreo.
const apiWriteAttempts = new Map();
let apiWriteChecks = 0;
export function limitApiWrites(req, res, next) {
  const now = Date.now();
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  let entry = apiWriteAttempts.get(ip);
  if (!entry || now >= entry.reset) entry = { count: 0, reset: now + 10 * 60 * 1000 };
  if (entry.count >= 600) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.reset - now) / 1000))));
    return res.status(429).json({ error: 'Se alcanzó el límite temporal de envíos. Intenta más tarde.' });
  }
  entry.count += 1;
  apiWriteAttempts.set(ip, entry);
  if (++apiWriteChecks % 256 === 0 || apiWriteAttempts.size > 10000) {
    for (const [key, value] of apiWriteAttempts) if (now >= value.reset) apiWriteAttempts.delete(key);
    while (apiWriteAttempts.size > 10000) apiWriteAttempts.delete(apiWriteAttempts.keys().next().value);
  }
  next();
}

export function requireApiKey(req, res, next) {
  if (!apiIngestKey && developmentMode) return next();
  if (!apiIngestKey) return res.status(503).json({ error: 'Ingesta no configurada' });
  const authorization = req.get('authorization') ?? '';
  const expected = Buffer.from(`Bearer ${apiIngestKey}`);
  const received = Buffer.from(authorization);
  if (received.length === expected.length && crypto.timingSafeEqual(received, expected)) return next();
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
  if ((!adminUser || !adminPassword) && developmentMode) return next();
  if (!adminUser || !adminPassword) {
    if (req.path.startsWith('/api/')) return res.status(503).json({ error: 'Acceso administrativo no configurado' });
    return res.status(503).send('Acceso administrativo no configurado.');
  }
  const token = parseCookies(req).app_vocacional_admin;
  if (token && validSession(token)) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Sesión administrativa requerida' });
  return res.redirect('/login');
}
