# Demo accounts

## Customers (created by `V5__demo_customers_and_orders.sql`)

All three use the password **`Demo@2026`**. These are throw-away demo accounts, not secrets;
only the BCrypt hash is stored in the database.

| Email | What the account shows |
|---|---|
| lina.haddad@example.com | 2 delivered orders: an old one (2024) with **expired** warranties and a recent one with active warranties |
| omar.khalil@example.com | A full custom PC bought as parts (8 parts, delivered) + a small order that is **shipped** |
| sara.mansour@example.com | A **cancelled** order (points taken back), a **placed** order, and one **saved ForgeAI build** |

Points rule: **1 point per whole dollar** of the order total. A cancelled order gets its points
removed with a negative `ORDER_CANCELLED` entry in `point_transactions` (V5 wrote these as
`ADMIN_ADJUSTMENT`; V7 corrected them). `ADMIN_ADJUSTMENT` is only for manual changes by an
admin, which never belong to an order.

## Admin

The admin account is **not** in any SQL file. `AdminAccountInitializer` creates it the first time
the app starts with these environment variables set:

```powershell
$env:ADMIN_EMAIL = "admin@futuretech.local"
$env:ADMIN_PASSWORD = "choose-a-strong-password"
```

If the variables are not set, no admin is created. Once the account exists, changing the
variables does nothing; the password is changed through the app (or by deleting the row).

## Staff

`staff.demo@example.com` / **`Staff@2026`**. Not in any SQL file: the admin creates staff accounts
on `/admin/staff` (as on a real store). Create it there once on a fresh database. Staff can ship and
deliver orders, restock products and look up customers, but can't cancel orders, change products,
adjust points, see sales figures or shop.

## Test customer (smoke test)

`qa.tester@example.com` / **`QaTester@2026`**, created by `tools/smoke/smoke-test.mjs` on its first run.
Its orders are test orders that the script cancels again.

## Before the demo

Run these against the running backend (start it first; `ADMIN_EMAIL` / `ADMIN_PASSWORD` loaded from `.env`):

```bash
set -a && . <(grep -E '^ADMIN_(EMAIL|PASSWORD)=' .env | tr -d '\r') && set +a
node tools/smoke/smoke-test.mjs http://localhost:8080          # every main flow works (about 1 min with ForgeAI)
node tools/smoke/demo-orders.mjs http://localhost:8080         # ~15 fresh orders, so the dashboard shows today's sales
```

The demo orders are kept (stock goes down, points and warranties go up), which is the point. Run the
demo-orders script once, on the day.

If the smoke test prints `NOTE Gemini did not answer`, the Gemini free tier is busy. ForgeAI still works:
the rule engine builds the PC. To skip Gemini for the whole demo (instant answers, no internet needed),
add `FORGE_AI_MODE=rules` to `.env` and restart the backend; remove it afterwards.

Points: the demo customers' existing points can be spent at checkout right away (100 points = $1, at most 20% of
an order, from 500 points). Points from new orders wait 30 days after delivery; to show the whole cycle live,
set `POINTS_PENDING_DAYS=0` in `.env` (then they become usable as soon as the admin marks the order delivered).
