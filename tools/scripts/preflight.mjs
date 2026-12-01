// The first step of `docker compose up`, in the `setup` container (ADR 0028):
// 1. creates `.env` from `.env.example` if it is missing, or appends the settings it lacks;
// 2. adds the local key pair of access tokens to `.env` (ADR 0026, session-keys.mjs);
// 3. fails with a clear message when a port the stack needs is taken on the host by
//    another process. On Windows Docker can publish a port that a native service already
//    listens on, and connections then reach the wrong server, so the check is done here,
//    not left to Docker.
import { appendFileSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import { hostname } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { ensureSessionKeys } from './session-keys.mjs';

const DOCKER_SOCKET = '/var/run/docker.sock';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const envFile = join(root, '.env');
const exampleFile = join(root, '.env.example');

if (!existsSync(envFile)) {
  copyFileSync(exampleFile, envFile);
  console.log('Created .env from .env.example; edit it to change ports or credentials.');
} else {
  // A setting added to .env.example after .env was made: append it with its example value.
  const example = parseEnv(readFileSync(exampleFile, 'utf8'));
  const current = parseEnv(readFileSync(envFile, 'utf8'));
  const missing = Object.keys(example).filter((name) => !(name in current));
  if (missing.length > 0) {
    const lines = missing.map((name) => `${name}=${example[name]}`).join('\n');
    appendFileSync(envFile, `\n# Added from .env.example by docker compose up\n${lines}\n`);
    console.log(`Added to .env from .env.example: ${missing.join(', ')}.`);
  }
}
// The key pair is made on this machine, never taken from .env.example.
const keys = ensureSessionKeys(readFileSync(envFile, 'utf8'));
if (keys.action !== 'kept') {
  writeFileSync(envFile, keys.text);
  console.log(
    keys.action === 'created'
      ? 'Added a local key pair for access tokens to .env.'
      : 'The access-token keys in .env were not a pair: replaced them; sign in again.',
  );
}
process.loadEnvFile(envFile);

/** A GET of the Docker Engine API over the host's socket, mounted into `setup`. */
function docker(path) {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath: DOCKER_SOCKET, path, timeout: 2000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () =>
        res.statusCode === 200 ? resolve(JSON.parse(body)) : reject(new Error(body)),
      );
    });
    req.on('timeout', () => req.destroy(new Error('Docker did not answer')));
    req.on('error', reject);
    req.end();
  });
}

/**
 * Ports published by running containers of this Compose project are ours, not a
 * conflict: a second `docker compose up` finds the stack it started. The project is read
 * from this container's own labels (`-p` may rename it).
 */
async function ownPorts() {
  try {
    const self = await docker(`/containers/${hostname()}/json`);
    const project = self.Config.Labels['com.docker.compose.project'];
    const filters = encodeURIComponent(
      JSON.stringify({ label: [`com.docker.compose.project=${project}`] }),
    );
    const containers = await docker(`/containers/json?filters=${filters}`);
    return new Set(
      containers.flatMap((c) => (c.Ports ?? []).map((p) => p.PublicPort)).filter(Boolean),
    );
  } catch {
    return new Set();
  }
}

/** The host's ports, seen from the container (ADR 0028). */
function isListening(port) {
  return new Promise((resolve) => {
    const socket = connect({ port, host: 'host.docker.internal' });
    socket.setTimeout(500);
    socket.once('connect', () => (socket.destroy(), resolve(true)));
    socket.once('timeout', () => (socket.destroy(), resolve(false)));
    socket.once('error', () => resolve(false));
  });
}

// Only the stack's own ports (the *_PORT keys of .env.example), with their current values;
// other *_PORT variables of the shell (KUBERNETES_PORT, SSH_PORT…) are none of our business.
const names = Object.keys(parseEnv(readFileSync(exampleFile, 'utf8'))).filter((n) =>
  n.endsWith('_PORT'),
);
const isPort = (value) => /^\d+$/.test(value ?? '') && Number(value) >= 1 && Number(value) <= 65535;
const invalid = names.filter((n) => !isPort(process.env[n]));
if (invalid.length > 0) {
  const list = invalid.map((n) => `${n}=${process.env[n] ?? ''}`).join(', ');
  console.error(`Not a port number: ${list}.\n` + 'Set an integer from 1 to 65535 in .env.');
  process.exit(1);
}
const ports = names.map((name) => [name, Number(process.env[name])]);
const ours = await ownPorts();

const busy = [];
for (const [name, port] of ports) {
  if (!ours.has(port) && (await isListening(port))) busy.push(`${name}=${port}`);
}

if (busy.length > 0) {
  console.error(
    `Port(s) already in use by another process: ${busy.join(', ')}.\n` +
      'Stop that process, or change the port in .env (and the matching *_URL values).',
  );
  process.exit(1);
}
