import type { Server } from 'node:http';
import request from 'supertest';

// Requests as the gateway sends them for a signed-in admin (TASK-7, ADR 0026): the admin
// API needs the admin role, and the admin is recorded as the author of each change.

export const ADMIN_ID = '0193a7c2-5b1e-7c3d-9a57-1b2c3d4e5f61';

/** A supertest agent whose every request carries the admin's user headers. */
export const asAdmin = (server: Server) =>
  request.agent(server).set('X-User-Id', ADMIN_ID).set('X-User-Role', 'admin');
