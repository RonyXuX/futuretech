# FutureTech

A web store for computers, PC parts and peripherals, with **ForgeAI**, a PC-building engine:
pick parts with live compatibility checking, let the AI suggest a complete build for a budget,
and find cheaper or faster alternatives. University senior project (2026).

![FutureTech](frontend/public/images/futuretech-banner.png)

## Features

- **Store**: catalog of 171 products with real specs, search, filters (category, brand, price, stock),
  product pages, cart, fake checkout (format-checked test card, no real payment), order history and cancelling.
- **Accounts**: register, login, forgot/reset password, profile, points (1 per dollar), warranty tracking per
  purchased item.
- **ForgeAI** ([how it works](docs/forgeai.md)):
  - *Builder*: choose parts; 10 plain-Java compatibility rules check the build live (socket, RAM type, RAM slots,
    PSU wattage, case size, GPU length, PSU size, cooler socket, cooler height, radiator fit).
  - *Recommend*: budget + use case -> Google Gemini picks a build from our catalog; Java validates it before it is
    shown, and sends the errors back once if it fails. If Gemini can't answer, a plain-Java rule engine builds
    the PC instead (under a second), so the page never ends in an error.
  - *Optimize / advise*: cheaper swaps that keep performance, or small upgrades worth the money.
  - *Saved builds* and *ForgeAI Models*: save up to 20 builds, share them in the shop.
- **Admin area**: dashboard (sales, top sellers, low stock), orders (search, ship, deliver, cancel), customers
  (points), products (create, edit, hide, restock), staff accounts.
- **Staff role**: ships orders and restocks, but can't cancel, change prices, see sales or adjust points.

## Tech stack

| Part | Technology |
|---|---|
| Backend | Java 21, Spring Boot 4.1, Spring Data JPA, Spring Security (JWT + refresh cookie), Flyway, Maven |
| Database | PostgreSQL 18 |
| Frontend | Angular 22, TypeScript, Angular Material 22 |
| AI | Google Gemini, free tier (official `google-genai` Java SDK) |
| Tests | JUnit 5 + Mockito (455 backend tests), Vitest (278 frontend tests), API smoke test |

## Architecture

```
Angular (localhost:4200)  --/api-->  Spring Boot (localhost:8080)  -->  PostgreSQL
                                          |
                                          +--> Google Gemini (ForgeAI recommendations only)
```

- Backend layers: `controller` (REST, DTOs) -> `service` (rules, transactions) -> `repository` (Spring Data JPA)
  -> `entity`. ForgeAI rules in `forge/rules`, AI clients in `forge/ai`.
- Database schema only through Flyway migrations (`backend/src/main/resources/db/migration`, V1-V11).
  ERD: [docs/erd.md](docs/erd.md).
- Frontend: `core` (HTTP services, auth, cart, models), `features/<page>` (lazy-loaded pages),
  `shared` (dialogs, skeletons, empty states). Two looks: green FutureTech store, orange ForgeAI pages.

## Running it locally

### 1. Requirements

- JDK 21 or newer, Node.js 22 or newer, PostgreSQL 18 (Maven comes with the project: `mvnw`).

### 2. Database

```sql
CREATE USER futuretech_app WITH PASSWORD 'choose-a-password';
CREATE DATABASE futuretech OWNER futuretech_app;
```

Flyway creates the tables and loads the catalog and demo data on the first start.

### 3. Settings

Copy `.env.example` to `.env` in the project root and fill in at least `DB_PASSWORD` and `JWT_SECRET`
(plus `ADMIN_EMAIL`/`ADMIN_PASSWORD` for the admin account and `GEMINI_API_KEY` for AI recommendations).
`.env` is git-ignored; secrets never go into the code.

### 4. Backend (port 8080)

- **VS Code**: run "Spring Boot-FutureTechApplication" (`.vscode/launch.json` loads `.env`).
- **PowerShell**:

  ```powershell
  Get-Content .env | ForEach-Object { if ($_ -match '^([A-Z_]+)=(.*)$') { Set-Item "env:$($matches[1])" $matches[2] } }
  cd backend; .\mvnw spring-boot:run
  ```

- **Git Bash**:

  ```bash
  set -a && . <(grep -E '^[A-Z_]+=' .env | tr -d '\r') && set +a
  cd backend && ./mvnw spring-boot:run
  ```

Check: <http://localhost:8080/api/health> answers `{"status":"UP"}`.

### 5. Frontend (port 4200)

```bash
cd frontend
npm install      # once
npx ng serve
```

Open <http://localhost:4200>. The dev server forwards `/api` to the backend (`proxy.conf.json`).

## Demo accounts

Customers `lina.haddad@example.com`, `omar.khalil@example.com`, `sara.mansour@example.com`, password
`Demo@2026`. Staff and admin: see [docs/demo-accounts.md](docs/demo-accounts.md). Test card for checkout:
`4242 4242 4242 4242`, any future expiry, any 3 digits.

## Tests

```bash
cd backend && ./mvnw test                     # 455 unit and web tests (no database or AI needed)
cd frontend && npx ng test --watch=false      # 278 component and service tests
node tools/smoke/smoke-test.mjs http://localhost:8080   # every main flow against the running app
```

The smoke test needs `ADMIN_EMAIL`/`ADMIN_PASSWORD` in the shell and cleans up after itself; see
[docs/demo-accounts.md](docs/demo-accounts.md#before-the-demo) for the demo-day steps.

## Documentation

| Document | Contents |
|---|---|
| [docs/forgeai.md](docs/forgeai.md) | Rule engine, optimizer, AI flow and its fallbacks |
| [docs/api.md](docs/api.md) | Every REST endpoint, access rules, error codes |
| [docs/security.md](docs/security.md) | Passwords, tokens, brute-force protection, roles, data protection |
| [docs/erd.md](docs/erd.md) | Database diagram and migration history |
| [docs/demo-accounts.md](docs/demo-accounts.md) | Demo logins and the before-the-demo steps |
| [docs/data-sources.md](docs/data-sources.md) | Where the product data comes from |
| [docs/postman/](docs/postman/) | Postman collection for manual API tests |

## Project structure

```
backend/    Spring Boot app (src/main/java/com/futuretech, Flyway migrations in src/main/resources/db/migration)
frontend/   Angular app (src/app/core, features, shared)
docs/       documentation
tools/      seed-data generator (seed), product photo converter (images), API smoke test and demo orders (smoke)
```

## Not included

No real payments (the checkout is simulated), no rewards shop (future work), single-server setup
(rate limits are kept in memory).
