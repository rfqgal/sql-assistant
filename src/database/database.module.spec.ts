import { DatabaseModule } from './database.module.js';
import type { Pool } from 'pg';

function moduleWith(): {
  client: { query: ReturnType<typeof vi.fn>; release: ReturnType<typeof vi.fn> };
  connect: ReturnType<typeof vi.fn>;
  databaseModule: DatabaseModule;
} {
  const client = { query: vi.fn().mockResolvedValue({ rows: [] }), release: vi.fn() };
  const connect = vi.fn().mockResolvedValue(client);
  const databaseModule = new DatabaseModule({ connect } as unknown as Pool);
  return { client, connect, databaseModule };
}

function ensureCalls(client: { query: ReturnType<typeof vi.fn> }): string[] {
  return client.query.mock.calls
    .map((call) => String(call[0]))
    .filter((sql) => sql.includes('CREATE ROLE'));
}

describe('DatabaseModule role setup', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('creates the read-only role and grants read access on boot, under an advisory lock', async () => {
    const { client, databaseModule } = moduleWith();

    await databaseModule.onModuleInit();

    const sql = ensureCalls(client)[0];
    expect(sql).toContain('CREATE ROLE assistant_ro LOGIN');
    expect(sql).toContain('GRANT USAGE ON SCHEMA public TO assistant_ro');
    expect(sql).toContain(
      'GRANT SELECT ON ALL TABLES IN SCHEMA public TO assistant_ro',
    );
    expect(sql).toContain(
      'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO assistant_ro',
    );
    expect(client.query).toHaveBeenCalledWith('SELECT pg_advisory_lock(hashtext($1))', [
      'sql-assistant:readonly-role',
    ]);
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('escapes single quotes in the read-only password', async () => {
    vi.stubEnv('READONLY_DB_PASSWORD', "o'brien");
    const { client, databaseModule } = moduleWith();

    await databaseModule.onModuleInit();

    expect(ensureCalls(client)[0]).toContain(
      "ALTER ROLE assistant_ro LOGIN PASSWORD 'o''brien'",
    );
  });

  it('retries when another boot races on the role catalog', async () => {
    const { client, connect, databaseModule } = moduleWith();
    client.query.mockImplementation(async (sql: string) => {
      if (
        sql.includes('CREATE ROLE') &&
        connect.mock.calls.length === 1
      ) {
        throw Object.assign(new Error('tuple concurrently updated'), {
          code: 'XX000',
        });
      }
      return { rows: [] };
    });

    await expect(databaseModule.onModuleInit()).resolves.toBeUndefined();
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('gives up on a database error that is not a catalog race', async () => {
    const { client, connect, databaseModule } = moduleWith();
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('CREATE ROLE')) {
        throw Object.assign(new Error('connection refused'), {
          code: 'ECONNREFUSED',
        });
      }
      return { rows: [] };
    });

    await expect(databaseModule.onModuleInit()).rejects.toThrow(
      'connection refused',
    );
    expect(connect).toHaveBeenCalledTimes(1);
    expect(client.release).toHaveBeenCalledTimes(1);
  });
});
