import { SchemaService } from './schema.service.js';
import type { Pool } from 'pg';

function serviceWith(rows: object[]): SchemaService {
  const pool = { query: vi.fn().mockResolvedValue({ rows }) } as unknown as Pool;
  return new SchemaService(pool);
}

describe('SchemaService', () => {
  it('formats tables and columns in table order', async () => {
    const service = serviceWith([
      { table_name: 'actor', column_name: 'actor_id', data_type: 'integer' },
      { table_name: 'actor', column_name: 'first_name', data_type: 'text' },
      { table_name: 'film', column_name: 'film_id', data_type: 'integer' },
    ]);

    await expect(service.describe()).resolves.toBe(
      'actor (actor_id integer, first_name text)\nfilm (film_id integer)',
    );
  });

  it('queries the read-only catalog once and caches the result', async () => {
    const service = serviceWith([
      { table_name: 'film', column_name: 'title', data_type: 'text' },
    ]);

    await service.describe();
    await service.describe();

    expect(
      (service as unknown as { pool: { query: ReturnType<typeof vi.fn> } }).pool
        .query,
    ).toHaveBeenCalledTimes(1);
  });
});
