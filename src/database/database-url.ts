export const READONLY_USER = 'assistant_ro';

export function appDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (url) return url;
  const user = process.env.POSTGRES_USER;
  const password = process.env.POSTGRES_PASSWORD;
  const database = process.env.POSTGRES_DB;
  if (!user || !password || !database) {
    throw new Error(
      'No database connection configured: set DATABASE_URL, or POSTGRES_USER, POSTGRES_PASSWORD and POSTGRES_DB.',
    );
  }
  return `postgres://${encodeURIComponent(user)}:${encodeURIComponent(password)}@localhost:5432/${database}`;
}

export function readOnlyDatabaseUrl(appUrl: string, password: string): string {
  const url = new URL(appUrl);
  url.username = READONLY_USER;
  url.password = password;
  return url.toString();
}

export function escapeSqlLiteral(value: string): string {
  return value.replaceAll("'", "''");
}
