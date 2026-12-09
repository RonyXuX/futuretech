# FutureTech REST API

Base URL: `http://localhost:8080` (the Angular dev server forwards `/api` there). All bodies are JSON.
Logged-in calls send `Authorization: Bearer <accessToken>` (from login/register/refresh; valid 15 min).
Who may call what is explained in [security.md](security.md); ForgeAI in [forgeai.md](forgeai.md).

Ready-made requests: [postman/FutureTech.postman_collection.json](postman/FutureTech.postman_collection.json)
(Postman) and `api-tests.http` in the project root (VS Code REST Client). End-to-end check of every flow:
`tools/smoke/smoke-test.mjs`.

**Access:** G = guest (everyone), U = any logged-in user, C = customer, S = staff or admin, A = admin only.

## Errors

Every error is a Problem Details object (RFC 9457):

```json
{ "status": 400, "title": "Bad Request", "detail": "Some fields are invalid.",
  "errors": { "shipping.city": "must not be blank" } }
```

| Status | Meaning here |
|---|---|
| 400 | Invalid input; `errors` names each field (dot paths like `payment.cardNumber`) |
| 401 | Not logged in, token expired or wrong password |
| 403 | Logged in but not allowed (e.g. staff cancelling an order), or account disabled |
| 404 | Not found, including other people's orders and builds |
| 409 | Conflict: not enough stock, email already used, order can't move to that status, 20-build limit |
| 422 | Valid request that can't be done: a broken build sent to the optimizer (`problems` lists why) |
| 423 | Account locked after 5 wrong passwords (`Retry-After`) |
| 429 | Too many logins or ForgeAI requests (`Retry-After`) |
| 503 | Not used by `/recommend` any more: when Gemini fails, the rule engine builds the PC |

Lists are paged: `?page=0&size=20` (max 100) and answer
`{ content, page, size, totalElements, totalPages }`.

## Auth and profile

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/api/auth/register` | G | `{email, password, firstName, lastName, phone?}` -> 201 + token + refresh cookie |
| POST | `/api/auth/login` | G | `{email, password}` -> `{accessToken, tokenType, expiresInSeconds, user}` |
| POST | `/api/auth/refresh` | G | uses the HttpOnly `refresh_token` cookie; rotates it |
| POST | `/api/auth/logout` | G | ends this device's session (204) |
| POST | `/api/auth/forgot-password` | G | `{email}` -> always 204 |
| POST | `/api/auth/reset-password` | G | `{token, newPassword}` -> 204; logs out every device |
| GET | `/api/me` | U | the logged-in user (incl. `role`, `pointsBalance`) |
| PUT | `/api/me` | U | `{firstName, lastName, phone}` (email can't change) |
| PUT | `/api/me/password` | U | `{currentPassword, newPassword}`; logs out every device |
| GET | `/api/me/points` | U | `balance`, `available`, `pending`, `nextAvailableAt`, `history` (each entry with `availableAt`) |
| GET | `/api/me/points/usable?subtotal=` | U | what the checkout may offer: `available`, `maxUsable`, `maxDiscount`, `minimumToUse`, `maxPercent`, `pointsPerDollar` |
| GET | `/api/me/warranties` | U | ACTIVE first, with days left |

Passwords: 8-72 characters, at least one letter and one digit.

## Catalog

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/api/health` | G | `{status: "UP"}` |
| GET | `/api/categories` | G | 12 categories (`slug` is used in URLs) |
| GET | `/api/products` | G | filters: `search`, `category` (slug), `type`, `brand`, `minPrice`, `maxPrice`, `inStock`; `sort` = NEWEST (default), PRICE_ASC, PRICE_DESC, NAME, PERFORMANCE; paged |
| GET | `/api/products/brands?category=` | G | brands sold in a category |
| GET | `/api/products/{id}` | G | details + typed `specs`; hidden products 404 |
| GET | `/api/models` | G | shared ForgeAI builds, newest first (paged, 12) |
| GET | `/api/models/{id}` | G | parts, compatibility report, `available` (all parts in stock) |

## Orders (fake checkout)

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/api/orders` | C | see below -> 201; stock, warranties and points in one transaction |
| GET | `/api/orders` | U | my orders, newest first |
| GET | `/api/orders/{id}` | U | one of my orders with warranty end dates |
| POST | `/api/orders/{id}/cancel` | U | only while PLACED: stock back, warranties removed, earned points taken back, spent points given back |

```json
{
  "items": [{ "productId": 12, "quantity": 2 }],
  "shipping": { "fullName": "Lina Haddad", "address": "12 Hamra Street", "city": "Beirut", "phone": "+961 70 123 456" },
  "payment": { "cardNumber": "4242 4242 4242 4242", "expiry": "12/30", "cvc": "123" },
  "pointsToUse": 1850
}
```

Prices come from the database, never from the request. The card is only format-checked (Luhn, MM/YY not in
the past, 3-4 digit CVC) and never stored. Max 10 of one product, 50 different products.

Points: 1 per whole dollar **paid**. `pointsToUse` is optional: 100 points = $1, at least 500, at most 20% of
the items, only available points (400 on `pointsToUse` otherwise). Earned points are pending until
`POINTS_PENDING_DAYS` (default 30) after the admin marks the order DELIVERED. Orders return `subtotalAmount`
(the items), `pointsUsed`, `pointsDiscount` and `totalAmount` (what was paid).

## ForgeAI

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/api/forge/check` | G | `{items:[{productId, quantity}]}` -> `compatible`, `complete`, `errors`, `warnings`, `missingParts`, `estimatedWattage`, `totalPrice` |
| POST | `/api/forge/optimize` | G | `{items, useCase?, budget?}` -> cheaper swaps + `optimized` build; 422 if the build has errors |
| POST | `/api/forge/recommend` | U | `{budget, useCase, preferences?}` -> one checked build + trade-offs (10-80 s with Gemini, under 1 s from the rule engine); `buildSource` AI or RULES |
| POST | `/api/forge/advise` | U | `{items, useCase?, budget?}` -> AI + rule trade-offs for your build |
| GET | `/api/forge/quota` | U | `{limit, remaining, resetsInSeconds}`; asking uses nothing |

`useCase`: GAMING, EDITING, STREAMING, PROGRAMMING, OFFICE, GENERAL. `recommend` and `advise` share the
10-per-hour limit.

## Saved builds

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/api/builds` | U | `{name, useCase?, budget?, items, source?, visibility?}` -> 201 (max 20 per user) |
| GET | `/api/builds` | U | my builds |
| GET | `/api/builds/{id}` | U | parts + a fresh compatibility report |
| PUT | `/api/builds/{id}` | U | replaces name, parts, visibility |
| DELETE | `/api/builds/{id}` | U | 204 |

`visibility`: PRIVATE (default), ANONYMOUS, NAMED. Sharing needs a compatible, complete build.
`source`: MANUAL (default) or AI.

## Admin area

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/api/admin/dashboard` | S | counts, sales (today / 7 / 30 days; `null` for staff), top sellers, low stock, latest orders |
| GET | `/api/admin/orders?status=&search=` | S | search = order number (`41` or `#41`) or customer email/name |
| GET | `/api/admin/orders/{id}` | S | with customer and address |
| PATCH | `/api/admin/orders/{id}/status` | S (cancel: A) | `{status}`: PLACED -> SHIPPED -> DELIVERED, PLACED -> CANCELLED |
| GET | `/api/admin/customers?search=` | S | email or full name |
| GET | `/api/admin/customers/{id}` | S | contact, orders, points history |
| POST | `/api/admin/customers/{id}/points` | A | `{amount}` (+/-, never below 0) |
| GET | `/api/admin/products?search=&category=&active=` | S | includes hidden products |
| GET | `/api/admin/products/{id}` | S | includes `costPrice` for the admin only (left out for staff and in the shop) |
| POST | `/api/admin/products` | A | create with `specs: {kind, ...}` and `costPrice` (required) -> 201 |
| PUT | `/api/admin/products/{id}` | A | full update |
| PATCH | `/api/admin/products/{id}/active` | A | `{active}`: hide/show (products are never deleted) |
| POST | `/api/admin/products/{id}/stock` | S | `{amount}` added to the stock (negative removes; never below 0) |
| GET | `/api/admin/staff` | A | staff accounts |
| POST | `/api/admin/staff` | A | `{email, password, firstName, lastName}` -> 201 |
| PATCH | `/api/admin/staff/{id}/enabled` | A | `{enabled}`; disabling logs the account out |
| GET | `/api/admin/export/orders.csv?status=&search=&from=&to=` | A | CSV download, one row per order (from/to = days placed, `YYYY-MM-DD`, both included; from after to = 400 on `from`) |
| GET | `/api/admin/export/sales.csv?status=&search=&from=&to=` | A | CSV, one row per product line of those orders |
| GET | `/api/admin/export/products.csv?search=&category=&active=` | A | CSV, products with stock and visibility (hidden ones too) |
| GET | `/api/admin/export/customers.csv?search=` | A | CSV, customers with points, orders and total spent (cancelled orders left out) |
| GET | `/api/admin/export/sales-report.csv?from=&to=` | A | the sales report below as one CSV sheet (a titled section per table) |
| GET | `/api/admin/reports/sales?from=&to=` | A | sales report: summary vs the previous period of the same length, losses, categories, top / low-margin products, unsold stock, trend, insights |

Exports return `text/csv` (UTF-8 with a byte order mark, so Excel shows accents) as an attachment named
`futuretech-<kind>-<date>.csv`, with `Cache-Control: no-store`. Text starting with `= + - @` gets a `'` in front
(CSV injection: Excel would run it as a formula). Never exported: passwords, tokens, card details, shipping addresses.

Sales report (`from`/`to` = days placed, both included; default the last 30 days; at most 10 years; from after to = 400
on `from`). Cancelled orders are never sales. `netRevenue` = what customers paid (items minus points discounts),
`grossProfit` = netRevenue - cost of goods (`order_items.unit_cost`, copied at checkout). Category and product profit
is before points discounts. Trend: days up to 62 days, else weeks starting on Monday. `insights` are sentences written
by plain Java rules (growth, where profit comes from, best margin, best earner, discounts, cancellations, below-cost
sales, unsold stock, points owed).
