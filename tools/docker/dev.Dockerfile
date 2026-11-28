# The development image (ADR 0028): Node and pnpm, nothing else. The repo is not copied
# in: docker-compose.yml mounts it at /repo, and node_modules live in volumes, installed
# for Linux by the `setup` service. One image for setup, the apps and the tools.
FROM node:24.22.3-bookworm-slim

# procps: `ps`, which Nest's watch mode needs to stop the old process before a restart.
RUN apt-get update \
    && apt-get install --yes --no-install-recommends procps \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global pnpm@10.15.0 \
    && npm cache clean --force

# The pnpm store in its own volume, shared by every install.
ENV npm_config_store_dir=/pnpm-store
ENV TURBO_TELEMETRY_DISABLED=1

# Bind mounts from a Windows or macOS host deliver no file events into the container,
# so the watchers poll: Next's dev server runs on webpack with WATCHPACK_POLLING
# (apps/web/scripts/next.mjs; turbo.json passes it through), TypeScript's watch of Nest
# and the shared packages by `watchOptions` in tsconfig.base.json. A number is the poll
# interval in ms (webpack's default is 5 s, too slow for the 3 s goal).
ENV WATCHPACK_POLLING=500

WORKDIR /repo
