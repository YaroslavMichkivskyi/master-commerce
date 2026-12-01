# master-commerce

An online shop of computer hardware built as a playground for my master's work.
Along the way I try out new technologies, refresh ones I have used before and
explore approaches to speeding up development with AI (spec-driven development,
coding agents, decision records, agent-readable backlogs).

The plan: first an MVP — a complete, ordinary e-commerce system; then follow-up work
for my research continues in separate branches.

- **Technologies used** — what, where and why: **[`docs/technologies.md`](docs/technologies.md)**

## Getting started

Needs Docker only (Desktop on Windows / macOS, Engine + Compose v2 on Linux) and Git —
no Node.js or pnpm on the host. Works the same on Windows, macOS and Linux
(ADR [0028](docs/adr/0028-dev-stack-in-docker.md)).

```
docker compose up -d --wait
```

The first start builds the development image, installs the packages for Linux into
volumes and takes a few minutes; later starts take seconds. It runs, in order:
`setup` — creates `.env` from `.env.example` if it is missing (or adds the settings an
older `.env` lacks), adds a local key pair for access tokens to it (ADR
[0026](docs/adr/0026-tokens-verified-in-the-gateway.md); never committed), checks that
the host ports are free, and installs the packages; the infrastructure (3 × PostgreSQL,
RabbitMQ); `shared`, which builds the shared packages and rebuilds them on change; then
each app in its own container — catalog-service and identity-service run their
migrations with the database owner first — with hot reload (an edit shows within about
2–3 s, also on Windows). The apps reach each other by service name
(`http://catalog-service:3002`), as on a server. The
services themselves connect as `catalog_app` / `identity_app`, roles that can't change
the schema or delete rows:

| App | URL |
|---|---|
| web (storefront) | http://localhost:3000 |
| api-gateway | http://localhost:3001 |
| catalog-service | http://localhost:3002 |
| identity-service | http://localhost:3003 |

Every backend service also answers on the same paths
(ADR [0020](docs/adr/0020-service-core.md)):

| Path | What |
|---|---|
| `/docs`, `/docs-json` | Swagger UI and the OpenAPI document |
| `/health/live` | the process answers |
| `/health/ready` | its dependencies are reachable and it is not stopping (`503` otherwise) |
| `/metrics` | Prometheus metrics |

The catalog's admin API — brands, the category tree with the attributes of its
products, products with their specs — is served by the gateway under
`/api/v1/admin/catalog/...`, for admins only: send an admin's access token as
`Authorization: Bearer …` (an account becomes admin by
`docker compose run --rm tools pnpm --filter identity-service user:role <email> admin`); each change records the admin who made it. Every change needs the
version the client read: send the `ETag` of the last answer back as `If-Match`
([ADR 0022](docs/adr/0022-service-database-conventions.md)). A walk through it with
curl: [`specs/004-catalog-model/quickstart.md`](specs/004-catalog-model/quickstart.md).

Accounts live in identity-service, reached through the gateway: `/api/v1/auth/sign-up`,
`sign-in`, `refresh`, `sign-out`, and the signed-in customer's own data under
`/api/v1/me` (profile, password, up to 10 delivery addresses in the EU). Sign-in gives a
15-minute access token (Ed25519 JWT, checked by the gateway alone) and a 30-day refresh
token that turns into a new one on every use; an old refresh token used again after
30 seconds ends that session everywhere ([ADR 0026](docs/adr/0026-tokens-verified-in-the-gateway.md)). Sign-in
is limited to 5 failures per e-mail and 50 attempts per address in 15 minutes (`429`
with `Retry-After`). The shop keeps both tokens in httpOnly cookies set by its own server
and posts its forms as server actions, so sign-up, sign-in and the account pages
(`/account`, `/account/password`, `/account/addresses`) work without JavaScript too
([ADR 0027](docs/adr/0027-web-session-in-httponly-cookies.md)). A walk through it with
curl and in the browser: [`specs/007-identity/quickstart.md`](specs/007-identity/quickstart.md).

The storefront (http://localhost:3000) is rendered on the server: the home page,
categories (`/c/<slug>`), brands (`/brands/<slug>`), products (`/p/<slug>`) and search
(`/search?q=`). Filters, the sort and the page live in the address, so every state can
be reloaded and shared; old addresses of renamed items redirect permanently. Search
engines get titles, descriptions, canonical URLs (`noindex` on filtered and search
pages), `Product` / `BreadcrumbList` structured data, `/robots.txt` and a sitemap at
`/sitemap.xml`; `SITE_URL` in `.env` is the address they are built with. The pages read
the public, read-only catalog API of the gateway under `/api/v1/catalog/...`: the
category tree with counts, category and brand lists with facets, search, a product by
slug, the newest products, the sitemap
([`specs/006-storefront-browse/quickstart.md`](specs/006-storefront-browse/quickstart.md)).
Its look comes from one set of design tokens with a light and a dark theme (the device's
on the first visit, then the header switch), built with Tailwind CSS and our own
components; product pages are kept and refreshed in the background (ISR), lists are
rendered per request, and everything works without JavaScript. The rules a web change
keeps — rendering and caching, budgets, SEO, accessibility, components, visual tests —
are in [`docs/web-guidelines.md`](docs/web-guidelines.md).

To fill the catalog with a realistic hardware catalog — about 20 categories with their
attributes, about 50 brands, products with specs, prices and stock — run
`docker compose run --rm tools pnpm datagen --scale 100k` (also `1k`, `1m` or any
number). The same `--seed` always
gives the same catalog; the summary prints its hash. It loads as the database owner and
refuses a catalog that already has brands or products unless `--reset` is given, which
replaces the whole catalog. `--out <dir>` also writes the tables as CSV, `--no-load`
leaves the database alone; `pnpm datagen --help` lists every option
([`specs/005-datagen/quickstart.md`](specs/005-datagen/quickstart.md)).

The same run also writes the **local users** into the identity database (put back as
below on every run, other accounts left alone; `--identity-url` or
`IDENTITY_MIGRATION_URL` picks the database):

| E-mail | Role | Password |
|---|---|---|
| `admin@master-commerce.test` | admin | `local admin password` |
| `jana@master-commerce.test`, `petr@master-commerce.test`, `eva@master-commerce.test` | customer | `local customer password` |

They are for this machine only: the passwords are public.

Ports and passwords are in `.env`. If a port is taken on the host, `docker compose up`
names it; change it in `.env`. Logs: `docker compose logs -f <app>` (e.g. `catalog-service`); they are JSON lines,
set `LOG_PRETTY=true` in `.env` for readable ones. Each request's `X-Request-Id` is in
every line it causes, in every service.

**Editor (optional).** An editor on the host finds the packages' types only in a
`node_modules` of its own: with Node.js 24 and pnpm on the host, `pnpm install` gives it
one. Nothing runs from it — the containers never see it (their `node_modules` are
volumes) — so it is only for IntelliSense, ESLint and Prettier in the editor; every
command still runs in `tools`.

Every other command runs in the `tools` container — the same image, the repo mounted,
so what a command writes (the lockfile, migrations, screenshots, formatting) lands in
the working tree: `docker compose run --rm tools <command>`, for example

| Command (after `docker compose run --rm tools`) | What |
|---|---|
| `pnpm datagen --scale 100k [--reset]` | fill the catalog with generated products; write the local users |
| `pnpm lint`, `pnpm typecheck` | ESLint (type-checked) and TypeScript |
| `pnpm test` | unit tests |
| `pnpm test:integration` | integration tests on a throwaway PostgreSQL, started through the host's Docker (ADR [0019](docs/adr/0019-test-tooling-vitest-testcontainers.md)) |
| `pnpm --filter catalog-service test:nfr` | storefront speed on 100 000 generated products (on demand, a few minutes; P95 per NFR) |
| `pnpm --filter identity-service test:nfr`, `pnpm --filter api-gateway test:nfr` | sign-in speed and what the token check adds to a gateway request (on demand, seconds; P95 per NFR) |
| `pnpm format` / `pnpm format:check` | Prettier |
| `pnpm --filter <app> <script>` | one app only, e.g. `pnpm --filter catalog-service test` |
| `pnpm add <package> --filter <app>` | a dependency (then `docker compose restart <app>`) |
| `bash` | a shell in the container |

| Command (on the host) | What |
|---|---|
| `docker compose down` | stop the stack, keep the data |
| `docker compose down -v` | stop it and delete its data and the installed packages |
| `docker compose restart <app>` | restart one app, e.g. `identity-service` (after a dependency or `.env` change) |
| `docker compose -f apps/web/e2e/compose.yaml run --rm --build tests [--update-snapshots]`, then `docker compose -f apps/web/e2e/compose.yaml down -v` | storefront screenshots, accessibility (axe) and budgets in their own stack; `--update-snapshots` rewrites the reference screenshots ([`docs/web-guidelines.md`](docs/web-guidelines.md)); on Linux add `--user "$(id -u):$(id -g)"` after `run` so the files written stay yours |

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the same checks on
every PR and push to `dev` / `main`; PRs that touch the apps, shared packages, the data
generator or dependencies also run the visual tests
([`web-visual.yml`](.github/workflows/web-visual.yml)). It can also be run by hand on any branch with a
choice of checks: Actions → ci → Run workflow, or
`gh workflow run ci.yml --ref <branch> -f test=true`.

## Docs

| File | What |
|---|---|
| [`docs/technologies.md`](docs/technologies.md) | every technology, framework, library and tool applied, with links |
| [`docs/web-guidelines.md`](docs/web-guidelines.md) | rules of the web app: rendering, caching, budgets, SEO, accessibility, components, visual tests |
| [`docs/mvp-plan.md`](docs/mvp-plan.md) | what the MVP contains: product, architecture, events, deployment, CI |
| [`docs/roadmap.md`](docs/roadmap.md) | order of work and how it is sliced into tasks |
| [`docs/adr/`](docs/adr/README.md) | architecture decision records |
| [`docs/playbooks/`](docs/playbooks/) | how a task is created, started, specified, closed and released |
| [`backlog/`](backlog/) | numbered tasks ([Backlog.md](https://github.com/MrLesk/Backlog.md): `backlog board`) |

## Workflow

One backlog task → branch `task-<N>` (bugs: `bug-<N>`) from `dev` → spec-kit spec in
`specs/<NNN>-<name>/` when the task needs one → PR to `dev`. Rules for agents —
[`AGENTS.md`](AGENTS.md).

## Branches

| Branch | What |
|---|---|
| `main` | stable parts only, merged from `dev` |
| `dev` | ongoing work on the MVP |
| others | `task-<N>` / `bug-<N>` per backlog task; after the MVP — branches for follow-up work |
