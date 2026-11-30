---
name: vitest-nest
description: Testing conventions for this ESM NestJS 12 + Vitest 4 project — vi.fn() mocks, .js-suffixed relative imports, spec file layout, and @nestjs/testing patterns. Use when writing or fixing tests, mocking providers, or deciding between unit and e2e tests.
---

# Vitest + Nest Testing Conventions

This project is `"type": "module"` on NestJS 12 with Vitest 4. Follow these rules.

## ESM rules

- Relative imports end in `.js` even inside `.ts` files: `import { AppService } from './app.service.js'`.
- No `__dirname` — use `import.meta.dirname` when a test needs a filesystem path.
- No `require()`; use dynamic `await import()` when needed.

## Vitest, not Jest

- Mocks are `vi.fn()`, stubs `vi.spyOn()`, modules `vi.mock()` — never `jest.*`.
- `globals: true` is set in both configs, so `describe` / `it` / `expect` need no import
  (but importing them from `vitest` is fine and consistent).

## File layout

- Unit tests sit **beside the code** as `*.spec.ts` (e.g. `src/app.controller.spec.ts`),
  run by the root `vitest.config.ts`.
- E2E tests are `*.e2e-spec.ts` under `test/`, run by the separate
  `vitest.config.e2e.ts` (include pattern `**/*.e2e-spec.ts`).

## Commands

| Command | What it runs |
| --- | --- |
| `npm test` | unit specs |
| `npm run test:e2e` | e2e specs (supertest against the real app) |
| `npm run test:cov` | unit specs + v8 coverage |
| `npm run test:debug` | `--inspect-brk --no-file-parallelism` for stepping through |

## Nest testing pattern

- Build the module under test with `Test.createTestingModule` from `@nestjs/testing`.
- Replace collaborators with `overrideProvider(SomeService).useValue({ method: vi.fn() })`
  or `.useFactory()`; compile, then `await module.init()`.
- Global guards/pipes/interceptors registered in `AppModule` are active in these tests —
  when testing a controller in isolation, override them explicitly instead of assuming
  they are absent.
- E2E tests use `request(app.getHttpServer())` from supertest against the initialized app.

## Scope

- Cover changed behavior with focused `*.spec.ts` tests next to the code.
- Do not add broad e2e suites for small changes; reserve `test/` for HTTP-level behavior.
