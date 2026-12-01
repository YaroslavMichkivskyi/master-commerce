# Quickstart: Web design

Docker is required for the visual tests (their browser always runs in the Playwright
image, so screenshots match on every OS).

## See the storefront

```
docker compose up
docker compose run --rm tools pnpm datagen --scale 1k --seed demo --reset
```

Open `http://localhost:3000`. Theme: the sun / moon switch in the header (the first
visit takes the device's theme and keeps it).

## Visual, accessibility and budget tests

```
docker compose -f apps/web/e2e/compose.yaml run --rm --build tests                      # run the cases
docker compose -f apps/web/e2e/compose.yaml run --rm --build tests --update-snapshots   # rewrite the reference screenshots
docker compose -f apps/web/e2e/compose.yaml down -v                                     # afterwards
```

Everything runs in Docker (`apps/web/e2e/compose.yaml`): its own Postgres in memory, the
services, the shop and the tests; nothing is published on the host, so the running
local stack and its catalog stay as they are. The report opens
from `apps/web/e2e/.report/index.html`; logs of a service: `docker compose logs <name>`
while the stack is up.

## Lighthouse (manual, R-9)

With the test stack served (`--serve`, production build on port 3300):

```
npx lighthouse@13.6.0 http://localhost:3300/c/graphics-cards --only-categories=performance,accessibility,seo --output=json --output-path=./lh-category.json
npx lighthouse@13.6.0 http://localhost:3300/p/visual-big-price --only-categories=performance,accessibility,seo --output=json --output-path=./lh-product.json
```

Three runs each; the medians go into `test-cases.md`.
