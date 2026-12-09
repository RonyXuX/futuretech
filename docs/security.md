# FutureTech security design

Three independent layers protect logins. If one fails, the others still hold.

## Layer 1: passwords

- Stored only as **BCrypt** hashes. BCrypt is salted and slow on purpose, so a leaked hash is
  very expensive to crack.
- **Strong-password rule** on register: 8-72 characters, at least one letter and one digit.
  BCrypt ignores anything after 72 bytes, so longer passwords are refused.
- **No account discovery:**
  - "Wrong password" and "no such email" return the same message.
  - An unknown email still runs one BCrypt check, so both cases take the same time.
- Emails are compared in lowercase.

## Layer 2: tokens

| | Access token | Refresh token |
|---|---|---|
| What | Signed JWT (HS256) | 256-bit random string |
| Lifetime | 15 minutes | 7 days |
| Sent as | `Authorization: Bearer ...` header | `refresh_token` cookie: HttpOnly, SameSite=Strict, Path=/api/auth, Secure in production |
| Stored on the server | Nothing (stateless) | Only its **SHA-256 hash** (`refresh_tokens` table) |
| Revocable | No (it just expires quickly) | Yes: logout, rotation, theft detection |

- **Rotation:** every `/api/auth/refresh` uses up the old refresh token and issues a new one.
- **Theft detection:** if an already-used refresh token is presented, someone copied it.
  All sessions of that user are then ended.
- **JWT contents:**
  - Claims: `sub` = user id, `email`, `role`, `iat`, `exp`.
  - The signing key comes from the `JWT_SECRET` env var (at least 32 characters). The app
    refuses to start without it.
- **Why no CSRF tokens:**
  - API calls use the Bearer header, which browsers never add on their own.
  - The only cookie is SameSite=Strict and limited to `/api/auth`.

## Layer 3: brute-force protection

- **Per account:** 5 wrong passwords in a row lock the account for 15 minutes.
  - The response is `423 Locked` with a `Retry-After` header.
  - The correct password is also refused while locked.
- **Per IP address:** at most 10 attempts per minute each for login, register, forgot-password and reset-password.
  - The response is `429 Too Many Requests` with `Retry-After`.
  - This catches one machine trying many accounts.
  - It's kept in memory, which is fine for one server; several servers would need a shared store such as Redis.

## Disabled accounts

Staff accounts can be disabled by the admin (`users.enabled`, V10):

- Login fails with `403` (only after the correct password, so it reveals nothing to a guesser).
- Every refresh token and password-reset link of the account is cancelled at once.
- A refresh attempt is refused; forgot-password sends nothing.
- Known limit: an access token already issued stays valid until it expires (at most 15 minutes),
  because JWTs are checked without a database lookup.

## Password reset

- `POST /api/auth/forgot-password` always answers `204`, whether the email exists or not. The email is sent
  in the background (`@Async`), so both cases take the same time.
- The link holds a 256-bit random token; only its SHA-256 hash is stored (`password_reset_tokens`).
  It works once, for 30 minutes. A new link cancels older ones; at most one link per account per minute.
- A successful reset also lifts a login lock and logs the account out everywhere.
- Without `MAIL_HOST` (development) the link is written to the log with the user id, never the email.

## Authorization (who may do what)

Rules live in `SecurityConfig`, most specific first:

| URLs | Access |
|---|---|
| `GET /api/health`, `/api/categories/**`, `/api/products/**`, `/api/models/**` | Everyone |
| `POST /api/auth/**` | Everyone |
| `POST /api/forge/check`, `/api/forge/optimize` | Everyone (plain Java, no AI cost) |
| `/api/admin/staff/**`, adjusting points, creating/editing/hiding products | `ADMIN` only |
| `/api/admin/export/**` (CSV downloads: money and customers' contact details) | `ADMIN` only |
| `/api/admin/reports/**` (sales report: costs and profit) | `ADMIN` only; product cost prices are also left out of every staff and shop response |
| Cancelling an order from the admin area | `ADMIN` only (checked inside `AdminOrderController`) |
| Everything else under `/api/admin/**` | `ADMIN` or `STAFF` (staff see the dashboard without money figures) |
| `POST /api/orders` (checkout) | `CUSTOMER` only: store accounts don't shop |
| Everything else (orders, profile, saved builds, `/api/forge/recommend`, `/advise`, `/quota`) | Any logged-in user |

Other people's orders and saved builds answer `404`, not `403`, so ids can't be probed.

The logged-in user's id always comes from the verified JWT, never from the URL, so nobody can read
someone else's data by changing an id.

## Other data protection

- **Card details** (fake checkout): format-checked (Luhn, expiry, CVC) and then thrown away. They are never
  stored or logged; `Payment.toString()` prints `Payment[hidden]`. `spring.mvc.log-resolved-exception=false`
  keeps Spring from logging rejected request values (passwords, card numbers).
- **ForgeAI and Google Gemini:** the free tier lets Google use requests to improve its products, so Gemini
  receives only the catalog and the request (budget, use case, typed wishes, build parts), never a name,
  email, address or order. The wishes box says so.
- **AI cost:** at most 10 ForgeAI requests per user per hour (`429`); a request is given back when Gemini
  is unavailable.
- **Secrets** (`DB_PASSWORD`, `JWT_SECRET`, `GEMINI_API_KEY`, `ADMIN_PASSWORD`, mail password) only
  come from environment variables / the git-ignored `.env` file.
- **Frontend:** the access token is kept in memory only (never localStorage); the HttpOnly refresh
  cookie restores the session after a reload. Only one refresh runs at a time, because a reused refresh
  token would trigger theft detection. Return URLs after login must be paths on this site (no open redirect).

## Configuration

| Env var | Purpose |
|---|---|
| `JWT_SECRET` | **Required.** JWT signing key, at least 32 characters, never committed |
| `COOKIE_SECURE` | `true` in production (HTTPS). Default `false` for local http |
| `CORS_ALLOWED_ORIGINS` | Frontend address(es). Default `http://localhost:4200` |

Generate a strong secret in PowerShell:

```powershell
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

## Tests

| Test | What it covers |
|---|---|
| `UserLockoutTest` | Lock rules |
| `LoginRateLimiterTest` | Per-IP limit |
| `RefreshTokenServiceTest` | Hashing, rotation, theft detection, expiry |
| `AuthServiceTest` | The login flow, using real BCrypt |
| `AuthControllerTest` | Cookie flags, status codes, validation messages |
| `PasswordResetServiceTest` | Reset links: single use, expiry, cancelling older links |
| `StaffServiceTest`, `StaffPermissionsTest` | Staff accounts, disabling, and what staff may and may not call |
| `SecurityRulesTest` | Public, logged-in and admin access; expired and tampered tokens, using the app's real JWT signing |
