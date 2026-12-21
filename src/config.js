const nodeEnv = process.env.NODE_ENV ?? '';
export const developmentMode = nodeEnv === 'development';
export const port = Number(process.env.PORT ?? 8080);
export const host = process.env.HOST ?? (developmentMode ? '0.0.0.0' : '127.0.0.1');
export const panelVersion = '1.3.12-3';
export const apiIngestKey = process.env.API_INGEST_KEY ?? '';
export const adminUser = process.env.ADMIN_USER ?? '';
export const adminPassword = process.env.ADMIN_PASSWORD ?? '';
export const sessionSecret = process.env.ADMIN_SESSION_SECRET || `${adminUser}:${adminPassword}:${apiIngestKey}`;
export const allowedPanelOrigins = String(process.env.PANEL_ALLOWED_ORIGINS ?? '')
  .split(',').map((origin) => origin.trim()).filter(Boolean);

const isPlaceholder = (value) => /^(CAMBIAR|CAMBIA|CHANGE_ME|REPLACE_ME)/i.test(String(value ?? '').trim());

// El modo permisivo requiere NODE_ENV=development explícito. En cualquier otro
// modo el proceso se niega a arrancar sin credenciales y conexión de BD propias.
if (!developmentMode) {
  const required = [
    ['DB_HOST', process.env.DB_HOST],
    ['DB_PORT', process.env.DB_PORT],
    ['DB_USER', process.env.DB_USER],
    ['DB_PASSWORD', process.env.DB_PASSWORD],
    ['DB_NAME', process.env.DB_NAME],
    ['API_INGEST_KEY', apiIngestKey],
    ['ADMIN_USER', adminUser],
    ['ADMIN_PASSWORD', adminPassword],
    ['ADMIN_SESSION_SECRET', process.env.ADMIN_SESSION_SECRET],
  ];
  const missing = required
    .filter(([, value]) => !value || isPlaceholder(value))
    .map(([name]) => name);
  if (!missing.length && String(process.env.DB_USER).toLowerCase() === 'root') {
    missing.push('DB_USER (usar una cuenta de aplicación, no root)');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) missing.push('PORT (1–65535)');
  if (missing.length) {
    throw new Error(`Configuración insegura/incompleta; define valores reales en .env: ${missing.join(', ')}`);
  }
}
