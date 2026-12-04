import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ForbiddenError, UnauthorizedError } from '../errors/AppError.js';
import {
  authenticate,
  authenticateClient,
  requireAdmin,
  requirePermission,
  type AuthClient,
  type AuthUser,
} from '../middleware/auth.js';

const mockRes = {} as Response;

function staffToken(overrides: Partial<AuthUser> = {}) {
  const payload: AuthUser = {
    tokenType: 'staff',
    userID: 1,
    username: 'tester',
    email: 'tester@example.com',
    roleID: 3,
    roleName: 'Employee',
    branchID: 1,
    branchName: 'Airport',
    permissions: ['MANAGE_CARS'],
    ...overrides,
  };
  return jwt.sign(payload, env.jwt.secret, { expiresIn: '1h' });
}

test('authenticate accepts valid staff JWT and sets req.user', () => {
  const req = { headers: { authorization: `Bearer ${staffToken()}` } } as unknown as Request;
  let called = false;
  authenticate(req, mockRes, (() => {
    called = true;
  }) as NextFunction);
  assert.equal(called, true);
  assert.equal(req.user?.username, 'tester');
});

test('authenticate rejects client JWT with ForbiddenError', () => {
  const clientPayload: AuthClient = {
    tokenType: 'client',
    clientID: 7,
    username: 'client1',
    email: 'c@example.com',
    name: 'A',
    surname: 'B',
  };
  const token = jwt.sign(clientPayload, env.jwt.secret, { expiresIn: '1h' });
  const req = { headers: { authorization: `Bearer ${token}` } } as unknown as Request;
  assert.throws(() => authenticate(req, mockRes, () => undefined), ForbiddenError);
});

test('authenticate rejects missing header with UnauthorizedError', () => {
  const req = { headers: {} } as unknown as Request;
  assert.throws(() => authenticate(req, mockRes, () => undefined), UnauthorizedError);
});

test('authenticateClient accepts client JWT and rejects staff JWT', () => {
  const clientPayload: AuthClient = {
    tokenType: 'client',
    clientID: 7,
    username: 'client1',
    email: 'c@example.com',
    name: 'A',
    surname: 'B',
  };
  const cToken = jwt.sign(clientPayload, env.jwt.secret, { expiresIn: '1h' });
  const cReq = { headers: { authorization: `Bearer ${cToken}` } } as unknown as Request;
  let passed = false;
  authenticateClient(cReq, mockRes, () => {
    passed = true;
  });
  assert.equal(passed, true);
  assert.equal(cReq.client?.clientID, 7);

  const sReq = { headers: { authorization: `Bearer ${staffToken()}` } } as unknown as Request;
  assert.throws(() => authenticateClient(sReq, mockRes, () => undefined), ForbiddenError);
});

test('requirePermission grants allowed permission and blocks missing permission', () => {
  const mw = requirePermission('MANAGE_CARS');
  const okReq = { user: { permissions: ['MANAGE_CARS'] } } as unknown as Request;
  let ok = false;
  mw(okReq, mockRes, () => {
    ok = true;
  });
  assert.equal(ok, true);

  const badReq = { user: { permissions: ['VIEW_REPORTS'] } } as unknown as Request;
  assert.throws(() => mw(badReq, mockRes, () => undefined), ForbiddenError);
});

test('requireAdmin() returns middleware that allows Admin and blocks Employee', () => {
  const mw = requireAdmin();
  const adminReq = { user: { roleName: 'Admin' } } as unknown as Request;
  let called = false;
  mw(adminReq, mockRes, () => {
    called = true;
  });
  assert.equal(called, true);

  const empReq = { user: { roleName: 'Employee' } } as unknown as Request;
  assert.throws(() => mw(empReq, mockRes, () => undefined), ForbiddenError);
});
