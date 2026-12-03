import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import { READONLY_POOL } from '../database/database.module.js';

interface ColumnRow {
  table_name: string;
  column_name: string;
  data_type: string;
}

@Injectable()
export class SchemaService {
  private cache?: string;

  constructor(@Inject(READONLY_POOL) private readonly pool: Pool) {}

  // The Pagila seed is static, so one snapshot per process is enough; a later
  // migration or DDL feature can invalidate it deliberately.
  async describe(): Promise<string> {
    this.cache ??= await this.load();
    return this.cache;
  }

  private async load(): Promise<string> {
    const { rows } = await this.pool.query<ColumnRow>(
      `SELECT table_name, column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public'
       ORDER BY table_name, ordinal_position`,
    );
    const columnsByTable = new Map<string, string[]>();
    for (const row of rows) {
      const columns = columnsByTable.get(row.table_name) ?? [];
      columns.push(`${row.column_name} ${row.data_type}`);
      columnsByTable.set(row.table_name, columns);
    }
    return [...columnsByTable]
      .map(([table, columns]) => `${table} (${columns.join(', ')})`)
      .join('\n');
  }
}
