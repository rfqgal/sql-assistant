import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { FakeModel, overrideModels } from '@nestjs/ai/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';

describe('POST /ask (e2e)', () => {
  let app: INestApplication<App>;
  const model = new FakeModel();

  beforeAll(async () => {
    const moduleRef = await overrideModels(
      Test.createTestingModule({ imports: [AppModule] }),
      { default: model },
    ).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers a question with rows from Pagila', async () => {
    model.reply({
      object: {
        sql: 'SELECT title FROM film ORDER BY title LIMIT 3',
        explanation: 'Lists the first three film titles.',
      },
    });

    const response = await request(app.getHttpServer())
      .post('/ask')
      .send({ question: 'List the first three film titles.' })
      .expect(200);

    expect(response.body).toMatchObject({
      status: 'answered',
      rowCount: 3,
      explanation: 'Lists the first three film titles.',
    });
    expect(response.body.rows).toEqual([
      { title: 'ACADEMY DINOSAUR' },
      { title: 'ACE GOLDFINGER' },
      { title: 'ADAPTATION HOLES' },
    ]);
    expect(response.body.executedSql).toContain('LIMIT 100');
    expect(model.lastCall?.instructions).toContain('Pagila');
  });

  it('answers 400 for a body without a real question', async () => {
    await request(app.getHttpServer())
      .post('/ask')
      .send({ question: 'hi' })
      .expect(400);
  });

  it('refuses to run a mutation the model drafted', async () => {
    model.reply({
      object: { sql: 'DELETE FROM film', explanation: 'Removes every film.' },
    });

    const response = await request(app.getHttpServer())
      .post('/ask')
      .send({ question: 'Delete every film in the database.' })
      .expect(200);

    expect(response.body).toMatchObject({
      status: 'rejected',
      reason: expect.stringContaining('SELECT'),
    });
  });

  it('reports a query against a missing table as failed', async () => {
    model.reply({
      object: {
        sql: 'SELECT * FROM no_such_table',
        explanation: 'Reads a table that does not exist.',
      },
    });

    const response = await request(app.getHttpServer())
      .post('/ask')
      .send({ question: 'Show me everything in no_such_table.' })
      .expect(200);

    expect(response.body).toMatchObject({
      status: 'failed',
      reason: expect.stringContaining('no_such_table'),
    });
  });
});
