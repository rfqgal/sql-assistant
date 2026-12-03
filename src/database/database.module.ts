import { Inject, Module, OnModuleInit } from '@nestjs/common';
import { Pool } from 'pg';
import {
  appDatabaseUrl,
  escapeSqlLiteral,
  readOnlyDatabaseUrl,
  READONLY_USER,
} from './database-url.js';

export const APP_POOL = Symbol('APP_POOL');
export const READONLY_POOL = Symbol('READONLY_POOL');

const ROLE_LOCK_KEY = 'sql-assistant:readonly-role';

export function readOnlyPassword(): string {
  return process.env.READONLY_DB_PASSWORD ?? READONLY_USER;
}

@Module({
  providers: [
    {
      provide: APP_POOL,
      useFactory: () => new Pool({ connectionString: appDatabaseUrl() }),
    },
    {
      provide: READONLY_POOL,
      useFactory: () =>
        new Pool({
          connectionString: readOnlyDatabaseUrl(
            appDatabaseUrl(),
            readOnlyPassword(),
          ),
        }),
    },
  ],
  exports: [APP_POOL, READONLY_POOL],
})
export class DatabaseModule implements OnModuleInit {
  constructor(@Inject(APP_POOL) private readonly appPool: Pool) {}

  // The model may draft anything, so execution connects as a role that can
  // only read. Ensured at boot (on the privileged pool) so existing volumes
  // work without a re-seed; the password is re-applied so rotation sticks.
  // Concurrent boots (e2e files, app replicas) race on pg_roles, so the
  // ensure takes an advisory lock first, with retries as a backstop.
  async onModuleInit(): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.ensureReadOnlyRole();
        return;
      } catch (error) {
        if (attempt >= 5 || !isCatalogRace(error)) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
      }
    }
  }

  private async ensureReadOnlyRole(): Promise<void> {
    const client = await this.appPool.connect();
    try {
      await client.query('SELECT pg_advisory_lock(hashtext($1))', [
        ROLE_LOCK_KEY,
      ]);
      await client.query(this.ensureSql());
    } finally {
      await client
        .query('SELECT pg_advisory_unlock(hashtext($1))', [ROLE_LOCK_KEY])
        .catch(() => undefined);
      client.release();
    }
  }

  private ensureSql(): string {
    const password = escapeSqlLiteral(readOnlyPassword());
    return `
      DO $do$ BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${READONLY_USER}') THEN
          CREATE ROLE ${READONLY_USER} LOGIN;
        END IF;
      END $do$;
      ALTER ROLE ${READONLY_USER} LOGIN PASSWORD '${password}';
      GRANT USAGE ON SCHEMA public TO ${READONLY_USER};
      GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${READONLY_USER};
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ${READONLY_USER};
    `;
  }
}

function pgErrorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : undefined;
}

function isCatalogRace(error: unknown): boolean {
  const code = pgErrorCode(error);
  // lock not available, duplicate object, and the ALTER-role race, which
  // Postgres 18 reports as internal_error XX000
  if (code === '55P03' || code === '42710' || code === '55006') {
    return true;
  }
  return (
    code === 'XX000' &&
    error instanceof Error &&
    error.message.includes('tuple concurrently updated')
  );
}
