import { z } from 'zod';

export const askSchema = z.object({
  question: z.string().trim().min(3).max(500),
});
export type Ask = z.infer<typeof askSchema>;

export const sqlDraftSchema = z.object({
  sql: z
    .string()
    .describe(
      'One read-only PostgreSQL query: SELECT, or WITH ... SELECT. No trailing semicolon, never more than one statement.',
    ),
  explanation: z
    .string()
    .describe(
      'One or two sentences on what the query computes, for the person who asked the question.',
    ),
});
export type SqlDraft = z.infer<typeof sqlDraftSchema>;
