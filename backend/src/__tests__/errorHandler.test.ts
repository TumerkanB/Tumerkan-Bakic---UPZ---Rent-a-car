import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { NotFoundError } from '../errors/AppError.js';
import { errorHandler } from '../middleware/errorHandler.js';

function createMockRes() {
  const state: { statusCode: number; body: unknown } = { statusCode: 200, body: null };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      state.body = payload;
      return this;
    },
  } as unknown as Response;
  return { res, state };
}

const dummyReq = {} as Request;
const dummyNext = (() => undefined) as NextFunction;

test('errorHandler handles AppError cleanly', () => {
  const { res, state } = createMockRes();
  errorHandler(new NotFoundError('Car not found'), dummyReq, res, dummyNext);
  assert.equal(state.statusCode, 404);
  assert.deepEqual(state.body, {
    error: { code: 'NOT_FOUND', message: 'Car not found' },
  });
});

test('errorHandler handles ZodError as 400 VALIDATION_ERROR', () => {
  const { res, state } = createMockRes();
  const parsed = z.object({ plate: z.string().min(2) }).safeParse({ plate: '' });
  assert.equal(parsed.success, false);
  errorHandler(parsed.error, dummyReq, res, dummyNext);
  assert.equal(state.statusCode, 400);
  const body = state.body as { error: { code: string } };
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('errorHandler maps SQLSTATE 45000 directly to 400 BUSINESS_RULE_VIOLATION', () => {
  const { res, state } = createMockRes();
  const err = Object.assign(new Error('Car is already booked'), {
    sqlState: '45000',
    sqlMessage: 'Car is already booked',
  });
  errorHandler(err, dummyReq, res, dummyNext);
  assert.equal(state.statusCode, 400);
  assert.deepEqual(state.body, {
    error: { code: 'BUSINESS_RULE_VIOLATION', message: 'Car is already booked' },
  });
});

test('errorHandler maps MySQL 1062 duplicate key with field label', () => {
  const { res, state } = createMockRes();
  const err = Object.assign(new Error("Duplicate entry '01-ABC' for key 'car.uq_car_plate'"), {
    errno: 1062,
    code: 'ER_DUP_ENTRY',
  });
  errorHandler(err, dummyReq, res, dummyNext);
  assert.equal(state.statusCode, 409);
  assert.deepEqual(state.body, {
    error: { code: 'DUPLICATE_ENTRY', field: 'plate', message: 'Plate number already exists' },
  });
});

test('errorHandler maps MySQL 1451 foreign key reference to 409 IN_USE', () => {
  const { res, state } = createMockRes();
  const err = Object.assign(new Error('Cannot delete or update a parent row'), {
    errno: 1451,
    code: 'ER_ROW_IS_REFERENCED_2',
  });
  errorHandler(err, dummyReq, res, dummyNext);
  assert.equal(state.statusCode, 409);
  assert.deepEqual(state.body, {
    error: { code: 'IN_USE', message: 'Cannot delete, it is used by other records' },
  });
});

test('errorHandler maps MySQL 1452 missing parent reference to 400 INVALID_REFERENCE', () => {
  const { res, state } = createMockRes();
  const err = Object.assign(new Error('Cannot add or update a child row'), {
    errno: 1452,
    code: 'ER_NO_REFERENCED_ROW_2',
  });
  errorHandler(err, dummyReq, res, dummyNext);
  assert.equal(state.statusCode, 400);
  assert.deepEqual(state.body, {
    error: { code: 'INVALID_REFERENCE', message: 'Selected parent record does not exist' },
  });
});

test('errorHandler maps MySQL 3819 CHECK constraint to field-level error', () => {
  const { res, state } = createMockRes();
  const err = Object.assign(new Error("Check constraint 'chk_car_mileage' is violated."), {
    errno: 3819,
    code: 'ER_CHECK_CONSTRAINT_VIOLATED',
  });
  errorHandler(err, dummyReq, res, dummyNext);
  assert.equal(state.statusCode, 400);
  assert.deepEqual(state.body, {
    error: {
      code: 'CHECK_CONSTRAINT_VIOLATED',
      field: 'currentMileage',
      message: 'Mileage cannot be negative',
    },
  });
});
