import { Test } from '@nestjs/testing';
import { BadGatewayException } from '@nestjs/common';
import { AiModule } from '@nestjs/ai';
import { FakeModel } from '@nestjs/ai/testing';
import type { Pool } from 'pg';
import { READONLY_POOL } from '../database/database.module.js';
import { SchemaService } from '../schema/schema.service.js';
import { SqlValidatorService } from '../validator/sql-validator.service.js';
import { AskService } from './ask.service.js';

describe('AskService', () => {
  let model: FakeModel;
  const schema = { describe: vi.fn() };
  const client = { query: vi.fn(), release: vi.fn() };
  const connect = vi.fn().mockResolvedValue(client);
  const readOnlyPool = { connect } as unknown as Pool;

  beforeEach(() => {
    model = new FakeModel();
    vi.clearAllMocks();
    client.query.mockResolvedValue({ rows: [] });
    schema.describe.mockResolvedValue('film (film_id integer, title text)');
  });

  async function createService(): Promise<AskService> {
    const moduleRef = await Test.createTestingModule({
      imports: [AiModule.forRoot({ models: { default: model } })],
      providers: [
        AskService,
        SqlValidatorService,
        { provide: SchemaService, useValue: schema },
        { provide: READONLY_POOL, useValue: readOnlyPool },
      ],
    }).compile();
    return moduleRef.get(AskService);
  }

  it('answers with rows executed on the read-only pool', async () => {
    model.reply({
      object: {
        sql: 'SELECT title FROM film LIMIT 3',
        explanation: 'Lists three films.',
      },
    });
    client.query.mockImplementation(async (sql: string) =>
      sql.includes('SELECT * FROM (')
        ? { rows: [{ title: 'FILM A' }, { title: 'FILM B' }] }
        : { rows: [] },
    );
    const askService = await createService();

    const result = await askService.ask('Name two films.');

    expect(result).toMatchObject({
      status: 'answered',
      sql: 'SELECT title FROM film LIMIT 3',
      explanation: 'Lists three films.',
      rowCount: 2,
      rows: [{ title: 'FILM A' }, { title: 'FILM B' }],
    });
    expect(result).toHaveProperty('executedSql');
    expect(result).toHaveProperty('durationMs');
    expect(result).not.toHaveProperty('reason');
    expect(client.query).toHaveBeenCalledWith('BEGIN');
    expect(client.query).toHaveBeenCalledWith('SELECT set_config($1, $2, true)', [
      'statement_timeout',
      '5000',
    ]);
    expect(client.query).toHaveBeenCalledWith(
      'SELECT * FROM (SELECT title FROM film LIMIT 3) AS draft LIMIT 100',
    );
    expect(client.query).toHaveBeenCalledWith('COMMIT');
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('sends the schema text and the guardrail rules to the model', async () => {
    model.reply({
      object: { sql: 'SELECT 1', explanation: 'Answer.' },
    });
    const askService = await createService();

    await askService.ask('How many films are there?');

    expect(model.lastCall?.instructions).toContain('Pagila');
    expect(model.lastCall?.instructions).toContain(
      'film (film_id integer, title text)',
    );
    expect(model.lastCall?.instructions).toContain('read-only');
    expect(model.lastCall?.lastUserMessage).toBe('How many films are there?');
  });

  it('rejects a mutating draft before touching the database', async () => {
    model.reply({
      object: { sql: 'DELETE FROM film', explanation: 'Removes every film.' },
    });
    const askService = await createService();

    const result = await askService.ask('Delete all films.');

    expect(result).toEqual({
      status: 'rejected',
      question: 'Delete all films.',
      sql: 'DELETE FROM film',
      explanation: 'Removes every film.',
      reason: expect.stringContaining('SELECT'),
    });
    expect(connect).not.toHaveBeenCalled();
  });

  it('reports a failing query as status failed, with the connection released', async () => {
    model.reply({
      object: {
        sql: 'SELECT * FROM no_such_table',
        explanation: 'Reads a missing table.',
      },
    });
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM (')) {
        throw Object.assign(
          new Error('relation "no_such_table" does not exist'),
          { code: '42P01' },
        );
      }
      return { rows: [] };
    });
    const askService = await createService();

    const result = await askService.ask('Show everything in no_such_table.');

    expect(result).toMatchObject({
      status: 'failed',
      reason: expect.stringContaining('does not exist'),
    });
    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('translates a statement timeout into a plain reason', async () => {
    model.reply({
      object: { sql: 'SELECT pg_sleep(30)', explanation: 'Sleeps.' },
    });
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT * FROM (')) throw { code: '57014' };
      return { rows: [] };
    });
    const askService = await createService();

    const result = await askService.ask('Take your time.');

    expect(result).toMatchObject({
      status: 'failed',
      reason: expect.stringContaining('statement timeout'),
    });
  });

  it('answers 502 when the model cannot produce a valid draft', async () => {
    const askService = await createService();

    await expect(askService.ask('What is the meaning of life?')).rejects.toThrow(
      BadGatewayException,
    );
  });
});
