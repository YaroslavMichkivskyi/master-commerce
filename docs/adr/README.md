# Architecture Decision Records

Decisions that outlive a single feature. Format: MADR (`template.md`); how and when to write one — `docs/playbooks/write-adr.md`.

| No. | Decision | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions as ADRs | accepted |
| [0002](0002-monorepo-pnpm-turborepo.md) | Monorepo with pnpm workspaces and Turborepo | accepted |
| [0003](0003-nestjs-microservices-db-per-service.md) | NestJS microservices with a database per service | accepted |
| [0004](0004-postgresql-17.md) | PostgreSQL 17 as the main DBMS | accepted |
| [0005](0005-drizzle-orm-and-raw-sql.md) | Drizzle ORM, hand-written SQL for hot-path queries | accepted |
| [0006](0006-rabbitmq-outbox-inbox.md) | RabbitMQ with Transactional Outbox / Inbox | accepted |
| [0007](0007-choreography-saga.md) | Choreography for the stock-reservation saga | accepted |
| [0008](0008-nextjs-app-router-ssr-isr.md) | Next.js App Router with SSR / ISR for SEO | accepted, amended by 0025 |
| [0009](0009-postgres-fts-no-elasticsearch.md) | Search on PostgreSQL FTS, no Elasticsearch | accepted |
| [0010](0010-lambda-async-only-cdk.md) | AWS Lambda for asynchronous work only; IaC with AWS CDK | accepted |
| [0011](0011-deploy-vm-compose-amplify.md) | Deployment: VM with Docker Compose, web on Amplify | accepted |
| [0012](0012-git-workflow.md) | Git workflow: dev → main, task / bug branches, PRs, tags | accepted, amended by 0015, 0017 |
| [0013](0013-process-tooling.md) | Process tooling: spec-kit for specs, Backlog.md for tasks | accepted |
| [0014](0014-openapi-swagger-for-every-api.md) | OpenAPI with Swagger UI for every HTTP API | accepted |
| [0015](0015-backlog-update-commits-on-dev.md) | Backlog-only changes are committed directly on dev as `Update #N` | superseded by 0017 |
| [0016](0016-shared-contracts-folder.md) | Shared contracts in a top-level `shared/` folder | accepted |
| [0017](0017-commit-merge-and-review-conventions.md) | Commit, merge and review conventions: per-commit review, Conventional Commits, merge commits | accepted |
| [0018](0018-local-stack-infra-in-compose-apps-on-host.md) | Local stack: infrastructure in Docker Compose, apps on the host | superseded by 0028 |
| [0019](0019-test-tooling-vitest-testcontainers.md) | Test tooling: Vitest everywhere, Testcontainers for integration tests | accepted |
| [0020](0020-service-core.md) | Service core: one library gives every service its config, logs, health, metrics, errors, OpenAPI and shutdown | accepted |
| [0021](0021-gateway-forwards-service-apis.md) | The gateway declares each service endpoint it exposes and forwards it, passing the service's answers through | accepted |
| [0022](0022-service-database-conventions.md) | Service database conventions: UUIDv7, money in cents, soft delete, versions, cursor paging, least-privilege roles | accepted, amended by 0023, 0026 |
| [0023](0023-derived-data-by-triggers.md) | Derived data a database computes from its own rows is kept by triggers | accepted |
| [0024](0024-styling-tailwind-own-components.md) | Styling: Tailwind CSS v4 with our own components and design tokens | accepted |
| [0025](0025-rendering-strategy.md) | Rendering strategy: product pages by ISR, lists per request with a data cache | accepted |
| [0026](0026-tokens-verified-in-the-gateway.md) | Sessions: Ed25519 access tokens verified in the gateway, rotating refresh tokens, the user passed to services | accepted |
| [0027](0027-web-session-in-httponly-cookies.md) | The web session lives in httpOnly cookies set by the Next.js server; forms are server actions | accepted |
| [0028](0028-dev-stack-in-docker.md) | The whole development stack runs in Docker; the host needs Docker only | accepted |
