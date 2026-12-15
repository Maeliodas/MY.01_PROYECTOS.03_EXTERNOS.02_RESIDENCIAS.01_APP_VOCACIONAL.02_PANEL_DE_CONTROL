export const port = Number(process.env.PORT ?? 8080);
export const host = process.env.HOST ?? '0.0.0.0';
export const panelVersion = '1.3.6-3';
export const apiIngestKey = process.env.API_INGEST_KEY ?? '';
export const adminUser = process.env.ADMIN_USER ?? '';
export const adminPassword = process.env.ADMIN_PASSWORD ?? '';
export const sessionSecret = process.env.ADMIN_SESSION_SECRET || `${adminUser}:${adminPassword}:${apiIngestKey}`;
