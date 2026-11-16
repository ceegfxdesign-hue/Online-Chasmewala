# Online Chasmewala Security Audit Report

**Audit date:** 2026-10-29  
**Target:** https://onlinechasmewala.com  
**Local project:** repository open in Codex  
**Audit type:** Read-only source review, isolated existing tests, and bounded public HTTP checks

## 1. Executive summary

The project is a React/Vite storefront backed by an Express/Mongoose API and MongoDB. The source includes meaningful protections: production environment validation, bcrypt password hashing, short lived bearer access tokens, hashed rotating refresh tokens in an HttpOnly cookie, role checks on administrator routes, input schemas, rate limits, Mongo operator sanitization, and Helmet headers. The selected backend authentication, security, and Razorpay tests passed (26 tests total).

The most serious issue is in payment verification. The backend marks an order paid when a client supplies any valid Razorpay HMAC signature, without binding the signed gateway order to the current local order, checking the amount or currency, checking captured status with the provider, or preventing reuse of a payment ID. The existing Razorpay unit test itself signs an unrelated gateway order ID and receives a paid result. This creates a credible path to duplicate fulfillment or underpayment if a customer can reuse a valid signed payment result. The live payment flow was not exercised.

The cart also trusts the client-provided price of lens options, so an authenticated user can submit a zero lens price and the server uses it in the subtotal and order total. Logout clears the browser cookie but, because the route does not authenticate the request, the service receives no user ID and leaves the refresh-token hash valid in MongoDB. Other confirmed issues are account enumeration through OTP requests, an unauthenticated MongoDB port in the Compose configuration, and public health data disclosure. Potential issues include overselling under concurrent checkout and insufficient constraints on stored prescription payloads.

The live site was partially audited with public, non-destructive requests. Live HTTPS, headers, CORS, source-map exposure, public and protected endpoints, and unauthenticated access behavior were checked. No dedicated test account or deployment/database access was available. The local API was not running, and its ignored backend environment file points to a remote MongoDB SRV target, so I did not start it against that database. Local runtime authorization and transaction testing therefore remain incomplete.

**Assessment:** Do not treat the payment path as production-ready until F-01 is fixed and verified. Also prioritize F-02 and F-03. The live edge configuration looked generally strong, but this is not a complete production audit because authenticated flows and deployment settings could not be verified.

## 2. Scope and methodology

### Scope

- Local source: frontend and backend code, routes, controllers, services, models, validators, package manifests and lockfiles, environment handling, Docker and deployment configuration, tests, and security-related documentation.
- Local runtime: checked whether the API and frontend were listening; inspected environment metadata without printing secret values; ran existing backend tests against the repository's in-memory MongoDB test setup.
- Live site: only the supplied `onlinechasmewala.com` host was assessed. Requests were low-volume and read-only except a logout POST with no cookie or credentials. No orders, accounts, OTP messages, payments, or customer records were created or modified.
- Comparison: compared observable production behavior with the source and local configuration. Production secrets, deployment variables, database policy, and server configuration were not accessible.

### Methods and limits

- Read all 11 pages of the supplied PDF and followed its phases and live-test restrictions.
- Mapped the application before assessing controls. Reviewed implementations, not just installed packages.
- Inspected `.env` names and non-secret configuration characteristics only. Secret values and customer data were not printed or copied into this report.
- Ran existing isolated backend tests with the cached MongoDB test binary; no package installation or application edits were made.
- Used a small set of HTTPS GETs, one credential-free logout POST, and CORS origin checks. No scanning, fuzzing, brute force, exploit payloads, or state-changing commerce requests were performed.
- Severity reflects likely impact and prerequisites. “Confirmed” means the behavior is directly visible in code or was observed externally; potential items need controlled further verification.

## 3. Project security inventory

| Area | Implementation and key files |
|---|---|
| Frontend | React 18 / Vite SPA; `frontend/src/app`, `routes`, `features`, `services`, and `lib`; build has `sourcemap: false` in `frontend/vite.config.js`. |
| Backend | Express 4 REST API; `backend/src/app.js`, `server.js`, `routes/v1`, `controllers`, `services`, `repositories`, `models`. API prefix defaults to `/api/v1`. |
| Database | MongoDB via Mongoose 8; connection and index configuration in `backend/src/config/db.js`; schemas in `backend/src/models`. |
| Authentication | bcryptjs password hashing in `backend/src/models/User.js`; JWT helper in `backend/src/utils/token.js`; login, registration, OTP, refresh, logout in `backend/src/services/auth.service.js` and `controllers/auth.controller.js`. Access token stays in frontend module memory; refresh token uses an HttpOnly cookie. |
| Authorization | `protect` and `authorize` in `backend/src/middlewares/auth.middleware.js`; admin router applies both to every admin route; cart, orders, and account routers apply authentication at router level. Frontend route guards are supplementary only. |
| Validation and API hardening | Zod schemas in `backend/src/validators`; `validate.middleware.js`; Helmet, CORS, body limits, `express-mongo-sanitize`, HPP, XSS sanitizer, compression, and global rate limiting in `backend/src/app.js`; targeted limits in `backend/src/middlewares/rateLimit.middleware.js`. |
| Payments | Mock and Razorpay providers in `backend/src/services/providers/paymentProvider.js`; server-side order creation and payment result handling in `backend/src/services/order.service.js`. No webhook route was found in the v1 route inventory. |
| OTP/email | OTP provider selection in `backend/src/services/providers/otpProvider.js`; mail service and templates under `backend/src/services` and `backend/src/templates/emails`. OTP hashes, expiry, and attempts are stored on User. |
| Uploads/media | Admin-only media route in `backend/src/routes/v1/admin.routes.js`; validation/storage/serving in `backend/src/controllers/lensMedia.controller.js` and `models/LensMedia.js`. Product data accepts image URLs and data URLs through admin APIs. |
| E-commerce data | Cart pricing in `backend/src/services/cart.service.js`; coupon checks in `coupon.service.js`; order creation, pricing and stock changes in `order.service.js`; data schemas in Cart, Coupon, Order, Product, Settings and related models. |
| Configuration/secrets | Zod environment validation in `backend/src/config/env.js`; examples in `backend/.env.example` and `frontend/.env.example`. Local `.env` files exist, are ignored by Git, and are not tracked. Secret values were not inspected in output. |
| Deployment | `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, and `frontend/vercel.json`. Production deployment implementation/provider settings cannot be read from this repository alone. |
| Tests/tooling | Jest + Supertest + mongodb-memory-server in backend; Vitest and Playwright in frontend. Backend has auth, security, checkout, admin, account and Razorpay tests. Direct dependency versions and lockfiles were reviewed; advisory database scan was not run. |

### Route overview

Public read routes include products, categories, brands, banners, offers, selected storefront settings, health, and contact submission. Authentication routes include register, login, refresh, logout, and OTP request/check/verify. Cart, orders, and account routes require `protect`. Administrator routes apply `protect` and `authorize(admin)` at router level. Product creation and modification and review creation have route-level authentication and validation. Full route declarations are under `backend/src/routes/v1/`.

## 4. Local source-code audit

### Authentication and authorization

- Passwords are bcrypt-hashed before save (`backend/src/models/User.js:82-90`); password and refresh-token fields are excluded by default and removed by the JSON transform (`:41`, `:57-78`).
- Access and refresh JWTs use separate secrets and configured expirations (`backend/src/utils/token.js:13-25`). Production configuration checks require strong, distinct JWT secrets and forbid mock payment, OTP, and upload providers (`backend/src/config/env.js:73-151`).
- Refresh tokens are SHA-256 hashed at rest, rotated, capped to five active hashes per user, and cleared after password reset (`backend/src/services/auth.service.js:25-35,69-89,168-171`).
- Backend authorization is present on administrator, account, cart, order, and protected product operations. Frontend guards are not the only protection.
- Confirmed exception: logout is unprotected and therefore cannot associate the refresh cookie with the user whose hash must be revoked (F-03).
- OTP request returns a not-found error for unknown email addresses, which exposes account existence (F-04). OTP verification uses a 10-minute expiry, five per-account failures, and atomic consume/increment operations. Request and verification routes also have IP-based rate limits.

### API, input handling, and data

- Most routes use explicit Zod schemas. Unknown object properties are stripped by Zod's default object behavior. Mongo operator sanitization and HPP are applied globally.
- Confirmed exception: client supplied lens option prices survive validation and are used by cart hydration and order totals (F-02).
- `prescription` is accepted as `z.any()` in cart and merge schemas, then stored with cart/order data; body-size limits cap requests, but the nested object, file data, MIME type, and field lengths are not constrained by the schema (F-07).
- Order ownership is queried with both order number and authenticated user ID (`backend/src/services/order.service.js:205-208`). Account/cart routes use the authenticated user context. No obvious cross-user lookup was identified in reviewed paths.
- Price for the base product is derived from the database, and order quote/create recompute totals server-side. Lens-option price is the exception noted above.
- Payment signature verification is incomplete for order binding, amount/state verification, and replay protection (F-01).
- Coupon redemption and inventory changes span multiple reads/writes without an apparent transaction or atomic conditional stock decrement. Concurrent checkout could oversell or exceed usage limits; see F-06.

### Frontend

- Access tokens are kept in module memory and are attached as Bearer tokens (`frontend/src/services/api.js:12-36`); refresh credentials are in an HttpOnly cookie. This reduces persistent token theft from browser storage.
- No `dangerouslySetInnerHTML` use was found in the source search. Frontend admin/user route guards are paired with server-side checks.
- Build config disables source maps. User controlled URLs and image links remain dependent on URL validation and browser context; no confirmed unsafe HTML sink was found during this review.
- Frontend environment values prefixed with `VITE_` are public build-time data by design; no backend secret is intended to be placed there.

### Infrastructure, errors, logging, dependencies

- Production error responses replace 5xx messages with a generic message. Development responses may include stacks. A Mongoose cast error includes its rejected value in a 400 message (`backend/src/middlewares/error.middleware.js:24-27`); this is a low-level disclosure of requester-supplied input, not a confirmed secret leak.
- Winston redacts common secret/token fields and bearer strings (`backend/src/config/logger.js:10-45`). HTTP/error log paths can include query strings, so sensitive values should not be sent in URLs.
- `docker-compose.yml` publishes MongoDB on host port 27017 and configures no MongoDB authentication. This is an unsafe configuration if the Compose stack is run on a reachable/untrusted network (F-05).
- Environment defaults include development seed credentials and placeholder secrets, but production validation rejects weak defaults. The Compose backend is marked production, so its fallback placeholders and omitted non-mock provider settings cause fail-closed startup rather than silently running with mocks. Confirm actual deployment variables before relying on this protection.
- Dependencies are already installed; no packages were installed. Lockfiles and declared versions were inspected. No current vulnerability advisory scan was performed, so dependency CVE status is not verified.

## 5. Local runtime audit

The API at `127.0.0.1:5000` and frontend at `127.0.0.1:5173` were not listening during the audit. The ignored local backend environment file identifies a remote MongoDB SRV target. Starting the application could connect to a non-test database, so it was not started and no live database was touched.

Existing backend tests ran in the test configuration with an in-memory MongoDB binary already cached locally. No package install was needed:

- `npm.cmd test -- --runInBand tests/auth.test.js tests/security.test.js` — 2 suites passed, 23 tests passed.
- `npm.cmd test -- tests/razorpay.test.js` — 1 suite passed, 3 tests passed.

The existing Razorpay test verifies HMAC acceptance for an arbitrary signed gateway order ID; it does not check association with the local order, transaction uniqueness, amount, or captured status. The existing auth tests do not cover server-side refresh-token revocation on logout. Tests for ownership, cart price tampering, and concurrent stock changes were not run.

## 6. Live website audit

Checks were limited to the exact supplied host and low-volume requests.

| Check | Observed result |
|---|---|
| HTTPS and certificate validation | HTTPS GET succeeded with normal certificate validation; root returned 200. Certificate issuer/expiry details were not separately enumerated. |
| HTTP behavior | HTTP root returned 301 with redirects disabled; a normal follow request reached the HTTPS site. |
| Security headers | Root and API responses included HSTS `max-age=31536000; includeSubDomains; preload`, CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and a Permissions-Policy. CSP allows inline styles and the Permissions-Policy grants `payment=*`; these are hardening opportunities, not confirmed vulnerabilities. |
| CORS | Request with the site origin received that origin in `Access-Control-Allow-Origin` with credentials enabled. Request with `https://attacker.invalid` received 403 and no allow-origin response header. |
| Cookies | No authenticated login was performed. A credential-free POST to `/api/v1/auth/logout` returned 200 and an expired `oc_refresh` cookie. This does not verify attributes on a newly issued refresh cookie. Source code configures HttpOnly, Secure in production, SameSite=None in production, path `/`, and a seven-day max age. |
| Authentication / admin | GET `/api/v1/auth/me` returned 401 without a token. GET `/api/v1/admin/users` and `/api/v1/products/admin` returned 401 without a token. These are positive unauthenticated access-control observations, not role/ownership testing. |
| Public API | GET `/api/v1/settings/footer` returned 200. GET `/api/v1/health` returned 200 with status, uptime, timestamp, and database connected state (F-08). Unknown API route returned 404. |
| Public files | `robots.txt` and `sitemap.xml` returned 200. The public JS bundle contained no source-map reference and its `.map` URL returned 404. |
| Server disclosure | Response included `Server: hcdn`, identifying the edge/platform family. This is informational and common for hosted sites. |
| Account and commerce flows | Login, registration, password reset, OTP delivery, checkout, payment, order, and account ownership were not exercised. Doing so would require a dedicated test account and, for some paths, could trigger real email/SMS or payment activity. |

The live health response discloses DB connectivity and process uptime. It is low impact by itself, but health output should contain only the minimum operational detail needed by public callers (F-08).

## 7. Local-versus-production comparison

| Control | Local repository/configuration | Live observation | Assessment |
|---|---|---|---|
| API and frontend origin | Local backend `.env` sets development mode and localhost CORS origins; frontend `.env` contains an API URL override. Values that could be sensitive were not printed. | HTTPS storefront and same-origin API respond; correct site Origin is accepted and unrelated origin rejected. | Production CORS behavior is positively observed, but production allow-list/config values are unavailable. |
| HTTPS and headers | Nginx config declares HSTS, CSP, framing, nosniff, referrer, and permissions policies. | Those headers are present on public root/API responses; HTTP returns a redirect. | Observed behavior aligns with intended proxy configuration. |
| Authentication | Source uses in-memory access token and refresh cookie. | Protected endpoints return 401 without credentials; no login cookie issuance was tested. | Partial match only; cookie attributes and authenticated authorization remain unverified live. |
| Payment provider | Local development `.env` selects Razorpay; values were not displayed. Production validator forbids mock provider. | Payment flow was not invoked. | Production provider, key scope, account settings, webhook configuration, and live-mode status are not verified. F-01 is source-confirmed and applies if this code is deployed with Razorpay. |
| OTP/upload providers | Local development selects mock providers. Production validation rejects mock selections. | OTP and upload flows were not invoked. | Production provider configuration and delivery protections are not verified. |
| Database | Local `.env` targets a remote SRV MongoDB service. Compose defines an unauthenticated MongoDB service published on host port 27017. | Health says the live API database is connected; no database host, account, network rules, or data access were available. | Cannot compare database authentication/permissions. Compose is separately unsafe if exposed (F-05). |
| Error/runtime mode | Production error handler hides 5xx details; source maps disabled. | Unknown API path returned 404; public JS map URL returned 404. | Positive limited evidence; error and source-map behavior does not prove deployment parity. |
| Secrets and build | `.env` files exist locally, are ignored and untracked. JWT values are present and 64 characters; values were not printed. | Production secrets/environment cannot be inspected. | No committed `.env` files found; production secret storage/rotation cannot be verified. |
| Dependency/build versions | Package manifests and lockfiles reviewed; direct versions include React 18, Vite 5, Express 4, Mongoose 8. | Public bundle source-map check only. | Runtime versions and current advisories not verified; no dependency audit database was queried. |

## 8. Detailed vulnerability findings

### F-01 — Payment signature is not bound to the order or amount

- **Severity / status:** High / Confirmed in local source; live exploitability not tested.
- **Environment / component:** Local source; backend payment API and order processing.
- **Affected files:** `backend/src/services/providers/paymentProvider.js:98-148`; `backend/src/services/order.service.js:69-85,127-153`; route `backend/src/routes/v1/order.routes.js`.
- **Affected endpoints:** POST `/api/v1/orders/create-payment-intent`; POST `/api/v1/orders`.
- **Evidence:** Intent creation signs a temporary receipt but does not persist a gateway-order-to-local-order association. Order creation later creates a different local order number. `capture()` verifies HMAC over the client-supplied Razorpay order/payment IDs, but ignores its `orderNumber` and `amount` arguments, does not query Razorpay for payment/order status or amount, and does not reject a previously used payment ID. A valid HMAC alone sets payment status to paid. The passing unit test `backend/tests/razorpay.test.js:61-89` uses a test-signed order ID unrelated to its supplied local order number and expects paid.
- **Current implementation / weakness:** Cryptographic authenticity of the IDs is checked, but the application does not prove that this payment belongs to this order, covers the amount due, is captured, or has not already fulfilled another order.
- **Potential impact:** A customer with a valid signed payment result may reuse it or pair it with a different local order and receive goods without a corresponding new payment. This can cause revenue loss and fraudulent fulfillment. Requires the live deployment to use this provider path.
- **Recommended fix and resolution:** (1) Persist each server-created gateway order ID against one pending local order and authenticated user. (2) Create the local pending order before payment intent creation or otherwise maintain a server-side, unforgeable intent record. (3) On callback, verify the HMAC using a constant-time comparison and require the gateway order ID to match the record. (4) Query the provider server-to-server and require captured/paid status, exact integer amount, currency, and expected merchant account. (5) Add a unique index/atomic claim for gateway payment IDs and make fulfillment idempotent. (6) Consider verified signed webhooks for final state updates. (7) Add tests for valid-but-wrong-order signature, wrong amount/currency, uncaptured payment, expired/replayed payment ID, duplicate callback, and successful payment; run backend tests with `npm.cmd test -- tests/razorpay.test.js tests/checkout.test.js`.
- **Verification criteria / regression risk:** Only the matching pending order transitions once to paid after provider confirmation; all mismatches and replays fail without decrementing stock or redeeming coupons. Checkout sequencing and payment failure recovery need regression tests. Production provider configuration and gateway test-mode verification will be needed after code changes.

### F-02 — Client can set the price of a lens option

- **Severity / status:** Medium / Confirmed in local source; not dynamically exercised.
- **Environment / component:** Local source; cart and checkout API.
- **Affected files:** `backend/src/validators/shop.validator.js:6-25,35-49`; `backend/src/services/cart.service.js:40-60,85-122,160-202`; `backend/src/services/order.service.js:46-65,99-110`.
- **Affected endpoints:** POST `/api/v1/cart/items`; POST `/api/v1/cart/merge`; order quote and creation routes.
- **Evidence:** The request schema accepts a nonnegative client-supplied `lensOption.price`. `addItem()` copies that value into the saved cart, and `hydrate()` adds it to the server-derived product price and subtotal. Merge repeats the same behavior. Order quote/create use this subtotal.
- **Current implementation / weakness:** Base product price is authoritative, but lens-option price is not. A modified API request can set a paid lens option to zero or below its configured price.
- **Potential impact:** Undercharging for lens packages and inconsistent order records. No administrative role is required beyond having an account and a cart.
- **Recommended fix and resolution:** (1) Treat the request's lens option as an identifier/selection only. (2) Resolve its current price and allowed attributes from trusted server-side Settings/catalog data. (3) Reject unknown package/type combinations and ignore any submitted price/label. (4) Apply the same resolver during add, merge, quote, and order creation. (5) Add tests that tamper with price, label, and package identifiers and assert server price is used. (6) Run cart, checkout, and lens package tests with `npm.cmd test -- tests/checkout.test.js tests/catalog.test.js`.
- **Verification criteria / regression risk:** API responses and order snapshots show the canonical configured price; normal lens selection and guest cart merge still work. Changes may affect old carts containing stale package IDs.

### F-03 — Logout clears the cookie but leaves its refresh token valid

- **Severity / status:** Medium / Confirmed in local source; live session revocation not tested.
- **Environment / component:** Local source; authentication/session API.
- **Affected files:** `backend/src/routes/v1/auth.routes.js:26`; `backend/src/controllers/auth.controller.js:34-38`; `backend/src/services/auth.service.js:92-101`.
- **Affected endpoint:** POST `/api/v1/auth/logout`.
- **Evidence:** The route has no `protect` middleware. Controller passes `req.user?._id` to `authService.logout`; without authentication it is undefined, and the service returns immediately. Controller still clears the browser cookie. A credential-free live logout returned 200 and an expired cookie, but no existing token was supplied.
- **Current implementation / weakness:** The browser forgets its cookie, while the corresponding hashed refresh token remains in the user's database allow-list. If the token was copied or stolen before logout, it can still be replayed until expiry. The production cookie is SameSite=None and logout has no origin check, allowing cross-site requests to clear a visitor's cookie (logout CSRF).
- **Potential impact:** Logout does not reliably revoke a compromised session; users may believe a session is ended when it remains refreshable by a party holding the token.
- **Recommended fix and resolution:** (1) Require authenticated access-token context for logout, or securely identify the refresh-token owner by verifying the cookie. (2) Revoke exactly the presented refresh-token hash, or all tokens for “log out all devices”. (3) Apply origin/Sec-Fetch-Site checks to cookie-bearing logout as appropriate. (4) Clear the cookie using matching path/domain and safe attributes. (5) Add tests proving logout invalidates the presented token, invalidates all sessions only when requested, rejects cross-site cookie requests, and remains idempotent. (6) Run `npm.cmd test -- tests/auth.test.js`.
- **Verification criteria / regression risk:** A token copied before logout cannot refresh afterward; normal logout and multi-device behavior match documented UX. The frontend must continue to clear its in-memory access token.

### F-04 — OTP request reveals whether an email has an account

- **Severity / status:** Low / Confirmed in local source; not probed against live accounts.
- **Environment / component:** Local source; authentication API.
- **Affected files:** `backend/src/services/auth.service.js:114-119`; `backend/src/controllers/auth.controller.js:46-50`; `backend/src/routes/v1/auth.routes.js:29`.
- **Affected endpoint:** POST `/api/v1/auth/otp/request`.
- **Evidence:** Unknown email returns 404 with “No account found”; a known email proceeds to OTP delivery and returns success. The endpoint has an IP request limiter, but response behavior still identifies account existence.
- **Current implementation / weakness:** The same public endpoint distinguishes registered and unregistered addresses.
- **Potential impact:** Targeted account discovery and privacy leakage; can help attackers select accounts for phishing or credential attacks.
- **Recommended fix and resolution:** (1) Return a generic accepted response for both cases. (2) Keep delivery failures internal and log them with redaction. (3) Preserve rate limits and consider a per-account/email-keyed limit without exposing its result. (4) Add tests comparing status/body/timing behavior for both cases. (5) Run `npm.cmd test -- tests/auth.test.js`.
- **Verification criteria / regression risk:** Public responses do not disclose whether an account exists; legitimate OTP delivery still occurs. Avoid materially different response timing.

### F-05 — Compose publishes unauthenticated MongoDB on the host network

- **Severity / status:** Medium / Confirmed unsafe configuration; external reachability depends on host/network firewall.
- **Environment / component:** Local deployment configuration; database/infrastructure.
- **Affected file:** `docker-compose.yml:1-13`.
- **Affected endpoint:** Host TCP port 27017 when this Compose service is running.
- **Evidence:** Mongo image has no authentication configuration and publishes `27017:27017` without binding to loopback. Docker normally publishes an unqualified port on host interfaces.
- **Current implementation / weakness:** Anyone able to reach the Docker host's published port may attempt unauthenticated database access and read or change application data.
- **Potential impact:** Database disclosure, modification, or deletion if the stack is started on a reachable network and host firewall does not block access. No remote port test was performed.
- **Recommended fix and resolution:** (1) Remove the Mongo host port mapping if only the backend needs database access. (2) If host access is needed for development, bind to `127.0.0.1` and keep it out of production Compose. (3) Require MongoDB authentication with a least-privilege application user and a separate administrative credential. (4) Use encrypted transport and network controls for remote database connections. (5) Add a deployment check that confirms no public database listener. (6) Verify with `docker compose config` and a local port/listener check in an isolated environment; do not probe a production host.
- **Verification criteria / regression risk:** Backend service can still reach Mongo over the Compose network, while host and external access is denied unless explicitly required. Local DB administration workflow may need a localhost-only profile.

### F-06 — Inventory check and decrement are not atomic

- **Severity / status:** Medium / Potential; source sequence confirmed, concurrent exploit not tested.
- **Environment / component:** Local source; order/inventory business logic.
- **Affected file:** `backend/src/services/order.service.js:93-97,168-175`.
- **Affected endpoint:** POST `/api/v1/orders`.
- **Evidence:** Each request checks current stock, later confirms an order, then decrements stock using an unconditional `$inc`. No transaction, conditional update (`stock >= quantity`), or rollback is visible in this path.
- **Current implementation / weakness:** Two concurrent orders can both pass the same stock check and then both decrement inventory.
- **Potential impact:** Oversold inventory and inconsistent fulfillment; requires closely timed requests for the same low-stock SKU.
- **Recommended fix and resolution:** (1) Reserve/decrement stock with an atomic conditional update or transaction before confirming payment. (2) Restore stock on failed payment/cancellation paths exactly once. (3) Make payment/order fulfillment idempotent (coordinate with F-01). (4) Add concurrency tests with synthetic inventory and parallel order attempts. (5) Run checkout tests and a local Mongo replica-set/transaction test if using transactions.
- **Verification criteria / regression risk:** At most available stock is confirmed; payment failure restores reservations; cancellation and coupon effects remain consistent.

### F-07 — Prescription payload accepts arbitrary nested data

- **Severity / status:** Low / Potential; schema gap confirmed, abuse not tested.
- **Environment / component:** Local source; cart/order API and database.
- **Affected files:** `backend/src/validators/shop.validator.js:17-25,35-49`; `backend/src/models/Order.js:14-28`; body parsing in `backend/src/app.js:56-79`.
- **Affected endpoints:** POST `/api/v1/cart/items`; POST `/api/v1/cart/merge`.
- **Evidence:** Prescription is validated as `z.any()` and persisted in cart/order records. Body size is capped at 12 MB on cart/order routes, but schema does not constrain shape, depth, file MIME type, or individual value lengths.
- **Current implementation / weakness:** An authenticated client can store large or malformed prescription structures, including arbitrary file data, within the route body limit.
- **Potential impact:** Database/storage and processing pressure, malformed records, or unnecessary exposure/retention of sensitive vision data. No external file parser or execution was identified in the reviewed path.
- **Recommended fix and resolution:** (1) Define a strict schema for prescription method and allowed fields. (2) Limit file byte size and accepted MIME/content types; validate encoded data before persistence. (3) Minimize retention and restrict access to order owner/admin workflows. (4) Add tests for nested/oversized/invalid file values and serialization. (5) Run account/checkout tests.
- **Verification criteria / regression risk:** Supported prescription files and measurements continue to work; arbitrary structures and over-limit files are rejected. Confirm product requirements before changing accepted formats.

### F-08 — Public health endpoint exposes database state and process uptime

- **Severity / status:** Low / Confirmed live behavior.
- **Environment / component:** Live API; backend operational endpoint.
- **Affected file / endpoint:** `backend/src/routes/v1/health.routes.js:10-20`; GET `/api/v1/health`.
- **Evidence:** Live response returned status, uptime, timestamp, and `db: connected` without authentication. The response was 200.
- **Current implementation / weakness:** A public endpoint reveals process age and whether the application database is connected.
- **Potential impact:** Small amount of operational reconnaissance that may help correlate deployments or outages; no direct data access was exposed.
- **Recommended fix and resolution:** (1) Return only a minimal liveness status publicly, or restrict detailed readiness data to trusted health probes. (2) Avoid returning database state and precise uptime to public callers. (3) Add a test for the public response shape and a private readiness check if required by hosting. (4) Verify after deployment with a GET to the public health route.
- **Verification criteria / regression risk:** Platform monitoring remains functional while public response omits internal dependency and process details.

## 9. Security implementation checklist

| Security area | Local status | Live status | Evidence | Risk | Recommended action |
|---|---|---|---|---|---|
| Authentication and sessions | Partially implemented; F-03 and F-04 | Not checked beyond unauthenticated behavior | Auth services/tests; `/auth/me` 401; logout no-cookie 200 | Medium | Fix logout revocation; generic OTP responses; obtain dedicated test account for authenticated checks. |
| Authorization | Implemented in reviewed routes; runtime role/ownership not checked | Partially verified | Admin router `protect` + `authorize`; admin/users and products/admin 401 without token | Medium residual uncertainty | Test user/admin role boundaries and IDOR with synthetic accounts in staging. |
| Input validation | Partially implemented; F-02, F-07 | Not checked dynamically | Zod schemas; client lens price and `z.any()` prescription | Medium | Server-derive all price inputs; constrain prescription schema. |
| API security | Partially implemented | Partially checked | Helmet/CORS/rate limits in source; live headers, CORS rejection, 401, 404 | Low to High depending on F-01 | Fix payment validation; reduce public health details; retain edge checks. |
| Database security | Partially checked; F-05 in Compose | Not checked | Mongoose models and local remote-SRV target; live health says connected | Medium | Verify production authentication, least privilege, network allow-list, TLS, and backups. |
| Frontend security | Mostly implemented; no confirmed unsafe HTML sink found | Partially checked | Memory-only access token; build sourcemap false; map 404 | Low residual uncertainty | Keep tokens out of persistent browser storage; audit URL/rendering flows during remediation. |
| Dependency security | Not checked for current advisories | Not checked | Manifests/lockfiles reviewed; no advisory scan | Unknown | Run npm audit/SCA in an approved environment and review fixes before updating. |
| Environment and deployment | Partially implemented; Compose exposure F-05 | Not checked | Env schema, ignored local env files, Compose, Nginx config | Medium | Restrict Mongo publication; inspect production variable and hosting configuration. |
| Payments and commerce | Vulnerable in source; F-01, F-02; F-06 potential | Not checked | Payment provider and order/cart services; no live transaction | High | Fix provider/order binding and canonical lens price; test only in gateway sandbox. |
| Uploads and external integrations | Partially checked | Not checked | Admin guard and media controller; providers not invoked | Low/Unknown | Verify upload size/type/content validation and production cloud permissions. |
| Logging and errors | Partially implemented | Not checked beyond 404 | Redaction and generic production 5xx; cast values may be echoed | Low | Avoid secrets in URLs; review live error response with staging-only malformed inputs. |

## 10. Prioritized remediation roadmap

### Priority 1 — High risk

1. **F-01 payment verification** — Backend payment provider/order service; local source and any deployment using Razorpay. Persist intent/order binding, verify provider-captured state and exact amount/currency, reject replay, and make fulfillment idempotent. Requires gateway sandbox credentials/configuration. Tests: Razorpay and checkout test suites plus replay and wrong-amount cases. Expected behavior: only the matching captured transaction pays one local order. Production code/config deployment required.

### Priority 2 — Medium risk

2. **F-02 canonical lens pricing** — Cart validators/service and checkout pricing; local source. Resolve lens prices from server configuration and ignore client price. Tests: tampered add/merge/quote/order inputs and regular lens checkout. Deployment required.
3. **F-03 revoke refresh token on logout** — Auth route/controller/service; local source. Associate cookie with its user and remove token hash; protect cookie-bearing logout with origin checks. Tests: replay after logout, cross-site origin, multiple sessions. Deployment required.
4. **F-05 Mongo exposure** — Compose/infrastructure; local and any environment using this file. Remove port publishing or bind loopback; enable database authentication and least privilege. Verify Compose config and host firewall/listeners. Infrastructure change required.
5. **F-06 atomic stock changes** — Order service/database operations; local source. Coordinate conditional reservation/transaction and rollback with payment fixes. Concurrency tests required. Deployment required.

### Priority 3 — Low risk and hardening

6. **F-04 OTP enumeration** — Auth service/API. Normalize public responses, retain internal delivery distinction; add equal-behavior tests. Code deployment required.
7. **F-07 prescription schema and retention** — Validators/models/API. Define strict shape, byte limits, MIME/content checks, access and retention controls. Regression tests for accepted file formats required.
8. **F-08 public health detail** — Health route/hosting probe. Minimize public fields and preserve a separate readiness signal if the host needs it. Verify after deployment.
9. Tighten `Permissions-Policy` to the features and origins actually needed and reduce inline-style CSP allowances if the application can support nonces/hashes. Confirm no payment or UI regressions before deployment.
10. Run an advisory scan from a network-approved CI environment and review dependency updates; no dependency should be updated solely because it is old without assessing the advisory and compatibility impact.

## 11. Regression-test plan

### Local isolated tests

- Authentication: missing, malformed, expired, and tampered access/refresh tokens; logout invalidates the current refresh token; password reset invalidates sessions; multiple device sessions behave as intended.
- Enumeration/rate controls: known and unknown OTP email requests have indistinguishable public responses; excessive login/OTP attempts return 429 without sending excess messages.
- Authorization: ordinary user cannot call each admin method; user A cannot read/update/delete user B's cart, address, review, return, notification, or order; body-supplied role/active fields do not change privilege.
- Payment: valid HMAC with wrong order ID fails; amount/currency mismatch and uncaptured payment fail; reused payment ID cannot pay another order; duplicate callbacks are idempotent; invalid signature never changes stock/coupons.
- Pricing: client-supplied base/lens prices, discounts, shipping, tax, and protected order fields are ignored or rejected; configured prices are used on add, merge, quote, and order creation.
- Inventory/coupons: parallel orders cannot exceed stock or coupon usage limits; failed payment/cancel restores reservations exactly once.
- Validation/privacy: Mongo operator and malformed nested prescription values are rejected; invalid/oversized media is rejected; account and order responses exclude password, OTP hashes, refresh hashes, and gateway secrets.
- Run existing backend suites with `npm.cmd test -- tests/auth.test.js tests/security.test.js tests/razorpay.test.js tests/checkout.test.js tests/account.test.js tests/admin.test.js`. Use the in-memory MongoDB setup; never point these tests at a production URI.

### Live staging / production verification

- First verify headers, HTTP redirect, CORS allow-list, public health fields, and asset source-map behavior with GETs.
- Use a dedicated staging account and Razorpay test mode for login/logout, order binding, replay rejection, and role checks. Use synthetic data and do not create real transactions or change customer records on production.
- After deployment, verify unauthenticated protected routes return 401 and configured test-role access is enforced. Do not attempt another user's production order or personal data.
- Run the regression checklist against staging before production; on production use only non-mutating checks and an owner-approved test workflow.

## 12. Audit limitations and untested areas

- Live audit was partial: no dedicated test account, hosting panel, backend shell, database console, provider dashboard, or production environment-variable view was available.
- No real login, registration, password recovery, OTP delivery, upload, order, payment, refund, cancellation, webhook, or user-to-user access tests were attempted.
- Local application runtime was unavailable. Local `.env` targets a remote MongoDB SRV service, so the app was deliberately not started to avoid connecting to a possibly live database. Local route-level behavior was tested only through isolated Jest tests that use in-memory MongoDB and mock external providers.
- Production database authentication, least privilege, IP/network rules, TLS, backup encryption, retention, and restore process were not verified.
- Production payment/OTP/upload provider selections and secret storage were not verifiable. Local development provider values are not evidence of production values.
- Dependency CVE status was not checked against a current advisory database. Direct versions and lockfiles were reviewed only. No dependencies were installed.
- TLS certificate issuer, exact expiry, and protocol/cipher configuration were not enumerated; successful HTTPS requests only establish that the client accepted the certificate during these requests.
- No broad port scan, fuzzing, brute force, production transaction, exploit replay, or destructive action was performed.

## 13. Final production-readiness assessment

### Overall assessment

The source has a solid baseline of security controls, and the live edge returns strong headers and enforces an observed CORS allow-list. The application is **not ready to be considered production-secure** until payment verification is bound to server-side orders and amounts, and the client-controlled lens price and refresh logout revocation issues are resolved. Compose database exposure must also be corrected anywhere that configuration is used on a reachable host.

### Finding counts

| Severity | Confirmed | Potential |
|---|---:|---:|
| Critical | 0 | 0 |
| High | 1 | 0 |
| Medium | 3 | 1 |
| Low | 2 | 1 |
| Informational | 0 | 0 |

F-01 through F-05 and F-08 are confirmed from source or observed behavior; F-06 and F-07 are potential impact scenarios backed by source-level evidence. There are no confirmed critical findings.

### Five most important remediation tasks

1. Fix F-01: associate every payment intent to one pending order, validate actual captured amount/state, and prevent transaction reuse.
2. Fix F-02: derive all lens-option pricing on the server.
3. Fix F-03: revoke refresh credentials during logout and guard the cookie-bearing request.
4. Fix F-05: remove or loopback-bind MongoDB port publication and enforce database authentication.
5. Address F-06: use atomic stock reservation and idempotent rollback/fulfillment.

### Environment and release summary

- **Local source audit:** Completed for reviewed source/configuration scope; advisory scanning and some deep business-logic paths remain unverified.
- **Local runtime audit:** Partially completed. Existing isolated auth/security/payment tests passed; application runtime and remote database integration were intentionally not started.
- **Live website audit:** Partially completed. Public non-destructive checks passed; authenticated and transaction paths require a dedicated staging/test setup.
- **Local-only issues:** client-controlled lens option price; logout refresh-token revocation; OTP enumeration; stock/prescription concerns; Compose Mongo exposure.
- **Live-confirmed issue:** public health endpoint reveals process uptime and database state. Live payment and authenticated access-control behavior remain unverified.
- **Production-specific misconfiguration:** None conclusively proven beyond the observed health response disclosure; deployment settings and environment values were unavailable. The Compose issue applies wherever that file is deployed.
- **Exposed secrets requiring rotation:** None confirmed in tracked files or public assets. Local secret values were not printed. The public source map check returned 404.
- **Tools/tests that ran:** PowerShell read-only HTTP requests; repository search and source/config inspection; Jest auth/security/Razorpay suites (26 passing tests) using cached in-memory MongoDB.
- **Tests that could not run:** full local application checks due inactive local ports and remote MongoDB target; authenticated/live payment and ownership checks due no dedicated test account or staging credentials; dependency advisory scan due no advisory database check.

### Post-remediation release checklist

- Payment intent is stored against the local pending order and bound to one user, amount, and currency.
- Provider confirms captured status; replayed payment IDs cannot fulfill another order.
- Cart and order prices are recomputed exclusively from trusted server-side data.
- Logout invalidates the associated refresh token; cross-site cookie-bearing requests are checked.
- MongoDB is not externally published without an explicit secured access requirement; production database authentication and least privilege are verified.
- Inventory and coupon limits remain correct under concurrent requests.
- OTP responses do not reveal account existence; limits and delivery protections still work.
- Automated auth, role, ownership, pricing, payment replay, malformed input, upload, and privacy tests pass.
- Dependency advisory scan is reviewed; production environment values and provider modes are confirmed without exposing their values.
- Staging verification passes; production checks use only non-mutating requests and a deployment smoke test.
- Public headers, HTTPS redirect, CORS, and health response are rechecked after deployment.

## 14. Remediation update (2026-10-29)

The following local source fixes were applied after the initial audit. This section supersedes the audit-time open/confirmed labels above for the repository state as of this update; it does not imply deployment to the live website.

| Finding | Current local status | Change and evidence |
|---|---|---|
| F-01 payment binding/replay | Fixed in source; staging verification pending | Razorpay verification now requires a server-created user-bound payment intent, matching gateway order, exact amount/currency, provider-confirmed captured payment and paid order, plus unique payment receipt. Added matching, wrong-order, wrong-amount tests. |
| F-02 lens price tampering | Fixed in source | Cart add/merge/hydration now resolve labels and prices from server settings/product configuration. Added a tampered-price test. |
| F-03 logout revocation | Fixed in source | Logout verifies the refresh cookie, revokes its matching stored hash, and checks request origin. Added replay-after-logout coverage. |
| F-04 OTP enumeration | Fixed in source | OTP request returns the same generic response for unknown accounts. Added behavior test. |
| F-05 MongoDB exposure | Fixed in Compose configuration | MongoDB has root and least-privilege application users and no published host port; backend/frontend host bindings are loopback-only. Existing Mongo volumes do not rerun init scripts, so existing deployments must apply equivalent user setup explicitly. |
| F-06 stock oversell | Fixed in source | Checkout reserves stock with conditional atomic decrements and rolls back reservations on failure; captured-payment inventory race attempts refund. Added concurrent last-unit checkout test. |
| F-07 prescription validation | Fixed in source | Prescription schemas constrain shapes/lengths, uploads to 2 MiB, MIME types and file signatures. Added mismatched-content test. |
| F-08 health disclosure | Fixed in source | Public health response no longer includes uptime or database connectivity. Added response test. |

Backend verification: full Jest suite passed after fixes (11 suites, 97 tests); includes auth, checkout concurrency, prescription validation, health privacy, Razorpay order/amount checks, and the existing application suites. No packages were installed. The suite uses the existing isolated in-memory database and does not establish live gateway behavior.

### Remaining deployment and verification work

- Deploy the changed backend and frontend proxy/configuration, then repeat safe live checks. Until deployment, the public site may continue to exhibit the audit-time behavior, including health metadata disclosure.
- Review production Compose/environment settings and apply database credentials/least privilege to any existing database volume; rotate credentials if that volume has previously been exposed.
- Verify Razorpay behavior in a dedicated sandbox/staging setup, including capture, retry, refund, and operator reconciliation paths. The live payment flow was not run.
- Confirm the actual production reverse proxy, CORS, HSTS and security headers; repository configuration does not prove the active deployment uses it.
- Check dependency advisories and complete authenticated live authorization tests with a dedicated test account.
- Coupon usage limits are still updated as a separate read/write sequence; concurrent coupon redemption needs an atomic conditional update or transaction and a concurrency regression test.
- If an application process stops while a payment intent is marked `processing`, automated reconciliation/recovery is still needed. Monitor and reconcile stale intents before relying on unattended production fulfillment.

The report remains a source/configuration audit with partial public live checks, not a complete production certification.
