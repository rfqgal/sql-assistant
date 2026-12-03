import { BadGatewayException, Inject, Injectable } from '@nestjs/common';
import { AiService } from '@nestjs/ai';
import type { Pool } from 'pg';
import { READONLY_POOL } from '../database/database.module.js';
import { SchemaService } from '../schema/schema.service.js';
import {
  MAX_ROWS,
  STATEMENT_TIMEOUT_MS,
  SqlValidatorService,
} from '../validator/sql-validator.service.js';
import { sqlDraftSchema, type SqlDraft } from './ask.schemas.js';

export type AskResult = {
  status: 'answered';
  question: string;
  sql: string;
  explanation: string;
  executedSql: string;
  rowCount: number;
  rows: Record<string, unknown>[];
  durationMs: number;
} | {
  status: 'rejected';
  question: string;
  sql: string;
  explanation: string;
  reason: string;
} | {
  status: 'failed';
  question: string;
  sql: string;
  explanation: string;
  reason: string;
};

@Injectable()
export class AskService {
  constructor(
    private readonly ai: AiService,
    private readonly schema: SchemaService,
    private readonly validator: SqlValidatorService,
    @Inject(READONLY_POOL) private readonly readOnlyPool: Pool,
  ) {}

  async ask(question: string): Promise<AskResult> {
    const startedAt = performance.now();
    const draft = await this.draft(question);
    const verdict = this.validator.check(draft.sql);
    if (!verdict.ok) {
      return { status: 'rejected', question, ...draft, reason: verdict.reason };
    }
    return this.execute(question, draft, startedAt);
  }

  private async draft(question: string): Promise<SqlDraft> {
    const schemaText = await this.schema.describe();
    try {
      const { object } = await this.ai.generateObject({
        model: 'default',
        label: 'draft-sql',
        schema: sqlDraftSchema,
        schemaName: 'sqlDraft',
        instructions: this.instructions(schemaText),
        prompt: question,
      });
      return object;
    } catch (error) {
      throw new BadGatewayException('The model could not draft a query.', {
        cause: error,
      });
    }
  }

  private instructions(schemaText: string): string {
    return [
      'You draft PostgreSQL 18 queries for the Pagila sample database (a DVD rental store).',
      'All tables live in the "public" schema.',
      'Return exactly one read-only query: SELECT, or WITH ... SELECT.',
      'Never write INSERT, UPDATE, DELETE, DDL, or more than one statement; never end with a semicolon.',
      'Add a LIMIT of at most 100 when a query could return many rows; keep results small enough to read.',
      'The database schema:',
      '',
      schemaText,
    ].join('\n');
  }

  private async execute(
    question: string,
    draft: SqlDraft,
    startedAt: number,
  ): Promise<AskResult> {
    // Always wrapped: the row cap holds even when the model's own LIMIT differs.
    const executedSql = `SELECT * FROM (${draft.sql}) AS draft LIMIT ${MAX_ROWS}`;
    const client = await this.readOnlyPool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT set_config($1, $2, true)', [
        'statement_timeout',
        String(STATEMENT_TIMEOUT_MS),
      ]);
      const result = await client.query(executedSql);
      await client.query('COMMIT');
      return {
        status: 'answered',
        question,
        sql: draft.sql,
        explanation: draft.explanation,
        executedSql,
        rowCount: result.rows.length,
        rows: result.rows,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      return {
        status: 'failed',
        question,
        sql: draft.sql,
        explanation: draft.explanation,
        reason: describePgError(error),
      };
    } finally {
      client.release();
    }
  }
}

function describePgError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : undefined;
  if (code === '57014') {
    return `The query was stopped after ${STATEMENT_TIMEOUT_MS} ms (statement timeout).`;
  }
  return error instanceof Error ? error.message : String(error);
}
