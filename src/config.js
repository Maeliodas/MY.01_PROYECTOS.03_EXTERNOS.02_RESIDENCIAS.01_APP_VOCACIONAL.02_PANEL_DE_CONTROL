export const port = Number(process.env.PORT ?? 8080);
export const host = process.env.HOST ?? '0.0.0.0';
export const panelVersion = '1.3.6-10';
export const apiIngestKey = process.env.API_INGEST_KEY ?? '';
export const adminUser = process.env.ADMIN_USER ?? '';
export const adminPassword = process.env.ADMIN_PASSWORD ?? '';
export const sessionSecret = process.env.ADMIN_SESSION_SECRET || `${adminUser}:${adminPassword}:${apiIngestKey}`;

// En producción el panel no arranca abierto: sin credenciales explícitas
// los middlewares harían pass-through (ver auth.js). En desarrollo local
// se conserva el comportamiento permisivo para pruebas.
if (process.env.NODE_ENV === 'production') {
  const missing = [
    ['API_INGEST_KEY', apiIngestKey],
    ['ADMIN_USER', adminUser],
    ['ADMIN_PASSWORD', adminPassword],
    ['ADMIN_SESSION_SECRET', process.env.ADMIN_SESSION_SECRET ?? ''],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(
      `Faltan variables de entorno obligatorias en producción: ${missing.join(', ')}`,
    );
  }
}
