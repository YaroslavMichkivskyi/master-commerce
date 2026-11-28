// Health check of the `apps` container (docker-compose.yml): healthy when the gateway is
// live and the shop answers its home page without a server error. The shop compiles a
// page on its first request, so the first check may take a while.
const gateway = `http://localhost:${process.env.GATEWAY_PORT ?? 3001}/health/live`;
const shop = `http://localhost:${process.env.WEB_PORT ?? 3000}/`;

try {
  for (const url of [gateway, shop]) {
    const res = await fetch(url, { redirect: 'manual' });
    if (res.status >= 500) throw new Error(`${url} answered ${res.status}`);
  }
  process.exit(0);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
