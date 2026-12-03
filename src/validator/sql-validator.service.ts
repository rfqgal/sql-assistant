import { Injectable } from '@nestjs/common';

export const MAX_ROWS = 100;
export const STATEMENT_TIMEOUT_MS = 5000;

export type ValidatorVerdict = { ok: true } | { ok: false; reason: string };

const FORBIDDEN_KEYWORD =
  /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|vacuum|analyze|analyse|call|do|set|reset|listen|notify|reindex|cluster|lock|comment)\b/i;
const ROW_LOCKING = /\bfor\s+(update|share|no\s+key\s+update|key\s+share)\b/i;

// First-line filter, not the security boundary: the read-only role is what
// actually stops writes. This exists to reject bad drafts with a readable
// reason before they reach the database at all.
@Injectable()
export class SqlValidatorService {
  check(rawSql: string): ValidatorVerdict {
    const sql = rawSql.trim().replace(/;+$/, '');
    if (!sql) {
      return { ok: false, reason: 'The model returned an empty query.' };
    }
    if (sql.includes(';')) {
      return { ok: false, reason: 'Only a single statement is allowed.' };
    }
    if (!/^(select|with)\b/i.test(sql)) {
      return {
        ok: false,
        reason: 'Only SELECT (or WITH ... SELECT) queries are allowed.',
      };
    }
    if (ROW_LOCKING.test(sql)) {
      return {
        ok: false,
        reason: 'Row-locking clauses (FOR UPDATE / FOR SHARE) are not allowed.',
      };
    }
    const forbidden = FORBIDDEN_KEYWORD.exec(sql);
    if (forbidden) {
      return {
        ok: false,
        reason: `The query uses the forbidden keyword "${forbidden[1]?.toLowerCase()}".`,
      };
    }
    return { ok: true };
  }
}
