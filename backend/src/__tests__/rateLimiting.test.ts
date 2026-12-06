import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import type { AuthClient, AuthUser } from '../middleware/auth.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createUploadLimiter, getActorOrIpRateLimitKey } from '../middleware/rateLimit.js';

test('getActorOrIpRateLimitKey and createUploadLimiter isolate quotas per actor and enforce 429', async (t) => {
  assert.equal(
    getActorOrIpRateLimitKey({ client: { clientID: 42 }, ip: '127.0.0.1' } as unknown as express.Request),
    'client:42',
  );
  assert.equal(
    getActorOrIpRateLimitKey({ user: { userID: 7 }, ip: '127.0.0.1' } as unknown as express.Request),
    'staff:7',
  );
  assert.equal(
    getActorOrIpRateLimitKey({ ip: '127.0.0.1' } as unknown as express.Request),
    'ip:127.0.0.1',
  );

  const miniApp = express();
  miniApp.post(
    '/mock-upload',
    (req, _res, next) => {
      const cid = req.header('x-client-id');
      if (cid) {
        req.client = {
          tokenType: 'client',
          clientID: Number(cid),
          username: `u${cid}`,
          email: `u${cid}@example.com`,
          name: 'Test',
          surname: 'Client',
        };
      }
      next();
    },
    createUploadLimiter(2),
    (_req, res) => {
      res.status(201).json({ ok: true });
    },
  );
  miniApp.use(errorHandler);

  const server = http.createServer(miniApp);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}/mock-upload`;

  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // Actor 101 consumes 2 slots then hits 429 on the 3rd
  const r1 = await fetch(url, { method: 'POST', headers: { 'x-client-id': '101' } });
  const r2 = await fetch(url, { method: 'POST', headers: { 'x-client-id': '101' } });
  const r3 = await fetch(url, { method: 'POST', headers: { 'x-client-id': '101' } });
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
  assert.equal(r3.status, 429);
  assert.equal(r3.headers.get('ratelimit-limit'), '2');
  assert.equal(r3.headers.get('ratelimit-remaining'), '0');
  const r3Json = (await r3.json()) as { error: { code: string; message: string } };
  assert.equal(r3Json.error.code, 'RATE_LIMITED');

  // Actor 202 from the same IP maintains an independent quota
  const rOther = await fetch(url, { method: 'POST', headers: { 'x-client-id': '202' } });
  assert.equal(rOther.status, 201);
});

test('HTTP integration: client auth, staff auth, and upload endpoints enforce rate limits and Multer bounds', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
  });

  // 1. Check-availability carries RateLimit headers (limit 60)
  const availRes = await fetch(`${baseUrl}/client/auth/check-availability?username=nonexistent_probe_xyz`);
  assert.equal(availRes.status, 200);
  assert.equal(availRes.headers.get('ratelimit-limit'), '60');
  assert.ok(availRes.headers.get('ratelimit-remaining') !== null);

  // 2. Client & Staff login endpoints share standard 30/15m headers
  const clientLoginProbe = await fetch(`${baseUrl}/client/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(clientLoginProbe.status, 400);
  assert.equal(clientLoginProbe.headers.get('ratelimit-limit'), '30');

  const staffLoginProbe = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(staffLoginProbe.status, 400);
  assert.equal(staffLoginProbe.headers.get('ratelimit-limit'), '30');

  // 3. Client /register enforces max 10 requests per window and returns 429 RATE_LIMITED on the 11th
  for (let i = 0; i < 10; i++) {
    const attempt = await fetch(`${baseUrl}/client/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(attempt.status, 400);
    assert.equal(attempt.headers.get('ratelimit-limit'), '10');
  }
  const blockedRegister = await fetch(`${baseUrl}/client/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(blockedRegister.status, 429);
  const blockedJson = (await blockedRegister.json()) as { error: { code: string; message: string } };
  assert.equal(blockedJson.error.code, 'RATE_LIMITED');

  // 4. Client & Staff upload endpoints carry upload rate-limit headers & reject >5 MB with 413 FILE_TOO_LARGE
  const clientToken = jwt.sign(
    {
      tokenType: 'client',
      clientID: 999991,
      username: 'rl_client',
      email: 'rl_client@example.com',
      name: 'Rate',
      surname: 'Limit',
    } satisfies AuthClient,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const clientUploadProbe = await fetch(`${baseUrl}/client/account/upload-document`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${clientToken}` },
  });
  assert.equal(clientUploadProbe.status, 400);
  assert.equal(clientUploadProbe.headers.get('ratelimit-limit'), '40');

  const staffToken = jwt.sign(
    {
      tokenType: 'staff',
      userID: 999992,
      username: 'rl_staff',
      email: 'rl_staff@example.com',
      roleID: 1,
      roleName: 'Admin',
      branchID: null,
      branchName: null,
      permissions: ['MANAGE_CARS'],
    } satisfies AuthUser,
    env.jwt.secret,
    { expiresIn: '5m' },
  );

  const oversizedForm = new FormData();
  oversizedForm.append('file', new Blob([new Uint8Array(5 * 1024 * 1024 + 1024)], { type: 'image/png' }), 'big.png');

  const staffUploadTooBig = await fetch(`${baseUrl}/uploads/image`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${staffToken}` },
    body: oversizedForm,
  });
  assert.equal(staffUploadTooBig.status, 413);
  assert.equal(staffUploadTooBig.headers.get('ratelimit-limit'), '60');
  const tooBigJson = (await staffUploadTooBig.json()) as { error: { code: string } };
  assert.equal(tooBigJson.error.code, 'FILE_TOO_LARGE');
});
