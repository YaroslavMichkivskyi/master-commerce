---
id: TASK-41
title: >-
  Packages: one database package for every service — connection, app-role guard,
  migrate step, test database
status: To Do
assignee: []
created_date: '2026-11-29T13:17:00Z'
labels:
  - speckit-light
  - backend
dependencies:
  - TASK-7
priority: medium
type: task
ordinal: 41000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
catalog-service and identity-service each carry a copy of the same database plumbing (ADR 0022 §9): the pool with its timeouts, the refusal to start as a superuser or the schema owner, the readiness check, the db:migrate step that sets the app role's password, the uuid_v7() and app-role migrations, the Testcontainers support, and the PostgreSQL error helpers. orders-service (TASK-10) would be the third copy. Move them into packages/db (Drizzle + pg), parameterised by the service's name and variables; service-core stays free of a database. Touches: packages/db (new), catalog-service, identity-service, docker-compose.yml (its node_modules volume), docs/technologies.md.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 catalog-service and identity-service use packages/db; no copy of the database plumbing is left in either; their tests are green unchanged in behaviour
- [ ] #2 A new service gets its database by a module, a migrate entry point and two SQL migrations, written down in the package README
- [ ] #3 The refusal to start as the owner, the readiness check and the migrate step are tested once, in packages/db
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria checked with evidence (tests, run output, screenshots)
- [ ] #2 Tests added / updated and green locally and in CI
- [ ] #3 Docs updated (ADR, docs/technologies.md, README / runbook) where needed
- [ ] #4 PR from task-<N> / bug-<N> to dev opened (docs/playbooks/close-task.md)
<!-- DOD:END -->
