# RentACar Platform

Full-stack car rental platform combining a **MySQL 8 stored-procedure core**, an **Express 5 + TypeScript REST API**, a **Customer Booking Portal**, and a **Staff POS & Back-Office Panel**.

## Repository Structure

- `backend/` — Express 5 + TypeScript API (`mysql2`, Zod validation, JWT RBAC, `@aws-sdk/client-s3` Cloudflare R2 uploads)
- `frontend-client/` — Public vehicle search, live availability filtering, car gallery/detail modal, client registration/login, and reservation booking (React 19 + Vite + Tailwind CSS v4)
- `frontend-business/` — Staff POS Command Center & Administration Panel (React 19 + Vite + Tailwind CSS v4 + React Hook Form + Zod)

## Architecture Rules

- **Database owns business rules:** Booking, rental lifecycle (`start`, `complete`, `cancel`), payments, deposits, refunds, invoices, credit notes, vehicle condition reports, damage/fine billing, pricing rules, and login lockouts execute inside MySQL stored procedures (`sp_*`), functions (`fn_*`), and views (`view_*`).
- **Audit context:** Every authenticated database session executes `SET @app_user_id = ?` via `withDbSession` / `withTransaction` in `backend/src/db/pool.ts`.
- **Structured error mapping:** Global middleware maps SQLSTATE `45000`, `1062` (duplicate keys), `1451` (foreign key in use), `1452` (missing parent), and `3819` (`CHECK` constraints) to structured client responses.
- **Media storage:** Supports `local` disk (`./uploads`) or Cloudflare R2 (`STORAGE_DRIVER=r2`) for car photos, brand/manufacturer logos, country flags, and user pictures.

## Prerequisites & Setup

1. **MySQL 8** loaded with the RentACar schema (`sp_*`, `fn_*`, `view_*`, triggers, and seeded data).
2. **Backend environment:** Copy `backend/.env.example` to `backend/.env` and configure DB credentials, `JWT_SECRET`, and optionally Cloudflare R2 variables:

```env
STORAGE_DRIVER=r2
R2_ACCOUNT_ID=<account-id>
R2_ACCESS_KEY_ID=<access-key-id>
R2_SECRET_ACCESS_KEY=<secret-access-key>
R2_BUCKET=<bucket-name>
R2_PUBLIC_URL=https://<public-r2-domain>
```

## Running Locally

```bash
# Backend API (http://localhost:4000)
cd backend && npm install && npm run dev

# Client Booking Portal (http://localhost:5173)
cd frontend-client && npm install && npm run dev

# Business / POS Panel (http://localhost:5174)
cd frontend-business && npm install && npm run dev
```

## Build & Test

```bash
# Backend build + unit/integration test suite
cd backend && npm test

# Frontend Business build
cd frontend-business && npm run build

# Frontend Client build
cd frontend-client && npm run build
```
