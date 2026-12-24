# Online Chasmewala Eye Power implementation plan

Runtime investigation · Local workflow verified · Live site still on the earlier build · Release on hold

## Visibility investigation after Phase 7

**Production status.** The public site still serves the old implementation. The previous isolated tests exercised the feature branch with fixture prices. They did not establish what customers were running or whether the store had prices. No deployment, push, live sign-in, live order, payment or existing database write occurred during this investigation.

### Evidence and root cause

1. The workspace and remote feature branch `codex/eye-power-production-readiness` were at `2f284d0`. Local main also pointed there, but `git ls-remote` reported GitHub main at `f8cf4f6`. The local tracking ref was stale. The checked-in deployment workflow targets main after successful CI and only describes a frontend deploy. It does not prove which service manages the public host.
2. Fresh requests to the site and /admin/eye-power returned the SPA shell with no-store headers. Rebuilding f8cf4f6 with the public API URL reproduced **identical SHA-256 digests** for the live index-Dx9gG-kq.js, AdminFrameLensesPage-BZjko85-.js and ProductDetailsPage-BbCbhxnX.js. Those bundles lack the new route, range editor and linked-eye controls. A browser refresh cannot add code missing at the origin served to visitors. No service worker registration was found in the app source. No CDN purge was attempted.
3. Public GET /api/v1/settings/frame-lenses returned 200 with localhost CORS allowed, legacy required flags on ADD and PD and zero ranges. A frame-only preview POST /api/v1/products/:id/lens-quote returned 404 Route not found. The live API is missing the contract the new client needs. Its exact backend commit is unknown. The public headless Chrome request received 403, so live evidence came from HTTP responses and asset comparisons. All authenticated browser work ran locally.
4. No local app listeners were found initially. The frontend .env selected the live API even during development. The configured backend uses database `test`. Read-only inspection of the global frame settings found four active types, four active packages with valid type references and five active fields. SPH is limited to 0 through +8 in 0.25 steps. There are no pricing bands. The saved configuration passed frameLensSchema. The new pricing service rejected a manual SPH of zero for both single-vision and progressive with “No configured price for sph”. The public configuration is consistent with those settings, but the production database identity and intended database name are unconfirmed.
5. On the local development build, Strict Mode replayed AppBootstrap. Two refresh calls raced to rotate one cookie. Chrome recorded 200/500 and 200/401 responses and lost the admin session across saves. This is separate from the missing live bundles.

### Corrections and actual verification

- Added ignored `frontend/.env.development.local` with `VITE_API_URL=http://localhost:5000/api/v1`. Vite resolved that address in development and kept the public API in production. Recreate this override on another workstation if its .env targets production. No credentials were changed.
- `frontend/src/features/auth/authSlice.js` starts bootstrap only from idle. `frontend/src/app/App.test.jsx` checks that Strict Mode issues one refresh. `frontend/e2e/eye-power.spec.js` now clicks the sidebar link from the dashboard. Authentication, API permissions, business rules and schemas are unchanged.
- The existing AdminRoute and AdminLayout expose one Eye Power destination. AdminFrameLensesPage in eyePower mode edits types, fields and PowerRanges. Lens for Frames keeps its separate settings. ProductDetailsPage uses LensSelectionDrawer for eligible frames and a separate contact lens flow. Only prescription modes reach the manual table. The configuration and quote endpoints are registered on the feature branch. No duplicate page or migration is needed.
- Chrome against disposable MongoDB, mock payments, the Express API on localhost:5000 and Vite on localhost:5173 passed, including a repeat using backend `npm.cmd start` and frontend `npm.cmd run dev -- --host localhost --strictPort`. Admin saves and reloads returned 200. Deliberate overlap returned 422. A second customer session received the changed type label. Blank SPH and nonzero CYL without Axis blocked submission. Equal eyes quoted ₹250, distinct eyes with CYL and Axis quoted ₹380 using fixture bands. Cart merge and checkout quote returned 200, COD order creation returned 201 and the stored amount survived a later price change. Non-admin access was denied. Anonymous refresh 401 before login was expected. The existing ProductCard fetchPriority warning was also present in the old source. No new unhandled browser errors or server 500s appeared after the fix.
- Backend admin, bulk lens package, checkout, pricing and Razorpay suites passed 44/44. Frontend Vitest passed 88/88. Both lint checks, frontend production build and isolated production-preview Eye Power Playwright test passed. Browser screenshots use a local previous-main UI and the current dev UI with disposable settings, not live customer data.
- [Admin before](docs/eye-power-debug/eye-power-admin-before.png) · [Admin after](docs/eye-power-debug/eye-power-admin-after.png) · [Drawer before](docs/eye-power-debug/eye-power-before.png) · [Drawer after](docs/eye-power-debug/eye-power-after.png)

### Required before release

Confirm the intended environment and approved SPH bounds and prices. Enter complete per-type schedules for SPH and any supported CYL and ADD, including explicit free ranges where approved. No inferred prices, data resets or example schedules. Stage the matching API and frontend together, verify settings, protected navigation, preview, inventory reconciliation and gateway recovery, then obtain explicit approval for production. For an isolated retest from frontend use `$env:E2E_BROWSER_CHANNEL='chrome'` then `node e2e/run-eye-power.mjs`. Do not seed the configured database.

## Scope and requirements

Refactor the existing MERN frame prescription flow in six separately approved phases. Preserve saved configuration, product links, uploads, historical prices, authorization and existing storefront behavior outside this feature. Reuse project conventions and dependencies. No duplicate editors or pricing engines, mock APIs, hardcoded example prices, ranges, values or new type lists. No destructive data changes or production deployment without separate approval. Test and record results at every gate, then wait.

| Requested capability | Work classification and reason |
|---|---|
| Dedicated admin Eye Power sidebar page | **Create** a route and page. **Relocate** power types and prescription controls from Lens for Frames so there is one owner. **Reuse** add, edit, delete, enable, disable, price, presentation, ordering and prescription flags. Keep categories, packages and general drawer settings in their existing workflows. |
| Independent fields per type | **Modify** shared configuration to support different settings for the same field on different types. Reuse label, placeholder, help, active visibility, scope, input type, minimum, maximum and increment. Add persistent field order. Preserve existing associations. |
| Multiple editable price bands | **Create** add, edit and delete controls and validated numeric bands per applicable type and field, including SPH, CYL and ADD. Each band has its own bounds and price. The example bands are illustrative only. |
| Prescription requirements | **Modify** manual validation on both sides. Require SPH for both eyes on prescription types. CYL, Axis, ADD, PD and other fields are optional by default. Require Axis for each nonzero CYL. Zero Power and Frame Only skip unnecessary entry. Retain upload as an alternative. |
| Compact manual entry | **Modify** the existing drawer using the site's colors, typography and controls. Use Power, Right Eye and Left Eye columns, with shared fields once. Show SPH and applicable enabled fields initially. Add “I have the same power for both eyes” and “I have cylindrical power”. Only reveal enabled CYL and Axis when selected. Reuse upload, help and navigation. Image 3 supplies structure only. Exclude ownership, name, phone and contact prompts. |
| Dynamic totals | **Extend** server pricing and **reuse** order quoting. Refresh totals on type, package and value changes. Cart, checkout, payment and order must use validated prices. Preserve already placed orders. |
| Cleanup | **Remove after verification** the relocated controls from the old page, superseded per-eye cards and obsolete validation paths. Preserve legacy readers until dependencies and historical fixtures pass. |

## Phase 1 architecture and evidence before implementation

Paths below are relative to `backend/src` or `frontend/src` unless prefixed otherwise. Findings describe source and defaults. No live configuration, database records or production traffic were inspected.

### Configuration and dependencies

- **Storage.** Mongoose `models/Settings.js` embeds power types, package categories, packages, prescription fields and general settings under the global singleton's `frameLensConfiguration`. There is no independent frame prescription or package collection. `constants/frameLenses.js` supplies initial values. Saved types have string IDs, display properties, price, order, active state, auto-advance and a prescription flag. Defaults include single-vision, zero-power, progressive and frame-only. Both backend and frontend defaults currently mark ADD and PD required where applicable.
- **References.** Packages and fields use arrays of power type IDs. Empty means all. Fields have globally unique keys, so assigning a field to two types shares its constraints. `validators/frameLenses.validator.js` validates unique IDs, references, bounds and positive steps, with 1–12 types, up to 24 fields and 24 packages. Field order is absent from the Zod contract. No price bands exist.
- **Product dependencies.** `models/Product.js` stores legacy lensOptions and availableLensPackages IDs. `utils/lensPackageEligibility.js` checks eligibility and active packages. A nonempty product list overrides package product-type assignment. Missing enabledProductTypes defaults to eyeglasses. Mode compatibility still applies. `services/product.service.js` also writes package assignments. Contact lenses share package settings but have separate pack, color, power mode and prescription behavior, including compatibility aliases. Keep that flow isolated.
- **API.** Under /api/v1, GET /settings/frame-lenses returns the configuration through `routes/v1/settings.routes.js`. GET and PATCH /admin/settings use `routes/v1/admin.routes.js`, protect and authorize(ROLES.ADMIN), `controllers/admin.controller.js` and `services/settings.service.js`. PATCH validates updateSettingsSchema in `validators/admin.validator.js` with the nested frame schema. Preserve the service's package normalization. Frontend RTK Query `features/admin/adminApi.js` invalidates the Admin tag used by `features/settings/settingsApi.js`.
- **Admin.** `pages/admin/AdminFrameLensesPage.jsx` owns inline grouped editors, local cloned draft, dirty state, templates, reference updates and full configuration save. `AdminLensPackagesPage.jsx` also writes the entire block. Renaming propagates within the draft only. Deleting the last compatible ID can accidentally change a restricted list to all. Concurrent stale saves can overwrite another editor's changes. `lib/frameLenses.js` normalizes four known arrays and general settings, so an unknown top-level collection could disappear on save.

### Customer journey and pricing

1. `pages/store/ProductDetailsPage.jsx` calls useGetFrameLensConfigurationQuery, normalizes settings, holds lens and prescription selections and passes them to `components/product/LensSelectionDrawer.jsx`. The older inline option list is gated off. ContactLensConfigurator is separate.
2. The drawer uses React state and effects for step, mode, category, package, method, values and file. It sorts active choices, filters by applicability and eligibility, and uses LensPackageCard and LensPackageDetails. Frame Only bypasses packages. requiresPrescription controls entry. The footer adds frame, mode and package prices.
3. Active applicable fields render per eye or shared. `lib/frameLenses.js` powerChoices generates min + index × step through the last aligned value at or below max, rounds to four decimals and signs positive fractional labels with two decimals. It guards against more than 5,000 intervals. Manual validation checks at least one value, required flags, numeric bounds and step alignment or text length. There is no conditional Axis rule. The payload includes a string map such as rightEye:sph and leftEye:add, shared keys, legacy eye objects and pd.
4. FileReader produces an inline data URL for JPG, PNG, WebP, GIF or PDF up to 2 MiB. `validators/shop.validator.js` checks filename, MIME, base64, decoded size and signatures. It also accepts filename-only contact uploads and legacy later submissions. The frame UI offers manual and upload only. No extraction or upload pricing workflow exists. Keep customer files out of public lens media.
5. Redux `features/cart/cartSlice.js` persists items including prescriptions to localStorage. Subtotal sums (base price + lensOption.price) × quantity. Both local lineKey and server add/merge match product, variant and lens type only. Different prescriptions can collapse into one line. `pages/store/CheckoutPage.jsx` syncs through useMergeCartMutation and requests useQuoteOrderMutation. Local fallback totals can remain visible after quote failures.
6. Protected `routes/v1/cart.routes.js` and `controllers/cart.controller.js` call `services/cart.service.js`. resolveLensOption rebuilds mode and package prices from settings, ignoring submitted price. Frame Only uses mode price alone. Legacy product options can resolve before the configured mode path. Missing lens input is allowed. hydrate rereads products and settings, recomputes line totals and flags invalid lens selections. Merge replaces the server list and can silently skip invalid selections. Shop validation checks payload shape, without enforcing configured prescription rules.
7. Protected `routes/v1/order.routes.js` and `controllers/order.controller.js` use `services/order.service.js`. POST /orders/quote and order creation rehydrate and reject invalid lens selections. POST /orders/create-payment-intent uses the quote. Coupons reduce subtotal before shipping and rounded tax. Orders snapshot base price, lensOption including price, prescription and pricing totals. `models/Cart.js` includes legacy eye subfields and pd, while `models/Order.js` stores the values map and upload metadata/data without those separate eye fields. `components/product/PrescriptionSummary.jsx` displays snapshots for customers and admins. Preserve the map for custom fields and ADD.

## Phase 1 questions (resolved in Phase 2 below)

The existing unit is one configured frame times quantity. Package prices vary, but no code assigns prices to eye values. The master example says “Additional Price” and still requests confirmation. No option below is selected.

| ID | Question |
|---|---|
| D1 | For two eyes in different or identical bands, sum both charges, charge the higher one once, or use another pair rule? Does same-power entry follow exactly the same rule? |
| D2 | Add the result to mode plus package, replace the package price only, or replace the entire lens component? |
| D3 | Sum SPH, CYL and ADD, take the highest, or use another formula? Apply the eye rule per field or after combining each eye's fields? |
| D4 | Should a type's bands apply across all compatible packages or vary by package? |
| D5 | For valid selectable values in a gap, block selection, allow at base price, or require complete band coverage? What should happen outside supported bounds or off-step, including whether upload is allowed? The UI rejects invalid manual numbers today. |
| D6 | How should uploads be priced and when may payment proceed? Options include a confirmed fixed amount, verified manual values before payment or staff review. What happens to legacy later submissions? |
| D7 | If CYL is enabled and Axis disabled, require admins to enable Axis together or prohibit nonzero CYL? How should existing incompatible configurations be handled? |

Request worked examples for different eyes, mixed fields and upload before coding the price contract. Staff review or package overrides would change scope and storage. Confirm those workflows before adding any such structures.

## Proposed design and affected files

These are planning recommendations pending approval. No schema or API has changed.

- **Phase 2 backend.** Extend Settings, frameLenses defaults and validators above. Prefer an optional field list on each power type using the existing field schema with order and optional numeric bands (min, max, price). Absent list inherits applicable legacy fields, explicit list defines that type. Avoid two editable sources. Scope uniqueness by type, validate finite aligned inclusive bounds, reject overlaps and enforce the confirmed gap policy. Preserve explicit zero. Keep keys stable, ensure usable per-eye SPH, and resolve old required flags without rewriting stored settings. Check map limits of 40 values, 64-character keys and shorter legacy eye keys against allowed configurations. Address mismatches in shop.validator and drawer serialization.
- **API and pricing.** Extend existing settings GET/PATCH and public read. Protect sibling edits with scoped updates or a stale-write check across writers. Extract one backend resolver from cart.service into proposed `services/frameLensPricing.js` for selection, validation and approved pricing. Return canonical selections, lens and unit amounts and field errors. For guest previews propose a stateless POST /products/:id/lens-quote using existing product routes, controller, validators and request protections. Accept IDs and needed values only, never a trusted amount or raw file for a preview. No cart mutation. Distinguish partial estimates from payable quotes. Preserve authenticated cart/order endpoints and limits.
- **Phase 3 frontend.** Add `pages/admin/AdminEyePowerPage.jsx`, register via `constants/routes.js`, `layouts/AdminLayout.jsx` and `routes/AppRoutes.jsx`. Move inline editors, reuse design controls and RTK hooks. Update both existing admin writers and lib/frameLenses normalization. Check product assignment and contact editors for round-trip compatibility. Guard deletion with explicit reassignment when referenced, keep saved IDs stable and allow disabling. Surface validation next to the offending band.
- **Phase 4 frontend.** Modify LensSelectionDrawer, lib/frameLenses and ProductDetailsPage. Reuse existing input rendering. Mirror right into left while linked, allow independent editing after unlinking, treat zero as present, clear hidden values from submission and pricing, and reset incompatible state on type changes. Retain shared inputs, upload, keyboard navigation, mobile layout and sticky totals. Check summary rendering.
- **Phase 5 commerce.** Wire preview into product API and drawer, cancel or ignore stale responses. Update `features/cart/cartApi.js`, cartSlice, `components/layout/CartDrawer.jsx`, `pages/store/CartPage.jsx`, `components/cart/OrderSummary.jsx` and CheckoutPage where needed. Refresh guest estimates from server, reconcile authenticated totals and prevent payment on stale/error states. Include normalized prescription identity in local and server matching, keep distinct uploads separate without using raw files as UI keys. Revalidate add, merge, hydration, quote, intent and creation, reject invalid sync explicitly and require reconfirmation on price changes. Cover legacy option paths without imposing power on plain products. Reuse Cart and Order snapshots unless the approved rule needs extra persisted detail.

## Migration, rollback and risks

No bulk migration appears necessary for an additive optional schema. This depends on actual saved data. Before rollout, inspect an authorized read-only configuration export for missing SPH, renamed keys, Axis conflicts, required flags, stale IDs, package overrides and old carts. Test absent versus empty arrays with Mongoose defaults. Preserve global fields as fallback, materialize per-type settings only on an intentional save, and verify unrelated package edits preserve them. Never infer a medical field from a translated label. Flag ambiguous mappings for review. Existing products should keep package IDs. Open carts may need correction or a fresh quote. Never reprice historical orders.

Before release, back up the settings block and test restoration on isolated data. Keep old pricing active until all clients and server paths support the approved rules. On rollback stop new band edits and affected checkout, restore compatible code and the reviewed settings snapshot while preserving subsequent unrelated edits, invalidate caches and requote open carts. Do not run older full-block writers against new configuration unchecked. Retain order snapshots and uploaded files. Separate approval is required for live restoration or deployment. Exercise upload payload and browser storage limits, avoid logging prescription data and check that test fixtures contain no real customer information.

## Progress, tests and acceptance gates

- [x] **1 · Analysis.** Read master requirements and three references. Traced settings through admin and storefront, checked schema and validation differences, cart identity, server pricing and order snapshots. Reviewed existing test source including backend/tests/checkout.test.js for server price correction and upload handling. Static inspection only. No app tests run, live records accessed or runtime behavior certified. Acceptance is a documentation-only diff with decisions surfaced.
- [x] **2 · Backend, database and API.** Obtain approval and resolve D1–D7. Add backward-compatible contracts, validation and resolver tests before commerce wiring. Verify legacy fixtures, independent types, boundary precision, zero, gaps, overlap, invalid fields, unauthorized writes, stale updates and preview parity with approved examples. Pass isolated backend tests and confirm no historical writes.
- [x] **3 · Admin.** Move editors, add band controls and protect references. Extend AdminFrameLensesPage.test.jsx and AdminLensPackagesPage.test.jsx, add AdminEyePowerPage.test.jsx alongside the page. Verify CRUD, disabling, ordering, save/reload, independent bands, package preservation, invalid input feedback and admin-only access. Retire old controls only once parity passes.
- [x] **4 · Customer UI.** Implement the compact table and checkbox transitions. Extend LensSelectionDrawer.test.jsx and ProductDetailsPage.test.jsx. Verify both eyes, blank versus zero, Axis per eye, optional ADD/PD, disabled fields, linked/unlinked changes, upload replacement, back/reopen, nonprescription bypass, responsive layout and keyboard use. Run contact regression tests.
- [x] **5 · Pricing and commerce.** Connect all amount consumers. Extend cartSlice.test.js and backend/tests/checkout.test.js. Verify worked examples, quantities, same SKU with different prescriptions, tampered prices, guest sync, expired settings, failed quote, upload policy, coupon, tax, payment and persisted totals. Acceptance requires server agreement through order creation and unchanged prior orders.
- [x] **6 · Verification work.** Ran local admin-to-order, regression, security and rollback checks, reviewed changed paths and recorded failures below.
- [x] **7 · Local production readiness.** Fixed the stock race and both browser regressions. All local suites passed.
- [ ] **Release acceptance.** Resolve staging checks and obtain explicit approval. No deployment performed.

After each phase update this log with actual changed files, tests, failures, fixes and remaining tasks. Stop for explicit next-phase approval.

## Phase 2 results

Approved sequence is backend, tests, then admin. D1–D7 resolved. Sum all priced fields across both eyes including identical values, shared values once. Add to mode plus package across all packages. Upload and later keep base lens price. Require Axis enabled with CYL, valid Axis for nonzero CYL and complete aligned active coverage. Unconfigured legacy fields can still be stored. Manual quotes reject missing prices on entered SPH, CYL or ADD, including zero. Configure explicit zero-price ranges for free values.

Implemented the existing field array with order and optional ranges of powerType, min, max, price, isActive instead of nested type copies. Disjoint type assignments can reuse a key with independent constraints. No migration, backfill, production writes or order changes. Integer ticks support four power decimals and two price decimals. GET/PATCH admin/settings supports an optional frameLensUpdatedAt conflict check, guarded deletion and full configuration editing. GET settings/frame-lenses excludes inactive ranges. POST /api/v1/products/:id/lens-quote accepts baseType, optional packageId and prescription with method and manual values. It returns charges, powerPrice, framePrice, modePrice, packagePrice, lensPrice and unitPrice. Preview does not store uploads or alter carts. Actual commerce integration remains Phase 5.

Changed backend/src constants/frameLenses.js, controllers/product.controller.js, models/Settings.js, routes/v1/{product,settings}.routes.js, services/{cart,settings}.service.js, validators/{admin,frameLenses,shop}.validator.js and backend/tests/admin.test.js. Added backend/src/services/frameLensPricing.js and backend/tests/frameLensPricing.test.js.

Isolated MongoDB tests passed for pricing (2), admin and bulk package APIs (21 combined), plus 13/14 checkout tests. Concurrent last-unit checkout returned two successes in the inventory test. Backend npm run lint found two unused parameters in unchanged paymentProvider.js line 98. Neither inventory nor payment provider was changed.

## Phase 3 results

The protected /admin/eye-power route and sidebar item reuse the existing editor with a page-specific section list. Expandable type and field controls now live on Eye Power. Lens for Frames retains categories, the package link, general settings and a link to Eye Power. Stable saved IDs protect references. Deletion requires confirmation and referenced types must be unlinked and saved first or disabled. The inline range table edits the selected type and field in the same settings draft. Native numeric checks handle required values, bounds and increments. The API validates coverage, relationships and overlaps at save and returns messages through the existing toast flow. Reassign or remove ranges before removing a field's type association. Type-specific independent constraints use the same field key on disjoint sets of types.

Changed frontend/src/constants/routes.js, layouts/AdminLayout.jsx, routes/AppRoutes.jsx and pages/admin/{AdminFrameLensesPage.jsx,AdminFrameLensesPage.test.jsx,AdminLensPackagesPage.jsx}. Added pages/admin/PowerRanges.jsx. Both settings editors pass the settings timestamp to detect conflicting changes. Extended backend/tests/admin.test.js for stale saves and overlapping ranges.

Final frontend checks passed. npm test -- AdminFrameLensesPage AdminLensPackagesPage LensSelectionDrawer --no-file-parallelism passed 20/20 after narrowing a slow test fixture. npm run lint and npm run build exited 0. Backend rerun covered admin, bulkLensPackage, checkout and frameLensPricing. Only the concurrent checkout inventory assertion failed again. Checked normalized Settings against the API schema. UI remount tests use mocked query hooks, while API tests persist and reread actual settings in isolated MongoDB. No live admin browser session, production data changes or deployment. No customer drawer redesign. Before Phase 5 ensure all supported priced fields have explicit coverage and verify the stored data against the new rules. Remaining phases require separate approval.

## Phase 4 results

Refactored frontend/src/components/product/LensSelectionDrawer.jsx in place. The existing three steps, upload, package navigation, help, sticky summary and completion callback remain. Manual entry uses a fixed-layout semantic table with eye-specific accessible names and shared controls below. The same-power toggle copies the right eye (left if right is entirely blank), then mirrors edits from right to left. Unlinking retains the synchronized values for independent edits. CYL and Axis start hidden unless restored, require Axis per nonzero CYL and are cleared on opt-out. Manual and upload drafts survive method switches. Legacy eye objects and PD are read alongside the saved values map. Changing power type clears incompatible manual input.

Updated frontend/src/lib/frameLenses.js for signed, precision-aware power labels and frontend/src/pages/store/ProductDetailsPage.jsx to guard loading and failed settings and clear obsolete selections when configuration changes. The drawer uses sorted active fields and matching ranges. SPH is mandatory and other fields are optional except conditional Axis. Added regression coverage in frontend/src/components/product/LensSelectionDrawer.test.jsx.

Pricing is unchanged. Until Phase 5 the manual path requires exactly one active zero-price match for each entered SPH, CYL, ADD and any other explicitly priced field. Missing ranges on legacy types therefore prevent manual completion. Upload remains available at the approved base lens price. This UI guard does not revalidate existing carts or protect against changes on another client. No backend, admin or checkout changes in this phase.

Verification passed. Frontend npm test -- --maxWorkers=2 --minWorkers=1 --testTimeout=20000 passed 83 tests in 22 files. npm run lint and npm run build exited 0. Mounted the drawer locally in headless Chrome using Vite and checked 320, 390, 768, 1280 and 1600 px widths with cylindrical controls expanded. Equal eye columns, no measured table overflow and footer actions in view. Visually inspected 390 and 1280 px renders. Tests used local fixtures, not production purchases or real mobile devices. Remaining work includes authoritative quote and cart integration in Phase 5, followed by Phase 6 regression and end-to-end checks. No deployment.

## Phase 5 results

The drawer now replaces the Phase 4 temporary surcharge block with debounced, cancellable POST /api/v1/products/:id/lens-quote requests for complete selections. The current request must match the response before completion. Incomplete inputs show the base total, errors block submission, and the sticky summary shows the frame, package, applicable mode fee, power and final total. The cart refreshes guest prices on opening and quantity edits. The preview omits uploaded files. Full frame uploads must pass the existing file checks at cart submission.

The shared server resolver applies active product, mode, package, field and range checks for preview, cart add, merge and rehydration. Both eyes are charged, including equal powers, with each applicable field added once per entered value. Shared fields count once. Ranges apply across packages for the chosen mode. SPH, CYL and ADD require explicit configured prices when entered. Upload and legacy later use the approved base lens amount. A missing price is an error, distinct from an explicit zero. Existing coupon, shipping and tax rules remain in place.

Different prescriptions remain separate lines. Invalid selections stay removable and cannot be quoted for checkout. Server pricing is derived again at order quote, intent and order creation. Client checkout submits the returned quoteId and asks for explicit acceptance on changed pricing. A stale revision returns 409. The server requires a reviewed revision for manual charges or changed stored amounts. Unchanged legacy non-manual flows retain API compatibility. Razorpay's expected gateway order ID is stored against the quoted cart and checked by the provider. A post-payment confirmation error warns the customer to check before paying again. No live gateway transactions were run.

Cart and Order lensOption now include modePrice, packagePrice, powerPrice and per-field charges. The existing lensOption.price already includes these charges. Order displays add that amount once to the stored frame price. Manual values are flattened for JSON on read. Cart paymentIntent records the gateway order ID and quote revision. Changes are additive. No migration, live data change, production deployment or historical repricing.

### Files changed in Phase 5

- backend/src/models/Cart.js and Order.js, services/cart.service.js, frameLensPricing.js, order.service.js, providers/paymentProvider.js, validators/shop.validator.js.
- backend/tests/checkout.test.js and bulkLensPackage.test.js. Updated successful package fixtures to include valid prescriptions and added missing-prescription rejection coverage.
- frontend/src/components/product/LensSelectionDrawer.jsx and its test, components/layout/CartDrawer.jsx, features/cart/cartSlice.js and its test, lib/format.js, pages/store/ProductDetailsPage.jsx, CartPage.jsx, CheckoutPage.jsx, OrderSuccessPage.jsx and pages/account/OrderDetailsPage.jsx.
- Added frontend/src/features/cart/lensQuote.js, useCartLensPrices.js, useCartLensPrices.test.jsx and frontend/src/pages/store/CheckoutPage.test.jsx.

### Verification and remaining limitations

- Frontend npm test -- --maxWorkers=2 --minWorkers=1 --testTimeout=20000 passed 87/87 across 24 files. Includes stale responses, linked eyes, cart line identity, guest upload repricing, checkout confirmation and failed quote blocking. Frontend npm run lint and npm run build passed.
- Backend npm run lint passed. npm test -- checkout.test.js frameLensPricing.test.js admin.test.js bulkLensPackage.test.js razorpay.test.js passed 41/42 on isolated MongoDB. Covered different bands, signed endpoints, progressive CYL and ADD, invalid data, package changes, zero and frame-only modes, uploads, tampered prices, quantity, admin edits, stale payment and order rejection, confirmed totals and immutable snapshots. Only the previously recorded concurrent last-unit test failed again. Two simultaneous checkouts can both succeed against the last unit. Inventory reservation across requests is unresolved and should be addressed before release.
- Unit and integration checks used simulated provider responses. Browser end-to-end purchase coverage, live gateway verification and regression work are still outstanding. Explicit free ranges must exist for supported free manual powers. No price ranges have been seeded. Phase 6 results follow.

## Phase 6 implementation report (historical results, see Phase 7 for current status)

**Recommendation — hold deployment.** The Eye Power checkout passed in a production frontend build against a disposable Express/MongoDB store. The entire project is not green. No production records, email delivery, external payments or production deployment were used. No business rule in D1–D7 remains undecided. The actual type-specific range records and prices still require operator verification and approval.

### Final architecture and verified functionality

| Area | Implemented and verified | Evidence |
|---|---|---|
| Admin | Existing protected layout and settings API serve /admin/eye-power. The shared editor separates power types, fields and a new inline pricing table from categories and general drawer settings. IDs remain stable. | Admin component tests, API save/read, reference checks, multi-type create, disable, reactivate, unlink and delete, plus browser label and range changes across refresh. A signed-in customer was redirected away from the editor. |
| Storefront | The existing three-step drawer uses active settings, per-eye columns and shared fields. SPH is compulsory. Unlinking preserves the synchronized values. Hidden cylinder values are excluded and each nonzero CYL requires its own Axis. | Component tests for custom fields, saved values, optional inputs and upload switching. Browser checks for SPH, linked and independent eyes, Axis, excluded prompts, equal fit and footer visibility at widths 320, 390, 768 and 1366. Chrome viewport emulation only. |
| Pricing | A single server resolver validates product, package, mode and numeric steps. Active bands are inclusive, non-overlapping and complete for configured schedules. Four decimal power ticks and two decimal price precision. | Unit and API tests exercised positive, negative, zero and off-step values, inactive, overlapping, duplicate and missing bands, independent mode schedules, equal eyes, progressive CYL/ADD, zero power, frame only and uploads. |
| Commerce | Debounced previews, cart refresh and server hydration, quantity updates, live confirmation before payment and immutable order snapshots. | Real isolated browser purchase with two SPH bands and CYL. Linked eyes showed ₹250. Different eyes and CYL produced ₹125 + ₹220 + ₹35 = ₹380. Cart, order subtotal and order details reflected the same charge. After merging bands and saving a different price, the reloaded order still showed ₹380. |
| Regression | Existing package eligibility, contact paths, frame settings, upload handling, coupon, auth and order tests ran. | Suite results below. No claim of full live payment, promotional or physical-device coverage. |

The unit price is frame plus type plus compatible package plus each applicable charge for the submitted eye values. Charge identical eyes twice and shared inputs once. Multiply the unit price by quantity. The saved lensOption.price already includes the power component. The approved upload and legacy later paths retain base lens pricing. The file is validated separately from the quote. A missing manual price for SPH, CYL or ADD blocks completion, even when the selected value is zero. No OCR or second pricing engine was added.

### Security review and cleanup

- Rechecked admin role middleware, anonymous and customer restrictions, configuration references, explicit active status, alignment, field scope, stale settings writes, conflicting prescription representations and client-side price overrides. Server prices prevailed. Invalid requests failed in isolated tests. Confirmed checkout rejects stale quote revisions before intent and order creation. Existing gateway verification tests used fixtures.
- Public settings now exclude disabled power types, disabled or inapplicable prescription fields and inactive prices. The admin retains the full draft. Verified the public response excludes support email. Existing public package compatibility metadata is unchanged.
- New frame cart submissions cannot select the legacy later method to skip entry. Existing stored later records remain readable. A legacy guest-only selection without a matching server line needs a new prescription or upload. Contact handling remains separate.
- Removed unreachable inline product selectors, hardcoded fallback options and an unused validator export. Checkout avoids a redundant cart upload on delivery or coupon changes and still requests a fresh quote. The delivery change regression test passed. No dependencies were added. Diff whitespace checks passed.
- Seeded browser checkout tests now choose in-stock eyeglasses deterministically and complete required lens selection. The older test named live_order ran only on loopback against the disposable store, regardless of its console wording.

### Final verification log

| Command or check | Recorded result |
|---|---|
| backend · npm.cmd test | 115 passed, 1 failed in 14 suites. Includes database-backed integration tests. The last-unit test at backend/tests/checkout.test.js returned two successful orders instead of one. |
| frontend · npm.cmd test -- --maxWorkers=2 --minWorkers=1 --testTimeout=20000 | 88 passed across 24 files. |
| backend and frontend · npm.cmd run lint | Both passed. |
| frontend · npm.cmd run build | Passed. Neither project defines a type-check script or a TypeScript configuration. There is no separate backend build script. |
| frontend · $env:E2E_BROWSER_CHANNEL='chrome' followed by node e2e/run-eye-power.mjs | Passed against a local production frontend preview, seeded disposable MongoDB and mock services. Requires both projects' installed dependencies, available local port 5394, Chrome and a usable MongoDB test binary. |
| Six pre-existing Playwright cases | Latest individual outcomes across runs were four passes and two failures. Admin dashboard and category redirect passed. Both checkout cases passed together on rerun after fixing the fixture selection. Banner management expected Add Banner, and the catalog test expected a See the world heading. Those two checks remain red. |
| Baseline comparison with isolated git archive of f8cf4f6 | Original backend passed 109 of 110 tests. The last-unit race reproduced independently. The same banner, home heading and variable product selection problems reproduced on the original frontend. The checkout test that skipped required selection depended on which product appeared first. |
| Rollback rehearsal | The isolated admin API test backed up the seed configuration, applied two independent schedules, disabled and re-enabled a type, detached references, removed the fixtures and restored the original types. Saved-order stability was separately verified after repricing. No full production recovery rehearsal. |

A development-server run returned to login on one reload. The dedicated production-build run passed repeated reloads. The cause of that intermittent development-session result was not established. No change was made to authentication. Initial sandbox connection failures were resolved by running browser, app and database together locally.

### Final database and API contract

- Settings.frameLensConfiguration.prescriptionFields adds order and optional ranges with powerType, min, max, price and isActive. Shared definitions can be split by disjoint type memberships. Cart and Order lensOption add modePrice, packagePrice, powerPrice and charges. Cart paymentIntent associates the server gateway order with a quote. Order price, lensOption and prescription.values remain snapshots. No destructive migration.
- Under /api/v1, admin GET/PATCH /admin/settings accepts the expanded configuration and optional frameLensUpdatedAt for stale-write protection. GET /settings/frame-lenses supplies the store. POST /products/:id/lens-quote accepts baseType, optional packageId and prescription and returns verified per-unit components. Cart writes, merge and reads use the shared resolver. POST /orders/quote returns quoteId. The client sends it to /orders/create-payment-intent and /orders. A conflict requires a new review. No client sum authorizes payment.

### Deployment and rollback checklist

1. Keep release on hold. See Phase 7 for inventory and browser regression results. Verify the payment provider in an approved staging environment, including price changes during payment and reconciliation after an interrupted callback.
2. Before any authorized rollout, back up the global settings document and database, retain the previous compatible client and server builds and record existing package and power IDs. Inspect actual configurations and open carts on a copy. No production inventory or settings were inspected here.
3. No bulk backfill is required. Validate active per-eye SPH, Axis with CYL, bounds, increments and complete prices for all applicable powers. Explicitly configure zero-price bands for free powers. Do not import any example prices. Confirm both package compatibility and comparison with representative historical orders. Stage the client and server together to avoid incompatible writes.
4. If rollback is needed, pause affected checkout and settings edits. Reconcile pending gateway orders before retrying payments. Restore compatible builds and only the backed-up frame configuration after reconciling concurrent edits. Invalidate stale settings and require a new cart quote. Preserve uploaded files and placed order snapshots. Verify readback and checkout on an isolated copy before reopening. Seek explicit approval for any live change.

### Phase 6 file inventory

Earlier phase sections list the underlying implementation. This phase revised backend/src/routes/v1/settings.routes.js, backend/src/services/cart.service.js, backend/src/validators/shop.validator.js, backend/tests/admin.test.js, checkout.test.js and frameLensPricing.test.js. Frontend revisions cover frontend/src/pages/store/ProductDetailsPage.jsx, CheckoutPage.jsx and CheckoutPage.test.jsx, frontend/playwright.config.js, frontend/e2e/checkout.spec.js and live_order.spec.js. Added frontend/e2e/eye-power.spec.js and frontend/e2e/run-eye-power.mjs. Updated this document. Temporary browser configuration and baseline source copies were removed.

## Phase 7 · Production readiness

### Inventory and browser regressions

- `backend/src/services/order.service.js` aggregates quantities by product across prescription lines. Quote checks availability. Order submission conditionally decrements stock and increments soldCount in one MongoDB write per active product, before creating a pending order and invoking server payment processing. A lost race returns HTTP 409 and leaves the cart for review. Only successfully claimed quantities are restored on a handled failure before confirmation. Post-confirmation notifications cannot trigger compensation.
- Customer cancellation rejects pending orders, including declined payments. The cancellation write checks the previous status so only the winning request returns inventory. No schema migration, new dependency or change to prescription pricing.
- `backend/tests/checkout.test.js` checks the last unit, sold count, a second product selling out after quote, reversal after a declined payment, attempted cancellation following a decline and competing customer cancellations.
- `frontend/e2e/admin.spec.js` opens the current Add another banner control and checks its dialog. `frontend/e2e/storefront.spec.js` uses New arrivals and View all to navigate to All Eyewear and open a product. `frontend/e2e/run-eye-power.mjs` accepts --all for the full isolated suite. The default remains the Eye Power scenario.

### Phase 7 verification results

| Location and command | Final result |
|---|---|
| backend · `npm.cmd test` | 117/117 across 14 suites including database-backed checkout. The last-unit test required one success, one conflict, zero remaining stock and one sale. |
| frontend · `npm.cmd test -- --maxWorkers=2 --minWorkers=1 --testTimeout=20000` | 88/88 across 24 files. React Router future flag warnings remain. |
| frontend · `$env:E2E_BROWSER_CHANNEL='chrome'` then `node e2e/run-eye-power.mjs --all` | 7/7 Playwright tests in one run with a local production build, disposable database and mock payments. |
| Both projects · `npm.cmd run lint` | Passed. |
| frontend · `npm.cmd run build` | Passed. No separate backend build or project type-check script. |
| Repository · `git diff --check` | Passed with Windows line-ending warnings. |

**Decision — ready for staging.** All three Phase 6 failures are resolved locally. Production approval remains pending.

### Operational limits

Inventory writes are atomic per product. A process crash between writes, an ambiguous database acknowledgement or failed compensation can require reconciliation. Before retrying an interrupted purchase, compare order status and gateway records with inventory and sales counts. The browser can complete a gateway payment before the server receives the final order request. Exercise that stock-conflict case and the recovery or refund process in staging with Razorpay test credentials. The local mock cannot prove gateway settlement.

Before deployment verify approved pricing bands, including explicit free ranges, on a staging copy. Repeat concurrent checkout with staging inventory. Follow the backup and rollback checklist above. Pause checkout and reconcile in-flight reservations before a rollback, since the older server can oversell. No production changes were made.
