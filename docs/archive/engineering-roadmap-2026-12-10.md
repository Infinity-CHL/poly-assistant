# Poly Engineering — Production Readiness

Status: proposed, initial review, 10 December 2026. This is not a completed repository-wide audit or an approved release scope.

## Evidence and scope

Reviewed selected files on the default GitHub branch of Infinity-CHL/poly-assistant: README.md, docs/architecture.md, docs/ui-components.md, docs/testing-strategy.md, docs/technical-debt.md, docs/roadmap.md, eslint.config.js, src/widgets/assistant/ui/assistant-view.tsx, src/widgets/schedule/ui/schedule-view.tsx, src/pages/settings.tsx, server/ai/http.ts. No source changes, full static analysis, dependency scan, runtime or deployment tests were performed in this review.

Observed: README combines product presentation and setup; architecture documentation opens with v0.1.2; local UI Kit already exists and has browser tests; ESLint config has React/TS rules but no explicit FSD boundary rules; selected files have 710, 548, 510 and 399 lines respectively (review responsibility, not arbitrary line limits). Historical CI and tester feedback demonstrate gaps between mocked tests and deployed behavior.

References: https://feature-sliced.design/docs/get-started/overview ; https://github.com/dubinc/docs/blob/main/docs/local-development.mdx ; https://site.cal.com/blog/engineering-in-2026-and-beyond ; https://github.com/cosscom/ui ; https://storybook.js.org/docs/writing-tests/

## Engineering backlog

| ID | Priority | Scope | Acceptance |
|---|---|---|---|
| ENG-001 | P1 | Repository and documentation | Product-first README; verified screenshots and links; real credits; preserve setup in docs/development; clarify license, support, security reporting and contribution policy; docs index and archive historical notes. |
| ENG-002 | P1 | Architecture baseline | Inventory source, dependencies, cycles, public APIs and cross-runtime imports; record findings with file paths; evaluate Steiger and lint boundaries; no bulk rewrite. |
| ENG-003 | P1 | Frontend refactoring | Review assistant-view, schedule-view and settings; extract cohesive responsibilities only; retain routes, behavior, accessibility and existing tests. |
| ENG-004 | P1 | Backend and contracts | Review HTTP transport, services, repositories and provider adapters; separate shared contracts from browser implementation; explicit validation, auth, errors, timeouts and idempotency; preserve RLS. |
| ENG-005 | P1 | Poly UI | Inventory existing shared/ui and tools/ui-kit; evaluate Storybook with current Vite/React; reuse components, document tokens and states, responsive behavior and keyboard support; add component interaction/a11y/visual regression checks; no duplicate implementation or npm publication initially. |
| ENG-006 | P0 | Reliability and QA | Add tester-reported date, navigation, deep-link, installation, localization and page-title regression tests; AI eval fixtures and verified-source checks; isolated staging smoke tests; physical-device acceptance. |
| ENG-007 | P1 | CI/CD | Diagnose browser setup networking; evaluate version-matched Playwright image; preserve required checks and production gates; separate fast checks and browser jobs; avoid unnecessary duplicate work while verifying exact release SHA. |
| ENG-008 | P1 | Operational readiness | Review structured redacted logs, request IDs, error monitoring, latency, AI usage, source freshness, backups and recovery, budgets and privacy; prove with staging tests. |
| ENG-009 | P2 | Performance and dependency hygiene | Measure bundles and runtime metrics; check unused dependencies/exports; use incremental updates with tests; no new library without documented benefit. |
| ENG-010 | P2 | Engineering governance | PR templates, ADRs, issue templates, concise changelog, truthful release status; review checklist, ownership, consistent naming and formatting. |

## Sequence

1. Complete current release infrastructure repair and confirm actual deployed revision.
2. Establish read-only audit baseline and prioritize known user-facing correctness bugs; avoid mixing product fixes with large refactors.
3. Repository/docs and architecture checks in independent PRs; baseline existing violations before enforcement.
4. Incrementally refactor frontend/backend and introduce Poly UI stories using existing components.
5. Improve CI reliability, staging, monitoring and performance based on measurements.

Keep FSD on frontend and a modular Node backend for now. Consider workspace packages only when actual cross-runtime reuse or independent consumers justify them. Keep React, TypeScript, Vite, TanStack Query, Supabase, Playwright and Node tests unless evidence supports a change. Do not invent team members, metrics, licensing or production status.

## Definition of done

Each PR has a clear scope, evidence, tests, migration/rollback notes when applicable, updated current docs, and reviewed CI results. Product regressions require production-like acceptance before release. Never disable checks to make CI green. Architecture and product roadmap remain separate; release numbering is subject to owner approval.
