import { SqlValidatorService } from './sql-validator.service.js';

describe('SqlValidatorService', () => {
  const validator = new SqlValidatorService();

  it.each([
    ['SELECT * FROM film LIMIT 10'],
    ['select title\nfrom film\nwhere release_year = 2006'],
    ['WITH recent AS (SELECT * FROM rental) SELECT count(*) FROM recent'],
    ['SELECT last_update FROM film;'],
    ['  SELECT 1  '],
  ])('accepts: %s', (sql) => {
    expect(validator.check(sql)).toEqual({ ok: true });
  });

  it('strips a trailing semicolon instead of rejecting it', () => {
    expect(validator.check('SELECT 1;')).toEqual({ ok: true });
  });

  it.each([
    ['DELETE FROM film'],
    ['UPDATE film SET title = \'X\' WHERE film_id = 1'],
    ['INSERT INTO film VALUES (1)'],
    ['DROP TABLE film'],
    ['TRUNCATE film'],
    ['ALTER TABLE film ADD COLUMN x text'],
    ['EXPLAIN SELECT 1'],
    ['COPY film TO STDOUT'],
  ])('rejects non-read queries: %s', (sql) => {
    const verdict = validator.check(sql);
    expect(verdict).toEqual({ ok: false, reason: expect.any(String) });
  });

  it('rejects a data-modifying CTE', () => {
    const verdict = validator.check(
      'WITH deleted AS (DELETE FROM film RETURNING *) SELECT * FROM deleted',
    );
    expect(verdict).toEqual({
      ok: false,
      reason: expect.stringContaining('delete'),
    });
  });

  it('rejects multiple statements', () => {
    const verdict = validator.check('SELECT 1; DELETE FROM film');
    expect(verdict.ok).toBe(false);
  });

  it('rejects an empty query', () => {
    expect(validator.check('   ')).toEqual({
      ok: false,
      reason: expect.stringContaining('empty'),
    });
  });

  it('rejects row-locking clauses', () => {
    const verdict = validator.check('SELECT * FROM film FOR UPDATE');
    expect(verdict).toEqual({
      ok: false,
      reason: expect.stringContaining('lock'),
    });
  });

  it('does not false-positive on column names containing keywords', () => {
    expect(validator.check('SELECT last_update, create_date FROM film')).toEqual(
      { ok: true },
    );
  });
});
