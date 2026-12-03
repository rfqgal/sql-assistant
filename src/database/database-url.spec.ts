import { appDatabaseUrl, readOnlyDatabaseUrl } from './database-url.js';

describe('appDatabaseUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('prefers DATABASE_URL', () => {
    vi.stubEnv('DATABASE_URL', 'postgres://app:ci@db:5432/pagila');
    expect(appDatabaseUrl()).toBe('postgres://app:ci@db:5432/pagila');
  });

  it('builds from POSTGRES_* against localhost when DATABASE_URL is unset', () => {
    vi.stubEnv('DATABASE_URL', '');
    vi.stubEnv('POSTGRES_USER', 'app');
    vi.stubEnv('POSTGRES_PASSWORD', 'ci');
    vi.stubEnv('POSTGRES_DB', 'pagila');
    expect(appDatabaseUrl()).toBe('postgres://app:ci@localhost:5432/pagila');
  });

  it('throws when nothing is configured', () => {
    vi.stubEnv('DATABASE_URL', '');
    vi.stubEnv('POSTGRES_USER', '');
    vi.stubEnv('POSTGRES_PASSWORD', '');
    vi.stubEnv('POSTGRES_DB', '');
    expect(() => appDatabaseUrl()).toThrow(/DATABASE_URL/);
  });
});

describe('readOnlyDatabaseUrl', () => {
  it('swaps the credentials to the read-only role', () => {
    expect(
      readOnlyDatabaseUrl('postgres://app:ci@db:5432/pagila', 'secret'),
    ).toBe('postgres://assistant_ro:secret@db:5432/pagila');
  });

  it('serializes special characters so libpq decodes them back', () => {
    expect(
      readOnlyDatabaseUrl('postgres://app:ci@db:5432/pagila', "p@ss'word"),
    ).toBe("postgres://assistant_ro:p%40ss'word@db:5432/pagila");
  });
});
