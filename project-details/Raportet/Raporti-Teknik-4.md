# Raporti Teknik 4 — Testimi, Siguria, Deployment dhe Versioni Beta

> **Autori:** Tumerkan Bakic  
> **Lënda:** Projekt (Praktikë Profesionale) — Semestri V  
> **Profesori:** Prof. Ass. Dr. Endrit Fetahi  
> **Programi / Institucioni:** Dizajn Softueri, FSHK — Universiteti i Prizrenit "Ukshin Hoti"  
> **Projekti:** AutoRent — Rent a Car Platform (`Tumerkan-Bakic---UPZ---Rent-a-car`)  
> **Referenca e Prezantimit (Seksionet 01–03, Sllajdet 1–68):** [Google Slides Presentation](https://docs.google.com/presentation/d/1AD4XP5r51R7k6zHMOZKr3600G5JuuF0LzcWG9nZQr4Q/edit?usp=sharing)  
> **Viti Akademik:** 2026/2027

---

## 1. Përmbledhje Ekzekutive & Versioni Beta (Post–Section 03 Stabilization)

Sipas dokumentit udhëzues [Udhezuesi_Projekt_Praktike_Profesionale.pdf](file:///c:/Users/tumer/Downloads/Udhezuesi_Projekt_Praktike_Profesionale.pdf) (Seksioni 7, faqet 11–12), **Raporti Teknik 4** vërteton se aplikacioni është stabilizuar, testuar në skenarë pozitivë dhe kufitarë, kontrolluar nga ana e sigurisë dhe përgatitur në versionin **Beta** për dorëzimin dhe mbrojtjen finale.

Ndërsa **Seksioni 03 (Sllajdet 50–68)** i prezantimit mbulonte arkitekturën bazë dhe modulet fillestare të dy paneleve (`Client Portal` në portin `5173` dhe `Business POS` në portin `5174`), faza aktuale e stabilizimit (commits `dcc6c8c` deri `ef42b10`) ka mbyllur ciklin e plotë funksional, sigurinë dhe testimin e automatizuar:

| Fusha | Gjendja në Raportin 2–3 (Sllajdet 11 & 50–68) | Gjendja Aktuale — Versioni Beta |
| :--- | :--- | :--- |
| **Databaza MySQL 8** | `38` tabela, `57` FK, `47` triggers, `34` procedura, `13` funksione, `27` views | **`41` tabela bazë**, **`59` FK**, **`48` triggers**, **`37` procedura**, **`13` funksione**, **`28` views** (`160` automjete, `5` degë, `122` klientë, `340` rezervime) |
| **Shtesa të Databazës** | Shtresa bazë e biznesit dhe galerisë | Tabela `carimage`, `passwordreset`, `emaillog`; kolona në `verification` (`fileReference`), `reservation` (`confirmedAt`, `confirmedByUserID`, `dateChange*`), `client` (`bookingEmails`, `notificationsReadAt`) |
| **Moduli i Klientit (Beta)** | Kërkim, auth, verifikim bazik, rezervim i thjeshtë | Live price re-quote, **Promo Codes & Extras** (`sp_apply_promo`, `sp_add_extra`), paginim rezultatesh, **Online Checkout** (depozitë/balancë), kërkesë anulimi/ndryshim datash, fatura & printim, eksport CSV, notification bell |
| **Moduli i Biznesit (Beta)** | CRUD i moduluar & raporte bazë | **Fleet Availability Calendar**, konfirmim/refuzim rezervimi me modal, aprovim i ndryshimit të datave, filtra me data në Financa + **Batch Issue Invoices**, fletë inspektimi të printueshme, **Email Outbox**, notification bell |
| **Siguria & Hardening** | Lockout 5 tentime + rate limit vetëm te login-i i stafit | **Forgot/Reset Password** me token SHA-256 single-use (30 min), **Nodemailer + `emaillog` fallback**, rate limiting në të gjitha pikat e auth-it & upload-eve, `413` për skedarë > 5 MB, `TRUST_PROXY` konfigurueshëm |

---

## 2. Testimi dhe Verifikimi (`Testimi & Rastet Kufitare`)

### 2.1 Strategjia e Testimit

Verifikimi i sistemit mbështetet në tri shtresa të matshme:

1. **Testet e Automatizuara Unit & HTTP Integration (`backend`)**: ekzekutohen me `npm test` (`tsc` + `db:ensure` + `node --test dist/__tests__/*.test.js`), ku ngrihet aplikacioni real Express (`createApp()`) mbi server lokal HTTP dhe lidhet drejtpërdrejt me databazën MySQL 8.
2. **Verifikimi Statik & Production Builds (`frontend-client` dhe `frontend-business`)**: kompilohen të dy aplikacionet React + TypeScript me `tsc -b && vite build` për të garantuar zero gabime të tipeve dhe paketimit.
3. **Testimi Manual Funksional & UI**: verifikim në shfletues i dy portaleve (`localhost:5173` dhe `localhost:5174`) me serverët aktivë dhe databazën e mbushur (`160` vetura, `340` rezervime).

### 2.2 Rezultatet e Suite-s së Automatizuar (`backend`)

Suite-a përmban **16 skedarë testimi** në [backend/src/\_\_tests\_\_/](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/backend/src/__tests__) me **36 raste testimi të verifikuara**:

- `appRoutes.test.ts` — shëndeti i API-t (`/health`), katalogu publik, `404` dhe mbrojtja Admin RBAC (`401` / `403`).
- `authMiddleware.test.ts` — ndarja strikte mes token-ave `staff` dhe `client`, `requirePermission`, `requireAdmin`.
- `errorHandler.test.ts` — mapimi i gabimeve `AppError`, `ZodError`, dhe kodeve MySQL (`45000`, `1062`, `1451`, `1452`, `3819`).
- `clientBookingExtrasPromo.test.ts` — kuota live publike dhe e klientit, shtesat (`rentalextra`), promo kodet dhe pariteti i llogaritjes me `sp_*`.
- `clientReservationActions.test.ts` — anulimi nga klienti, kërkesa për ndryshim datash (`Pending` → `Approved`/`Rejected`).
- `reservationConfirm.test.ts` — detyrimi i konfirmimit nga Admini para nisjes së qirasë (`sp_start_rental`), filtri `confirmed`, refuzimi me arsye (`decline`).
- `clientOnlineCheckout.test.ts` — pagesa online e depozitës/balancës pas konfirmimit nga Admini dhe kontrolli i kufijve financiarë.
- `clientInvoices.test.ts` — leximi i faturave dhe rreshtave të faturës nga klienti pronar dhe bllokimi i qasjes ndër-klient.
- `financeLedgers.test.ts` — filtrimi me datë në pagesa/fatura, përmbledhjet dhe lëshimi në masë (*batch issue*) me RBAC.
- `fleetCalendar.test.ts` — kalendari i flotës me mbivendosjet e rezervimeve, mirëmbajtjet, ngarkesën dhe kufizimin sipas degës.
- `conditionReports.test.ts` — raportet e gjendjes (`Pickup`/`Return`), fotot dhe izolimi sipas degës.
- `verification.test.ts` — ngarkimi i dokumenteve, datat e patentë-shoferit, aprovimi/refuzimi dhe trigger-at e databazës.
- `passwordResetAndEmail.test.ts` — resetimi i fjalëkalimit (klient & staf), hash-imi SHA-256 i token-it, përdorimi i vetëm, skadimi, preferenca `bookingEmails` dhe `emaillog`.
- `rateLimiting.test.ts` — kufizimi i normës sipas aktorit/IP-së, izolimi i kuotave dhe refuzimi `413 FILE_TOO_LARGE` për ngarkime > 5 MB.
- `notificationsBell.test.ts` — numëruesit e njoftimeve për Admin/Staff dhe gjendja e leximit (`notificationsReadAt`) për klientin.
- `storageService.test.ts` — gjenerimi i emrave UUID dhe ruajtja e mediave në driver-in aktiv.

### 2.3 Matrica e Rasteve të Testimit (Rastet Pozitive & Rastet Kufitare / Gabimet)

| ID | Skenari | Endpoint / Moduli | Rezultati i Pritur | Statusi |
| :--- | :--- | :--- | :--- | :--- |
| **T01** | Hyrje e vlefshme (Klient & Staf) | `POST /auth/login`, `POST /client/auth/login` | Lëshohet JWT me `tokenType`, fjalëkalimi verifikohet me `bcrypt`, `failedLoginCount = 0`. | **PASS** |
| **T02** | Fjalëkalim i gabuar / Bllokim brute-force | `sp_login_failed`, `sp_client_login_failed` | Kthehet `401`; pas 5 dështimeve aktivizohet bllokimi i përkohshëm (`lockedUntil`, `403`). | **PASS** |
| **T03** | Krijim rezervacioni me fusha ose data të pavlefshme | `POST /client/account/reservations` | Refuzohet nga validimi Zod (`400 VALIDATION_ERROR`) pa thirrur `sp_create_reservation`. | **PASS** |
| **T04** | Tentativë për double-booking të së njëjtës veturë | `sp_create_reservation` + triggers | Databaza refuzon mbivendosjen (`SQLSTATE 45000` → `400 BUSINESS_RULE_VIOLATION` / konflikt). | **PASS** |
| **T05** | Klient A tenton të shohë faturën e Klientit B | `GET /client/account/invoices/:id` | Kërkesa refuzohet (`404 Not Found`); token-i i klientit nuk mund të aksesojë as rrugët e stafit (`403`). | **PASS** |
| **T06** | Employee pa leje tenton të konfirmojë ose të shohë Admin | `POST /reservations/:id/confirm`, `GET /admin/*` | Middleware `requireAdmin()` / `requirePermission()` bllokon kërkesën me `403 FORBIDDEN`. | **PASS** |
| **T07** | Nisja e qirasë ose pagesa online para konfirmimit nga Admini | `POST /reservations/:id/start`, `POST .../pay` | Bllokohet me `400 BadRequest` derisa `confirmedAt` të plotësohet nga administratori. | **PASS** |
| **T08** | Kërkesë për ndryshim datash & aprovim nga Admini | `POST .../date-change`, `POST .../approve` | Përditëson datat e rezervimit dhe gjeneron email + njoftim tek klienti. | **PASS** |
| **T09** | Harresë fjalëkalimi për email jo-ekzistues | `POST /auth/forgot-password`, `POST /client/auth/forgot-password` | Kthen përgjigje uniforme `200 OK` pa krijuar token dhe pa zbuluar nëse llogaria ekziston. | **PASS** |
| **T10** | Ripërdorim i token-it ose token i skaduar për reset | `POST .../reset-password` | Refuzohet me `400` (`Invalid or expired password reset link`); token-i ruhet vetëm si SHA-256. | **PASS** |
| **T11** | Çaktivizim i emaileve promovuese/rezervimi (`bookingEmails: false`) | `PATCH /client/account/preferences` | Njoftimet e verifikimit/rezervimit shënohen `skipped_opt_out`, ndërsa resetimi i sigurisë dërgohet rregullisht. | **PASS** |
| **T12** | Tejkalim i limitit të regjistrimit (kërkesa e 11-të brenda 15 min) | `POST /client/auth/register` | Kthen `429 Too Many Requests` (`code: RATE_LIMITED`) me header-at `RateLimit-Limit: 10`. | **PASS** |
| **T13** | Izolim i kuotës së upload-it mes dy përdoruesve në të njëjtën IP | `createUploadLimiter` | Klienti `101` merr `429` pas tejkalimit të limitit, ndërsa Klienti `202` vazhdon normalisht (`201`). | **PASS** |
| **T14** | Ngarkim skedari mbi limitin 5 MB | `POST /uploads/image`, `POST .../upload-document` | `MulterError (LIMIT_FILE_SIZE)` mapohet pastër në `413 FILE_TOO_LARGE` në vend të `500`. | **PASS** |
| **T15** | Tentativë fshirjeje e entitetit të përdorur në FK (p.sh. qytet/model) | `DELETE /admin/*`, `errorHandler` | MySQL errno `1451` mapohet në `409 IN_USE` me mesazh të kuptueshëm për UI. | **PASS** |
| **T16** | Leximi i njoftimeve nga klienti ("Mark all read") | `GET & POST /client/account/notifications/read` | Përditëson `notificationsReadAt`, duke ulur `unreadCount` në `0` në mënyrë persistente. | **PASS** |

### 2.4 Gabimet Reale të Gjetura dhe Mënyra si Janë Rregulluar

1. **Çmimi statik në modalin e veturës (`CarDetailModal.tsx`)**: kur përdoruesi hapte veturën dhe ndryshonte datat ose pikën e dorëzimit, totali mbetej i fiksuar në vlerën fillestare. **Zgjidhja:** u implementua rillogaritja dinamike live përmes `/public/booking-quote` dhe `/client/account/reservations/quote` duke unifikuar llogaritjen e ditëve, tarifën one-way, zbritjen e lojalitetit/promo dhe shtesat para thirrjes së `sp_create_reservation`.
2. **Nisja e qirasë pa aprovim administrativ (`reservations.service.ts`)**: rezervimet me status `Pending` mund të kaloheshin në `Active` direkt nga stafi para konfirmimit të adminit. **Zgjidhja:** u shtua `confirmedAt`/`confirmedByUserID`, modal i posaçëm për refuzim të arsyetuar (`declineReservation` pa penalitet anulimi) dhe verifikim i detyrueshëm para `sp_start_rental`.
3. **Gabim `500` për skedarë të mëdhenj & mungesë e Rate Limiting në Client Auth**: `MulterError` (`LIMIT_FILE_SIZE`) binte në `500 INTERNAL_ERROR`, ndërsa `/client/auth/login`, `/register`, `/check-availability` dhe pikat e ngarkimit nuk kishin kufizime. **Zgjidhja:** mapim eksplicit në `413 FILE_TOO_LARGE` te [errorHandler.ts](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/backend/src/middleware/errorHandler.ts) dhe aplikim i middleware-it nga [rateLimit.ts](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/backend/src/middleware/rateLimit.ts) *përpara* se `multer` të lexojë skedarin në RAM.
4. **Metadata Lock në MySQL gjatë ekzekutimit paralel të testeve (`schemaUpdates.ts`)**: ekzekutimi i `CREATE TABLE` / `ALTER TABLE` në nisje paralelisht nga disa worker-a të `node --test` shkaktonte bllokim (MDL lock) mbi tabelën `client`. **Zgjidhja:** verifikim paraprak në `information_schema.TABLES`/`COLUMNS` për të shmangur DDL-të e panevojshme dhe shtimi i hapit sekuencial `npm run db:ensure` në [backend/package.json](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/backend/package.json) para `node --test`.

---

## 3. Siguria dhe Konfigurimi (`Siguria & Konfigurimi`)

| Kontrolli i Sigurisë | Implementimi Konkret në Sistem | Skedarët Kryesorë |
| :--- | :--- | :--- |
| **Ruajtja e fjalëkalimeve** | Hashing me `bcryptjs` (kosto 12 në regjistrim, reset dhe ndryshim fjalëkalimi; kosto 10 në krijim/reset nga Admin); DB `CHECK` constraint në `user`/`client` refuzon çdo string jo-`bcrypt`. | `auth.service.ts`, `clientAuth.service.ts`, `admin.service.ts`, `passwordReset.service.ts` |
| **Resetimi i fjalëkalimit** | Token 32-byte (`crypto.randomBytes`), ruhet vetëm hash-i SHA-256 (`tokenHash`), skadim `30` minuta, single-use brenda transaksioni, pastrimi i lockout-it pas reset-it, përgjigje uniforme `200` (anti-enumeration). | [passwordReset.service.ts](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/backend/src/modules/auth/passwordReset.service.ts), [email.service.ts](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/backend/src/modules/notifications/email.service.ts) |
| **Menaxhimi i Secrets** | Të gjitha `.env` dhe `.env.*` janë të bllokuara në [.gitignore](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/.gitignore); në Git ruhen vetëm `.env.example`. Konfigurimi validohet me `zod` në nisje (`env.ts`). | [backend/.env.example](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/backend/.env.example), [env.ts](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/backend/src/config/env.ts) |
| **Validimi i Input-it** | Middleware `validate({ body, query, params })` me Zod në çdo rrugë, query të parametrizuara SQL (`mysql2`), pastrim SVG në upload (`sanitizeSvg`), HTML escaping (`escapeHtml`) në shabllonet e emaileve. | `validate.ts`, `uploads.routes.ts`, `email.service.ts` |
| **Autentikimi & Autorizimi (RBAC)** | Ndarje e qartë `tokenType: 'staff'` vs `'client'` (`authenticate` vs `authenticateClient`); lejet lexohen nga `view_rolepermission` dhe kontrollohen në backend me `requireAdmin()` / `requirePermission()`; izolim sipas `branchID` dhe `clientID`. | `middleware/auth.ts`, `admin.routes.ts`, `reservations.routes.ts` |
| **Mbrojtja HTTP & Rate Limiting** | `helmet()` (security headers), CORS i kufizuar sipas `CORS_ORIGIN`, `express.json({ limit: '1mb' })`, dhe `express-rate-limit` në auth (`30/15m` login, `10/15m` register, `60/15m` availability, `15/15m` reset) dhe upload (`40/15m` klient, `60/15m` staf). | [app.ts](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/backend/src/app.ts), [rateLimit.ts](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/backend/src/middleware/rateLimit.ts) |

---

## 4. Deployment, Versioni Beta & Udhëzimet e Ekzekutimit

### 4.1 Vlerësim Realist ("Localhost nuk është deployment")

Aktualisht, versioni Beta ekzekutohet dhe testohet në mënyrë të riprodhueshme lokalisht përmes tre shërbimeve të ndara (`Backend API` në `:4000`, `Client Portal` në `:5173`, `Business POS` në `:5174`) me databazë **MySQL 8**, opsion ruajtjeje **Cloudflare R2** (`STORAGE_DRIVER=r2`) ose disk lokal (`./uploads`), dhe dërgim SMTP përmes `nodemailer` (ose `emaillog` fallback në zhvillim).

**Kufizimi aktual:** Projekti ende nuk ka një URL publike prodhimi (`Dockerfile`, `docker-compose.yml` dhe hostim cloud mbeten punë të planifikuara para prezantimit final), prandaj ekzekutimi i riprodhueshëm është dokumentuar qartë më poshtë dhe në [README.md](file:///c:/Users/tumer/Desktop/UPZ/Tumerkan-Bakic---UPZ---Rent-a-car/README.md).

### 4.2 Parakushtet dhe Konfigurimi

- **Node.js** (v20+ / testuar me v26.13.1) & **npm**
- **MySQL Server 8.x** me skemën e importuar të projektit (`sp_*`, `fn_*`, `view_*`, triggers)
- Kopjoni `.env.example` në `.env` për secilin modul:
  - `backend/.env`: kredencialet MySQL (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`), `JWT_SECRET` (min. 16 karaktere), `CORS_ORIGIN`, opsionalisht `STORAGE_DRIVER=r2` + çelësat R2 nga `.env.example`, si dhe variablat e mbështetura nga `env.ts` (`CLIENT_PORTAL_URL`, `BUSINESS_PORTAL_URL`, `SMTP_*`, `TRUST_PROXY`; nëse mungon `SMTP_HOST`, emailet ruhen në `emaillog`).
  - `frontend-client/.env` dhe `frontend-business/.env`: `VITE_API_BASE_URL=http://localhost:4000/api/v1`.

### 4.3 Komandat e Nisjes, Build-it dhe Testimit

```powershell
# 1. Instalimi i varësive (për secilin folder)
cd backend; npm.cmd install
cd ..\frontend-client; npm.cmd install
cd ..\frontend-business; npm.cmd install

# 2. Përditësimi i tabelave shtesë (passwordreset, emaillog, kolona në client) & Testimi i Backend-it
cd ..\backend
npm.cmd test

# 3. Verifikimi i build-eve të Frontend-it
cd ..\frontend-client; npm.cmd run build
cd ..\frontend-business; npm.cmd run build

# 4. Nisja në zhvillim (në 3 terminale të veçanta)
cd backend; npm.cmd run dev              # http://localhost:4000
cd frontend-client; npm.cmd run dev      # http://localhost:5173
cd frontend-business; npm.cmd run dev    # http://localhost:5174
```

---

## 5. Lista e Punëve të Hapura para Dorëzimit Final

1. **Krijimi i folderit të verzionuar të migrimeve SQL (`backend/migrations/`)**: eksportimi eksplicit i të gjitha ndryshimeve skematike (`fileReference`, `confirmedAt`, `dateChange*`, `carimage`, `passwordreset`, `emaillog`, `bookingEmails`, `notificationsReadAt`) në skripta të renditura SQL për ngritje nga zero me një komandë.
2. **Containerizimi & Public Cloud Deployment**: shtimi i `Dockerfile`, `docker-compose.yml` (MySQL 8 + Backend API + Nginx për dy aplikacionet React) dhe publikimi në një URL publike beta me HTTPS.
3. **CI Pipeline (`GitHub Actions`)**: automatizimi i `npm test` dhe `npm run build` në çdo `push` / `pull request`.
4. **Testim i Automatizuar E2E në Frontend**: shtimi i testeve Playwright për rrjedhat kritike (kërkimi → rezervimi → konfirmimi Admin → pagesa online → printimi i faturës) duke plotësuar suite-n e backend-it.
5. **Konfigurimi i SMTP Real në Prodhim & Përditësimi i `README.md`**: pasqyrimi i variablave të reja (`SMTP_*`, `CLIENT_PORTAL_URL`, `BUSINESS_PORTAL_URL`, `TRUST_PROXY`) në `.env.example` dhe `README.md`.

---

## 6. Përgatitje për Pyetjet Tipike të Raportit 4

- **Si e dini që funksionaliteti punon edhe në rastet jo ideale?**  
  Suite-a `backend/src/__tests__/` teston drejtpërdrejt skenarët e dështimit: bllokimin e mbivendosjes së rezervimeve, gabimet Zod (`400`), mos-autorizimin ndër-role dhe ndër-klient (`401`/`403`/`404`), refuzimin e nisjes së qirasë para konfirmimit, ripërdorimin ose skadimin e token-it të reset-it, tejkalimin e rate limit-it (`429`) dhe skedarët mbi 5 MB (`413`).
- **Cili bug ka ndryshuar mënyrën si e keni implementuar një pjesë?**  
  Dy raste kryesore: (1) DDL-ja paralele gjatë testeve shkaktoi Metadata Lock në MySQL, gjë që na shtyu të kontrollojmë `information_schema` dhe të ndajmë hapin `db:ensure`; (2) `LIMIT_FILE_SIZE` i Multer-it prodhonte `500` dhe rate limiter-i duhej vendosur *para* `multer` që kërkesat e bllokuara të mos konsumojnë memorien RAM.
- **Ku ruhen secrets dhe si kontrollohen permissions?**  
  Secrets mbahen vetëm në `.env` lokal të listuar në `.gitignore` dhe validohen me Zod në `env.ts`. Permissions kontrollohen në çdo request në backend përmes JWT (`authenticate`/`authenticateClient`), lejeve të ngarkuara nga `view_rolepermission` (`requireAdmin`/`requirePermission`), filtrave sipas `branchID` dhe kontrollit të pronësisë `clientID`.
- **Çfarë duhet të bëjë dikush tjetër për ta ekzekutuar projektin?**  
  Të importojë skemën MySQL 8, të krijojë skedarët `.env` sipas `.env.example`, të ekzekutojë `npm install` në të tre folderët dhe të nisë `npm run test` ose `npm run dev`.

---

## 7. Checklist e Dorëzimit — Raporti Teknik 4

- [x] **Prezantimi teknik me versionin Beta** — Seksioni 1 dhe drafti i sllajdeve 69–82 më poshtë.
- [x] **Repository i përditësuar** — histori e vazhdueshme commit-esh (`dcc6c8c` → `ef42b10`).
- [x] **Evidencë e testimit** — 16 skedarë testimi (`36` teste backend), matrica T01–T16 dhe build-et e verifikuara të frontend-it.
- [x] **Udhëzime të sakta për ekzekutim (dhe statusi i deployment-it)** — seksioni 4.1–4.3 me transparencë të plotë për gap-in e prodhimit cloud.
- [x] **Përmbledhje e problemeve të hapura para finales** — seksioni 5 me 5 pika konkrete.

---

## 8. Draft i Gatshëm për Prezantim (`SECTION 04 · Slides 69–82`)

> *Ky seksion është strukturuar sipas formatit dhe gjuhës së Seksioneve 01–03 (Sllajdet 1–68) në Google Slides, gati për t'u shtuar më pas si Pjesa 4.*

### Slide 69 — Section Cover
- **Section Tag:** `04 · SECTION 04`
- **Title:** `Testing, Security, Deployment & Beta Release`
- **Subtitle:** `Verification across 36 automated tests, hardening controls, bug fixes, and final roadmap`

### Slide 70 — Section 04 Contents (`69+ / 82`)
- `01` **Beta Milestones (Post–Section 03)** — Booking parity, POS calendar & approvals, recovery, rate limiting & alerts (Slides 71–73)
- `02` **Automated Testing & Edge Cases** — 16 test files (`36` tests), positive & failure matrices (Slides 74–76)
- `03` **Real Bugs Found & Fixed** — Quote sync, confirmation gates, Multer `413` & MySQL MDL lock (Slide 77)
- `04` **Security & Access Hardening** — Password reset, rate limits, RBAC, secrets & input validation (Slides 78–79)
- `05` **Deployment, Execution & Open Roadmap** — Reproducible local setup vs. cloud deployment gaps (Slides 80–82)

### Slide 71 — Beta Evolution: Database & Core Metrics
- **Stats Callouts:** `41` Base Tables (`+3`), `59` Foreign Keys (`+2`), `48` Triggers (`+1`), `37` Procedures (`+3`), `28` Views (`+1`), `13` Functions
- **Live Seeded Dataset:** `160` Vehicles · `5` Branches · `122` Clients · `340` Reservations
- **New Infrastructure Tables:** `carimage`, `passwordreset`, `emaillog` + workflow columns on `reservation`, `verification`, `client`

### Slide 72 — Beta Stabilization: Client Portal Parity (`1.1–1.5`)
- **01 · Dynamic Quote & Extras:** Live `/booking-quote` recalculation with `rentalextra` items, loyalty %, promo codes & one-way fees
- **02 · Results Pagination & Checkout:** Paginated `/results` grid + post-confirmation online deposit & balance settlement
- **03 · Self-Service Docs & Invoices:** Cancel/date-change request workflow, client invoice detail view, print sheets & CSV export

### Slide 73 — Beta Stabilization: POS Productivity & Alerts (`2.1–2.4`, `3.1–3.3`)
- **01 · Dispatcher Tools:** Fleet Availability Calendar (`view`), Admin Booking Confirm/Decline modal & Date-Change approval queue
- **02 · Finance & Handover:** Date-range filters, batch invoice issuance & printable vehicle condition inspection reports
- **03 · Comms & Alerts:** Forgot/Reset Password + Nodemailer/`emaillog` outbox + live Staff & Client Notifications Bell

### Slide 74 — Automated Testing Architecture (`backend` & `frontend`)
- **Backend (`npm test`):** `tsc` + sequential `db:ensure` + `node --test` across **16 files / 36 tests** against live Express HTTP & MySQL 8
- **Frontends (`npm run build`):** Type-checked (`tsc -b`) and bundled (`vite build`) for both `frontend-client` and `frontend-business`
- **Commit History (`git log`):** Incremental feature and stabilization commits (`dcc6c8c` → `ef42b10`)

### Slide 75 — Test Cases Table (1/2): Auth, RBAC & Booking Rules (`T01–T08`)
- Covers: Valid JWT login (`T01`), brute-force lockout (`T02`), invalid booking Zod rejection (`T03`), MySQL double-booking block (`T04`), cross-client invoice isolation (`T05`), Admin RBAC guard `403` (`T06`), confirmation gate before rental start/checkout (`T07`), date-change approval & email dispatch (`T08`).

### Slide 76 — Test Cases Table (2/2): Recovery, Rate Limits & Edge Cases (`T09–T16`)
- Covers: Non-enumerating forgot-password `200` (`T09`), SHA-256 token single-use & expiry `400` (`T10`), `bookingEmails` opt-out honoring security emails (`T11`), registration rate limit `429 RATE_LIMITED` (`T12`), actor-isolated upload limits (`T13`), Multer >5 MB `413 FILE_TOO_LARGE` (`T14`), FK delete protection `409 IN_USE` (`T15`), client notification read persistence (`T16`).

### Slide 77 — Real Bugs Discovered & Fixed During Stabilization
- **01 · Stale Car Modal Quote:** Added reactive re-quote triggers on date, branch, promo & extra changes (`CarDetailModal.tsx`)
- **02 · Unconfirmed Rental Start:** Added `confirmedAt` gate, Admin confirm/decline workflow & `sp_start_rental` pre-check
- **03 · Multer 500 & Pre-Upload Flood:** Mapped `LIMIT_FILE_SIZE` to `413` and placed `createUploadLimiter` ahead of `multer`
- **04 · Parallel Test MySQL MDL Lock:** Added `information_schema` guards (`schemaUpdates.ts`) and sequential `db:ensure` step

### Slide 78 — Security Audit: Auth, Secrets & Recovery
- **01 · Password Hygiene:** `bcryptjs` hashing enforced by DB `CHECK` constraints; SHA-256 single-use 30-min reset tokens clearing locks
- **02 · Secrets Management:** `.env` files gitignored cleanly; strict `zod` startup env validation (`env.ts`) + `.env.example` templates
- **03 · Upload & Mail Safety:** 5 MB upload cap, MIME allowlists, SVG script/handler sanitization & HTML-escaped email templates

### Slide 79 — Security Audit: Authorization, Middleware & Rate Limiting
- **01 · Separate Auth Realms:** Strict `tokenType` (`staff` vs `client`), `view_rolepermission` RBAC & `branchID`/`clientID` scoping
- **02 · Rate Limiting (`express-rate-limit`):** Staff/Client Login (`30/15m`), Register (`10/15m`), Availability (`60/15m`), Reset (`15/15m`), Uploads (`40` client / `60` staff per 15m)
- **03 · Network Hardening:** `helmet()` headers, configurable `CORS_ORIGIN`, `1mb` JSON limit & `TRUST_PROXY` support

### Slide 80 — Reproducible Execution & Configuration Guide
- **Local Services:** Backend (`:4000`), Client Portal (`:5173`), Business POS (`:5174`) + MySQL 8
- **Optional Cloud Services:** Cloudflare R2 (`STORAGE_DRIVER=r2`) & SMTP (`SMTP_HOST` / `emaillog` fallback)
- **Single-Command Checks:** `cd backend && npm test` · `cd frontend-client && npm run build` · `cd frontend-business && npm run build`

### Slide 81 — Deployment Status & Open Items Before Final Defense
- **Honest Status (`Localhost ≠ Deployment`):** Full stack verified locally; public cloud deployment pending before Final Defense
- **Remaining Roadmap:**
  1. Versioned SQL migration scripts under `backend/migrations/`
  2. `Dockerfile` + `docker-compose.yml` + Nginx reverse proxy & public beta URL
  3. GitHub Actions CI (`npm test` + `npm run build`) & frontend Playwright E2E suite
  4. Sync `.env.example` (`SMTP_*`, `CLIENT_PORTAL_URL`, `BUSINESS_PORTAL_URL`, `TRUST_PROXY`) & live SMTP credentials

### Slide 82 — Closing & Defense Readiness
- **Title:** `Ready for Technical Defense`
- **Checklist Highlights:** `36/36` Backend Tests Passing · Both React Apps Building Cleanly · DB & API Hardened · Full Technical Traceability
