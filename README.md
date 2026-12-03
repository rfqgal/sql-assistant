# sql-assistant

[![CI](https://github.com/rfqgal/sql-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/rfqgal/sql-assistant/actions/workflows/ci.yml)

Ask a Postgres database questions in plain English — and get answers that are *verified*, not just generated.

## The idea

Most text-to-SQL demos do something reckless: whatever SQL the language model produces goes straight into the database. **sql-assistant is the opposite bet.** The model is treated as an untrusted component. It may *draft* queries; it never decides what runs.

You ask: *"Which films did we rent the most last quarter?"* The API inspects the live database schema, lets the model draft candidate SQL, then proves the draft is safe before anything touches the data:

- **Read-only database role** — the query executor cannot write, even if it is told to
- **Validator gate** — `SELECT`-only statements, approved tables, row limits
- **Statement timeout** — a query cannot hog the database
- **Cost preview** — Postgres's own planner (`EXPLAIN`) prices the query before it runs
- **Audit trail** — every generated query and its outcome is recorded

The model suggests; the validator decides. That gate is the project.

## How it works

```
        plain-English question
                 │
                 ▼
      ┌─────────────────────┐
      │   NestJS REST API   │
      │                     │
      │  1. schema          │
      │     introspection   │
      │  2. model drafts SQL┼───►  any OpenAI-compatible API
      │  3. validator gate  │      (local Ollama or a free tier —
      │  4. read-only role  │       no paid key required)
      │     + timeout       │
      │  5. EXPLAIN preview │
      │  6. execute + audit │
      └──────────┬──────────┘
                 ▼
       PostgreSQL 18 (Pagila sample data)
```

## Status

Early development. Shipped so far: NestJS (ESM) skeleton, Dockerized PostgreSQL 18 + pgvector seeded with the Pagila sample database (loaded on first boot from `db/init`), the first end-to-end `POST /ask` loop — schema introspection, model-drafted SQL, the SELECT-only validator gate, and execution on a read-only role with a statement timeout and row cap — and CI (lint + unit + e2e; the model is faked, so zero API keys). Authentication, the audit trail, and the roadmap below are being built now — the checkbox list is the honest state of the project.

## LLM configuration

The model is a swappable dependency, not the product. `.env` points the adapter at **any OpenAI-compatible endpoint**. Free options, no credit card:

| Option | `LLM_BASE_URL` | Notes |
| --- | --- | --- |
| Ollama (local, offline) | `http://localhost:11434/v1` | any key value, e.g. `ollama`; model like `qwen2.5-coder:7b` |
| Groq free tier | `https://api.groq.com/openai/v1` | rate-limited free tier |
| Gemini API free tier | `https://generativelanguage.googleapis.com/v1beta/openai` | rate-limited free tier |

Tests and CI never call a real model — the adapter is mocked there, so the repo runs with zero keys.

## Quickstart

Prerequisites: [Docker](https://docs.docker.com/get-docker/) and Node.js 26.

```bash
cp .env.example .env    # set POSTGRES_PASSWORD to any value; fill in LLM_* for live model calls
docker compose up -d    # PostgreSQL 18 + pgvector (healthchecked), data in a named volume
npm install
npm run start:dev
```

The API is live at `http://localhost:3000`. Ask it a question:

```bash
curl -s localhost:3000/ask \
  -H 'content-type: application/json' \
  -d '{"question": "Which 5 films were rented the most?"}'
```

```json
{
  "status": "answered",
  "question": "Which 5 films were rented the most?",
  "sql": "SELECT f.title, count(*)::int AS rentals ...",
  "explanation": "Joins rental to inventory and film, then counts rentals per title.",
  "rowCount": 5,
  "rows": [ ... ],
  "durationMs": 412
}
```

A draft that fails the gate comes back as `"status": "rejected"` with the reason; a query the database
refuses comes back as `"status": "failed"`. Nothing unverified ever executes.

The Pagila sample data (schema + a few years of rentals, plus `film_embedding` vectors) loads from `db/init` on the **first** boot only. To re-seed from scratch, run `docker compose down -v` and start again.

## Tests

```bash
npm run test        # unit
npm run test:e2e    # end-to-end
npm run test:cov    # coverage
```

## Roadmap

- [x] Schema introspection service
- [x] LLM adapter (OpenAI-compatible) with mocked mode for tests
- [x] Query validator: `SELECT`-only, single statement, row limit, statement timeout
- [x] Read-only Postgres role for query execution
- [ ] Curated data dictionary
- [ ] Approved-tables allowlist
- [ ] `EXPLAIN`-based cost preview before execution
- [ ] Authentication + per-API-key rate limits
- [ ] Audit history + saved and shared queries
- [ ] Accuracy harness: golden questions with expected answers
- [ ] Deploy to Google Cloud Run
- [ ] Lightweight React client

## Stack

NestJS 12 (ESM) + @nestjs/ai · TypeScript · PostgreSQL 18 + pgvector · Vitest · oxlint · Docker Compose

## License

[MIT](LICENSE)
