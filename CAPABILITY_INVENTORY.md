# ARTHA — Capability Inventory & Build Log

**Day 1 audit:** 2026-12-12 · **Commit:** `3b08cdb` (`fix(api): prevent 429 lockouts from global rate limiter`) · **Branch:** `main`
**Day 2 build (Tier 1):** 2026-12-15 — Slices A–D — committed `0f27b08`.
**Day 3 build:** 2026-12-15 — Slices E–F (MITRA evidence envelope + tenant isolation) — committed `0f27b08`.
**Day 4 build (Tier 2 FP&A):** 2026-12-16 — Slices G–I (budgets, cash-flow forecast, project costing) — committed `0f27b08`.
**Day 5 build (Tier 2 completion + hardening):** 2026-12-21 — period-close / consolidation correctness, duplicate-posting guards, tenant-scoped signals, profitability / risk indicators / scenario modelling — committed `62be0da`.
**Day 6 build (Tier 3):** 2026-12-22 — settlement batches, account statements, upcoming-payments view, finance-specific exception rules, test coverage (+54 tests) — **uncommitted** for review.
**Method:** verified against running code and a live database, not against documentation.

---

## Day 6 build report — settlements, account statements, finance exceptions (2026-12-22)

All work below ran against `artha_test` on `localhost:5099`. **Nothing was written to the live `artha` database** — verified by before/after counts (§Day 6 evidence). Everything left **uncommitted** for review.

Scope: mandate §6 Tier 3 items 12–14. All endpoints live under existing route-map prefixes (`/api/v1/banking`, `/api/v1/signals`, `/api/v1/ledger`, `/api/v1/invoices`) → **zero `capability_route_map` changes** (contract stays v1.3.0).

### Built (4 work items)

| # | What | Key files |
|---|---|---|
| 1 | **Settlement batches** (item 12) — apply one payment across several invoices: `Settlement` model = batch header + legs, `SETL-YYYYMMDD-NNNN` pre-minted (`mintSettlementId`) so each leg payment carries `[SETL-…]` in its notes, compound unique `{companyId, settlementId}` (per-workspace, mirrors Invoice), `companyScope`; `POST/GET /api/v1/banking/settlements` (create admin/accountant, reads incl. viewer; filters on settlementType/status, pagination, get by SETL id or `_id`, 404 unknown). **Every leg delegates to `invoiceService.recordPayment`** → posts its own `-PMT-` JE through the standard path → **no second ledger**; legs are deliberately *not* one transaction, so a mid-batch failure yields an honest `partial` status; rejected batches (type/direction/overpay/unknown/duplicate invoice/bad method/empty) → 400 and post nothing; `SETTLEMENT_RECORDED` audit event with explicit `category: 'financial'` | `models/Settlement.js`, `services/settlement.service.js` (pure `planSettlement`), `controllers/settlement.controller.js`, `routes/banking.routes.js`, `models/AuditEvent.js` |
| 2 | **Account statement** (item 12) — `GET /api/v1/ledger/accounts/:account/statement?from&to&limit&page`: dated movements + running balance per CoA account from **POSTED `JournalEntry.lines`** only (drafts excluded); balance signed by `normalBalance` (Dr-nature ΣDr−ΣCr, Cr-nature ΣCr−ΣDr); `openingBalance` = everything strictly before `from`, `closingBalance` = opening + in-range movements, `totals`, pagination, `basis` echoed; tenant-scoped CoA resolution (foreign → 404, unknown → 404), `400` on `from > to` / invalid dates; viewer GET allowed | `services/accountStatement.service.js` (pure `buildStatementRows`), `controllers/ledger.controller.js`, `routes/ledger.routes.js` |
| 3 | **Finance-specific exception rules** (item 13) — `financeException.service` with 5 pure rules: `UNBALANCED_POSTED_JE`, `DUPLICATE_JE_REFERENCE`, `STALE_DRAFT_JE`, `OVERDUE_PAYABLE`, `NEGATIVE_CASH`. `POST /api/v1/signals/exceptions/evaluate` (admin/accountant) runs all rules, persists `SIG_FIN_*` signals (severity + `[CODE]` recommendation + `rule_code`, `FINANCE_EXCEPTION`/`FINANCE_RULE` source), **dedup = one signal per rule per day** (re-evaluate does not double-store), and **auto-resolves** signals whose condition cleared; `GET /api/v1/signals/exceptions` scoped list (viewer OK); `POST /exceptions/:id/resolve` manual (already resolved → 400, unknown → 404). Registered in signalEngine `RECOMMENDATIONS` + SETU `VALID_SIGNAL_TYPES`/`VALID_MODULES`/`VALID_ENTITY_TYPES` + inference map (jest-pinned) | `services/financeException.service.js`, `controllers/signal.controller.js`, `routes/signal.routes.js`, `services/signalEngine.service.js`, `services/setu.pipeline.js` |
| 4 | **Upcoming-payments view** (item 12) — `frontend/src/pages/reports/UpcomingPayments.jsx`: reads the existing `GET /invoices/payables/schedule`, weekly bar chart, urgency badges, CSV export; route `/reports/upcoming-payments` + Sidebar / Navbar / CommandPalette / PageHeader entries | `frontend/src/pages/reports/UpcomingPayments.jsx`, `frontend/src/App.jsx`, `Sidebar.jsx`, `Navbar.jsx`, `CommandPalette.jsx`, `PageHeader.jsx` |

**Design invariants held:** no second ledger (settlement legs = `recordPayment`, each posting its own JE); estimates ≠ actuals (statement reports posted actuals only); RBAC unchanged (viewer read-only, evaluate/resolve admin+accountant); no invented APIs — SETU dispatch failures stay logged-and-caught exactly as before.

### Bugs found by Day-6 testing (fixed)

1. **`openingBalance` cosmetic bug** — returned `'0'` instead of `'0.00'` when no `from` parameter (statement asserts two decimals everywhere).
2. **`ComplianceSignal.dispatch_status` enum rejected its own writers' values** — `signalEngine.dispatchToSetu` writes `retry_scheduled` / `retry_exhausted` through validator-free `updateOne`, so those values are already in stored documents; the first later `.save()` (manual exception resolve) threw `ValidationError` → **500 on resolve**. Enum extended with both values (additive — the data already contained them).
3. **SETU VALIDATE rejected the new signals** — `SIG_FIN_*`, `FINANCE_EXCEPTION`, `FINANCE_RULE` were missing from `VALID_SIGNAL_TYPES` / `VALID_MODULES` / `VALID_ENTITY_TYPES` (every phase registers its types there); registered + `SIGNAL_TYPE_SOURCE_MAP` entries, with a jest assertion pinning every rule type to the registry so it cannot silently drift again.

### Test evidence (all green, run 2026-12-22)

| Harness / suite | Result |
|---|---|
| Day 6 E2E (`test-day6.js`) | **134/134** — A settlements **52** (batch receipt full+partial, `SETL-` mint, per-leg `-PMT-` JEs balanced via lines, invoice `paid`/`partial` status, list/get/filters/404, 7 validation 400s that post nothing, viewer 403/200, payment-direction bill settlement, `SETTLEMENT_RECORDED` audit carrying the settlement id, cross-tenant isolation); B statement **23** (running balance 1000→700→1200→1000, opening/closing/totals, draft excluded, range openings, credit-nature AP, pagination, 400/404s, cross-tenant 404); C finance exceptions **35** (all 5 rules fire on fixtures — delta 50.00 / dup count 2 / overdue 650 / −500 cash — dedup on re-evaluate, scoped list + recommendation/severity/source, RBAC, auto-resolve 3 on clear while baseline stale draft stays active, manual resolve + guards, final statuses); D payables schedule **16** (7/30/60-day windows, paid/past-due excluded, viewer); END restore **8** (CoA, balances incl. account 5000, invoices, JEs, settlements, signals, no D6 leftovers) |
| Day-5 re-run | **131/131** — no regressions |
| Day-4 re-run | **86/86** — no regressions |
| Day-3 re-run | **109/109** — no regressions |
| Day-2 re-runs | **39/39** parties · **53/53** purchases · **57/57** approvals — no regressions |
| Jest (`npx jest`) | ✅ **11 suites / 118 tests** (baseline 7/64 → **+4 suites, +54 tests**, all DB-free) |
| Coverage (`jest --coverage`) | services **5.16%** (was 4.48%), overall **6.28%** (1157/18402); `routes` still **0%** — item 14 not finished |
| Frontend build | ✅ 2819 modules, no errors |
| Live `artha` before **and** after | ✅ **Unchanged** — ledger 30, journal 11, invoices 4, expenses 3, users 18, CoA 40, provenanceblocks 17, audit 73, customers 0, vendors 0, approvalrequests 0 |

Test-DB baseline note: `artha_test` already carried **2 stale draft JEs** and **Bank Account 1010 at −129,800** from earlier runs — `STALE_DRAFT_JE` / `NEGATIVE_CASH` legitimately fire on them, so the C-section assertions are baseline-proof (fixture-scoped, not absolute-zero).

### Defects / debt found during Day 6 (left as-is)

1. **`ledgerService` computes `totalDebit`/`totalCredit` but the `JournalEntry` schema has no such fields** — mongoose strict mode silently drops them, so stored JEs never carry totals; every reader sums `lines` (the real source of truth). Harmless today, misleading for anyone reading the service. *Fix candidate: add the fields to the schema or stop computing them.*
2. **`signalEngine` writes `SetuDispatch.status = 'dead_letter'`** but the schema has no top-level `status` field (only `ack.status` + `deliveryStatus`) — the write is stripped silently. *Fix candidate: `deliveryStatus: 'DEAD_LETTER'`.*
3. **Item 14 unfinished** — `routes` coverage still 0%; services coverage improved (4.48% → 5.16%) but far from complete.

---

## Day 5 build report — period close, consolidation correctness, FP&A analytics (2026-12-21)

All work below ran against `artha_test` on `localhost:5099`. **Nothing was written to the live `artha` database** — verified by before/after counts (§Day 5 evidence). Committed `62be0da`.

### Built / fixed (7 work items)

| # | What | Key files |
|---|---|---|
| 1 | **Invoice / ledger duplicate guards** (acceptance scenario 3) — re-send refused (`400 Only draft invoices can be sent`), overpay refused, payment JE now carries a `-PMT-<n>` reference so it can never collide with the send JE's `reference = invoiceNumber`, prepay-then-send produces **zero phantom AR JE**, client payment reference preserved | `services/invoice.service.js` |
| 2 | **Consolidation correctness** (acceptance scenario 4) — `generateConsolidatedReport` / `getConsolidatedTrialBalance`: aggregate **exactly the requested companies** (foreign excluded, cross-tenant read eliminated), N× double-count of shared balances removed, `totals`-key `TypeError` fixed, string/ObjectId query mismatch fixed; consolidated TB dedupes account codes, echoes `basis` / `asOfDate` / `companiesConsolidated`, rejects empty/invalid `companyIds` with 400 | `services/multiCompany.service.js` |
| 3 | **Period-close hardening** (§2A #10) — `getQuarterMonths` off-by-one fixed (Q1 closes months 1–3, month 4 stays open), `calculatePeriodDates` Apr–Sep `startYear` off-by-one fixed (periods now `April 2026`… correct year), `caWorkflow.getTrialBalance` now honours `asOfDate` (was ignored), TB `isBalanced` computed (was hardcoded `true` — a planted unbalanced POSTED JE now reports `false`), closing **and** depreciation JEs validated + posted (were left draft, excluded from the close snapshot), close checklist (`allJournalsPosted` excludes drafts, `trialBalanceBalanced`, snapshot debits = credits), re-close → `400 Period already closed`, quarter via month-close → `400 Not a monthly period`, GST/TDS reconciliation flags, annual close cascades Q2–Q4 | `services/caWorkflow.service.js` |
| 4 | **Tenant-scoped compliance signals** (acceptance scenario 5) — `ComplianceSignal` gains `companyId` + `companyScope`, cross-company read guard; overdue-invoice evaluate → exactly one signal per fixture per day (dedup on re-run) with `severity`, recommendation and `companyId` stamped; another tenant's admin cannot see it | `models/ComplianceSignal.js`, `controllers/signal.controller.js` |
| 5 | **FP&A analytics service (new)** — `fpAnalytics.service`: profitability by **customer / product / company** (revenue from posted sales JEs, cost from posted purchase bills, margin, ≥3 assumptions, `basis` echoed, draft/cancelled excluded); **6 risk indicators** — `AR_OVERDUE_RATIO`, `DSO_DAYS`, `CURRENT_RATIO`, `CASH_COVERAGE_MONTHS`, `OPERATING_RESULT_90D`, `GST_OUTPUT_EXPOSURE`, each with `label`/`value`/`unit`/`threshold`/`status`/`basis`; **scenario modelling** — base actuals kept strictly separate from projection, revenue/cost/delay shocks, uniform-collection delayed-revenue fraction `min(max(delayDays,0)/rangeDays, 1)` where `rangeDays = max(1, round((end−start)/86400000)+1)`, 5-row sensitivity (−20%..+20%), `scenarioLabel` states projections are **not actuals** | `services/fpAnalytics.service.js` (new) |
| 6 | **Three report endpoints** — `GET /reports/profitability?dimension=customer\|product\|company`, `GET /reports/risk-indicators`, `POST /reports/scenario-model`; role-gated (viewer GET → 200, viewer POST → 403), range validated (`400 endBeforeStart`), writes audited via the new `REPORT_GENERATED` event type | `routes/reports.routes.js`, `controllers/reports.controller.js`, `models/AuditEvent.js` |
| 7 | **Governance route map v1.3.0** — `POST /reports/scenario-model` was blocked `403 AUTHORITY_VIOLATION` (capability `ARTHA-FINREPORT-001` is read-only, and the adversarial suite **pins** that: A02 asserts FINREPORT has no mutating endpoints). Fixed **without touching the contract**: added the longest-prefix entry `/api/v1/reports/scenario-model` → `ARTHA-LEDGER-001` (LEDGER already owns write-side prefixes) **before** `/api/v1/reports` — the middleware matches first-array-entry, not longest string | `contracts/capability_contracts/capability_route_map.json` |

### Bugs found by Day-5 testing (fixed)

1. **Consolidation cross-read** — report/TB aggregated every visible company instead of exactly the requested IDs (foreign tenant data could enter totals).
2. **Consolidation N× double-count** — balances shared across the aggregation were counted once per contributing company.
3. **`totals`-key `TypeError` + string/ObjectId mismatch** — totals read a key the aggregation never wrote (crash on some shapes), and mixed string/ObjectId in the query.
4. **`caWorkflow.getTrialBalance` ignored `asOfDate`** — always returned full-history balances.
5. **`generateTrialBalance` hardcoded `isBalanced: true`** — an unbalanced POSTED JE still reported balanced; now computed (test proves `false`, then `true` after removal).
6. **`getQuarterMonths` off by one** — Q1 closed months 1–4 instead of 1–3 (month 4 wrongly closed by the Q1 close).
7. **`calculatePeriodDates` Apr–Sep `startYear` off by one** — wrong year on period names/dates for H1 months.
8. **Closing & depreciation JEs never posted** — created but left `draft`, so the close snapshot excluded them.
9. **Sales payment reference collided with send reference** — payment JE reused `reference = invoiceNumber`, so two JEs could share one reference; payment now uses `-PMT-<n>` (Day-5 asserts exactly 1 JE per reference on the send side).
10. **`ComplianceSignal` unscoped** — no `companyId` → cross-tenant signal visibility.
11. **`runScenario` unlabelled projection** — outputs could be mistaken for actuals; base actuals now separated, `scenarioLabel` + assumptions added.
12. **`delayedFraction.toDecimalPlaces` TypeError** — `Math.min` returns a plain number but `.toDecimalPlaces` is Decimal-only: every scenario call crashed; wrapped in `new Decimal(...)`.
13. **`REPORT_GENERATED` missing from the `AuditEvent.eventType` enum** — the 3 new endpoints' audit writes failed validation and were silently swallowed by `recordEvent` (endpoints 200, audit trail broken); added to the enum.
14. **Governance 403 on `POST /reports/scenario-model`** — read-only FINREPORT route mapping blocked the new endpoint (fixed by work item 7).

### Test evidence (all green, run 2026-12-21)

| Harness / suite | Result |
|---|---|
| Day 5 E2E (`test-day5.js`) | **131/131** — A sales duplicate prevention + reference collision **19**; B consolidated reporting **17** (foreign excluded, assets = 1000+2000 not 4000, consolidated TB no duplicate codes, bad-input 400s); C month/quarter/annual close + trial balance **31** (correct period dates, close checklist, as-of TB with draft exclusion, planted unbalanced JE → `isBalanced:false`, Q1 leaves month 4 open, annual cascade Q2–Q4, final snapshot debits = credits); D tenant-scoped signals **10** (severity, recommendation, day-dedup, cross-tenant invisibility); E profitability **28** (customer 1000/2000 split, product cost from posted bill, cancelled/draft excluded, viewer GET, `-PMT-` no collision); F risk indicators **7** (6 codes complete, viewer GET); G scenario **11** (×1.10/×1.05 projection math, delayed fraction, 5-row sensitivity, not-actuals label, viewer POST 403, bad range 400); END restore **8** (CoA, account balances incl. account 5000 = 90000, no D5 invoices / JEs / periods / companies / signals left) |
| Day-4 re-run | **86/86** — no regressions |
| Day-3 re-run | **109/109** — no regressions |
| Day-2 re-runs | **39/39** parties · **53/53** purchases · **57/57** approvals — no regressions |
| Jest (`npm test`) | ✅ **7 suites / 64 tests** unchanged |
| Frontend build | ✅ 2818 modules, no errors |
| Live `artha` before **and** after | ✅ **Unchanged** — ledger 30, journal 11, invoices 4, expenses 3, users 18, CoA 40, provenanceblocks 17, audit 73, customers 0, vendors 0, approvalrequests 0 |

### Defects / debt found during Day 5 (left as-is)

1. **`financialReports.service.generateTrialBalance` midnight-cutoff quirk** — `new Date(asOfDate)` parses `YYYY-MM-DD` as **UTC midnight**, so entries later on the as-of day (IST = UTC+5:30) are excluded; no end-of-day normalization. The closing path tested today uses `caWorkflow.getTrialBalance` instead; this one backs `GET /reports/trial-balance`. *Fix candidate: normalize to end-of-day in the company timezone.*
2. **Cancel-invoice reversal reuses the send reference** — `cancelInvoice` posts its reversal JE with `reference: invoice.invoiceNumber`, the same value the send JE carries (the Day-5 fix covered the **payment** collision with `-PMT-` only); a cancel-after-send therefore yields two JEs sharing one reference. Only draft cancels were exercised (scenario 3 scope). *Fix candidate: `-CANCEL-` suffix, mirroring `-PMT-`.*

---

## Day 4 build report — FP&A core: budgets, cash-flow forecast, project costing (2026-12-16)

All work below ran against `artha_test` on `localhost:5099`. **Nothing was written to the live `artha` database** — verified by before/after counts (§Day 4 evidence). Committed in `0f27b08`.

### Built (3 slices)

| Slice | What | Key files |
|---|---|---|
| **G — Budget management** (mandate §D, build item 7) | `Budget` model (company- or cost-centre-scoped, period, per-account planned lines, draft/active/closed) + CRUD under `/api/v1/budgets` (reads all roles, writes admin/accountant) + `GET /budgets/:id/variance` — **planned is an estimate (stored); actual is computed on read from POSTED `JournalEntry` lines inside the period** (debit−credit for Expense/Asset, credit−debit for Income/Liability/Equity), so the ledger stays the single accounting truth. Foreign budgets 404 on read/update/variance; account references validated (malformed → 400, unknown → 400, other-workspace account → 400); viewer role can read but not write | `models/Budget.js`, `services/budget.service.js`, `controllers/budget.controller.js`, `routes/budget.routes.js` |
| **H — Cash-flow forecast** (build item 8) | `GET /api/v1/reports/cash-flow-forecast?horizonDays&granularity=week\|month&collectionDelayDays` — explicitly `type:'forecast'`, never posted to the ledger. **Opening cash = ACTUAL** (net of posted JEs on cash accounts 1000/1010 through today); inflows = open sales invoices by due date (+ optional collection-delay assumption); outflows = open purchase bills by due date (overdue lands in current bucket); weekly/monthly buckets with running closing balance; full `assumptions[]` + disclaimer. Drafts/cancelled/fully-paid excluded; recurring/discretionary spend explicitly *not* modelled (outflows are a floor). Read-only → fits `ARTHA-FINREPORT-001` (read-only contract) | `services/forecast.service.js`, `controllers/reports.controller.js` (`getCashFlowForecast`), `routes/reports.routes.js` |
| **I — Project costing → cost-to-completion + investment analysis** (build item 9, acceptance scenario 2) | `Project` model (code, status, dates, `approvedBudget`/`etc`/`costModel` **all labelled estimates**) + `projectId` tags on `Invoice`/`Expense` (tag-only — amounts never duplicated) + tag/untag endpoints + `GET /projects/:id/costs` (cost & revenue bucketed **actual** = ledger-linked, **committed** = issued/approved not yet posted, **pending** = draft, **excluded** = cancelled/rejected; `costToComplete` = committed+pending+ETC; `forecastTotalCost`; budget variance) + `GET /projects/:id/investment` (monthly series, NPV at a discount rate, payback months, sunk cost excluded from forward series). Foreign project 404 on read/update/costs/investment; foreign documents cannot be tagged (404) | `models/Project.js`, `models/Invoice.js` + `models/Expense.js` (`projectId` tag), `services/project.service.js`, `controllers/project.controller.js`, `routes/project.routes.js` |

**Authority wiring:** `/api/v1/budgets` and `/api/v1/projects` mapped to `ARTHA-LEDGER-001` in `contracts/capability_contracts/capability_route_map.json` (mutable FP&A records cannot live under the **read-only** `ARTHA-FINREPORT-001` contract); the forecast is a GET under `/api/v1/reports` → `ARTHA-FINREPORT-001`. `server.js` mounts both routers.

### Test evidence (all green, run 2026-12-16)

| Harness / suite | Result |
|---|---|
| Day 4 E2E (`test-day4.js`) | **86/86** (4 fixture checks + Slice G **27** + Slice H **11** + Slice I **44**) — Slice G: auth 401, CRUD, validation (missing name/lines, inverted period, malformed/unknown/foreign account), foreign 404 on GET/PUT/variance, viewer read-only, variance maths (expense actual 400 = 40% util; credit-direction line 400/500 = 80%; totals 1500/800/700; **foreign JE (9999) and out-of-period JE (500) both excluded**; `entriesCounted=1`; basis labelled estimate+ledger). Slice H **11**: 401, `type:'forecast'` + ESTIMATES disclaimer, opening cash labelled ACTUAL, buckets/assumptions/totals, month granularity, **foreign receivable invisible to tenant forecast and visible (inflow 5000) to its owner**. Slice I **44**: auth, CRUD + validation, foreign 404 ×4, tag/untag 200, bad sourceType 400, unknown doc 404, **foreign doc cannot be tagged 404**, cost buckets (actual 1250 = posted bill 1000 + recorded expense 250, committed 300, pending 150, revenue 5000, forecastTotalCost 1900, costToComplete 650, variance 8100, sources 5, basis/no-second-ledger), investment (NPV numeric, payback, sunkCost 1250, series cumulative, assumptions), untag drops pending→0, viewer read-only |
| Day-3 regression (`test-day3.js`) | **109/109** unchanged |
| Day-2 regressions | **39/39** parties · **53/53** purchases · **57/57** approvals — no regressions |
| Jest (`npm test`) | ✅ **7 suites / 64 tests** unchanged |
| Frontend build | ✅ built in 9.0 s (known chunk-size warning only) |
| Live `artha` before **and** after | ✅ **Unchanged** — ledger 30, journal 11, invoices 4, expenses 3, users 18, CoA 40, provenanceblocks 17, audit 73, customers 0, vendors 0, approvalrequests 0 |

### Defects / debt found during Day 4

1. **No product defects found** — every failure during harness development was harness-side: cookie (not Bearer) auth, `insertMany` returning a result object, Invoice's required `subtotal` on re-save, and `journalentries`' unique `id` field on raw fixture inserts. Fixed in the harness.
2. **Data observation (test DB):** the seeded `artha_test` chart has **no Income account** and all 12 accounts belong to one company — the variance test uses a Liability account for the credit-direction line, and a shared (`companyId:null`) fixture account lets the foreign workspace create budgets through the real API. The Day-4 harness purges all its fixtures at start *and* end (a leftover 5000 sales invoice dated "today" otherwise pollutes the Day-2 dashboard "today stats" check).
3. **Still open (carried):** budget supports company + cost-centre scope; **project-scoped budgets** (build item 7 wording) are covered by project costing instead; product/customer profitability and scenario modelling remain Day-5 items; `multiCompany.service` cross-read verification, sales-side duplicate-prevention test, month-end close functional test and finance-alert E2E remain Day-5 test targets.

---

## Day 3 build report — MITRA evidence + tenant isolation (2026-12-15)

All work below ran against `artha_test` on `localhost:5099`. **Nothing was written to the live `artha` database** — verified by before/after counts (§Day 3 evidence). Committed in `0f27b08`.

### Built (2 slices)

| Slice | What | Key files |
|---|---|---|
| **E — MITRA evidence envelope** (mandate §3F) | Every MITRA answer now returns a structured `evidence` block — `{version, kind, capability, handler, role, traceId, generatedAt, sources[], calculation[], period{basis,from,to}, freshness{asOf,dataAsOf}, records[], recordCounts}` — built **locally** from the capability's real query and financial context, *independently of the LLM*. Three builders: capability answers, context/insights (denied capabilities recorded as `permissionDenied`), statement analysis. The same block is injected into the prompt as `[EVIDENCE — cite source, period…]` with a citation instruction, so the model's prose cites the sources the envelope names. Frontend renders a collapsible Evidence panel (sources + record counts, period, dataAsOf, calculation steps, records, permission-denied state) | `services/mitraEvidence.service.js` (new; `HANDLER_REGISTRY` mirrors each handler's actual query — must stay in sync), `services/mitra.service.js` (chat/analyze/insights/analyzeStatement), `controllers/mitra.controller.js` (pass-through), `frontend/src/hooks/useMitra.js`, `frontend/src/components/mitra/MitraMessage.jsx` |
| **F — Tenant isolation hardening** | `companyId` + `companyScope` added to the 8 models flagged in §2G (Dealer, SalesAgent, Visit, LocationPing, Payment, TDSChallan, ComplianceFiling, AuditEvent) → **32 models scoped**. Every authenticated request runs with `workspace = companyId \|\| user._id` (fail-closed, `middleware/auth.js`). Hash-chain *verification* (`verifyChain`, `_doInit`, audit/payment health) runs workspace-less because the chain is platform-global; entity trail/summary/export stay workspace-scoped. Admin audit **export re-scoped** to the workspace (an unscoped export would have leaked cross-tenant — `requireSuperAdmin` only checks raw `role === 'admin'`, which any admin passes) + query-param whitelist (a stray `_cb` cache-buster would silently empty the export). Foreign dealer/agent GET/PUT/DELETE now **404** (were `200 {data:null}` / false-success "deactivated") | 8 × `models/*.js`, `services/audit.service.js` (`runWithScope({workspace:null})`), `services/observability.service.js`, `controllers/{dealer,salesAgent,audit}.controller.js` |

### Bugs found by Day-3 testing (fixed)

1. **Cross-tenant duplicate auto-codes** — `DLR-`/`AGT-` numbers were generated from a *workspace-scoped* `countDocuments()` under a **globally unique** index: the second tenant to create a dealer generated `DLR-00001` → E11000. Fixed: sequence counted workspace-less.
2. **`PAYREF` collision** — `Payment.paymentReference` has a global unique index but its daily counter was per-workspace: two tenants paying the same day both minted `PAYREF-<date>-0001`. Fixed: global daily counter + existence skip-loop (workspace-less check, skips legacy refs).
3. **The audit hash chain could never verify — pre-existing since the first event.** `recordEvent` hashed `tempEvent.createdAt` but never persisted it: mongoose `timestamps` assigned a *different* `createdAt` (~2 ms later) at construction, so `verifyChain` always recomputed a different hash (`isValid:false`, 140/154 mismatches — including position 1 from 2026-12-12, proving it predates this engagement's changes). Fixed: the exact hashed timestamp is now persisted. E2E proof: every event written during the Day-3 run verifies; **all** remaining mismatches predate the run. Re-hashing pre-fix history = **BLOCKED** (owner-approved migration; same class as the legacy `companyId` backfill below).

### Test evidence (all green, run 2026-12-15)

| Harness / suite | Result |
|---|---|
| Day 3 E2E (`test-day3.js`) | **109/109** — Slice E **41**: evidence on chat (revenue → `getRevenue`), analyze (P&L → `getProfitLoss`), insights (context), viewer denial (`statements.upload` → `permissionDenied` + reply still graceful), statement analysis; `traceId` ↔ `trace_id`, freshness, calculation, sources, recordCounts all asserted. Slice F **68**: auto-stamp proof (raw-DB `companyId` === writer workspace), cross-tenant 404 on read/PUT/DELETE **plus no-mutation proof**, list exclusion, foreign challan link refused (`400 Challan not found`, status untouched), Visit/LocationPing/ComplianceFiling isolation (model-level), dashboard contamination test (foreign visit/ping invisible to the owner), audit trail scoped (A ≥ 1 / B = 0), chain global (`chainLength` = all events, linkage intact, mismatches all pre-fix), export scoped per tenant |
| Day-2 re-runs | **39/39** parties · **53/53** purchases · **57/57** approvals — no regressions |
| Jest (`npm test`) | ✅ **7 suites / 64 tests** unchanged |
| Frontend build | ✅ 2818 modules, no errors |
| MITRA LLM reachability | ✅ `https://mitra.blackholeinfiverse.com/health` → 200 `{"status":"ok","version":"3.0.0"}`; live chat round-trip ~3.7 s |
| Live `artha` before **and** after | ✅ **Unchanged** — ledger 30, journal 11, invoices 4, expenses 3, users 18, CoA 40, provenanceblocks 17, audit 73, customers 0, vendors 0, approvalrequests 0 |

### Defects / debt found during Day 3

1. **73 legacy `AuditEvent`s have `companyId: null`** — invisible to scoped trail/summary/export until a backfill runs. **BLOCKED: owner approval required to write to the live DB.** (The other 7 scoped models had zero legacy documents — strict plugin safe.)
2. **`verify-chain` reports `isValid:false` for pre-fix history** until the re-hash migration above runs. Chain *linkage* is intact; only historical hashes mismatch. **BLOCKED: owner approval.**
3. **Latent, not fixed (outside Day-3 scope):** `JournalEntry.entryNumber`, `TDSEntry.entryNumber`, `BankStatement.statementNumber` have **global** unique indexes but **per-workspace** counters → cross-tenant same-day collision risk. (`Invoice`/`Expense` use compound `{companyId, X}` uniques — correct; `Payment` fixed above.)
4. **`Visit`, `LocationPing`, `ComplianceFiling` have no API surface** — isolation proven at model level (scoped queries under `runWithScope`); no routes exist to E2E-test them.

---

## Day 2 build report — Tier 1 (2026-12-15)

All work below ran against `artha_test` on `localhost:5099`. **Nothing was written to the live `artha` database** — verified by before/after counts (§Day 2 evidence).

### Built (4 slices)

| Slice | What | Key files |
|---|---|---|
| **A — Party masters** | `Customer` + `Vendor` models with `companyId` scoping, GSTIN/payment-terms validation, deactivate-**never**-delete (no DELETE route exists), outstanding balances stripped from every API write (read-only to callers) | `models/Customer.js`, `models/Vendor.js`, `services/party.service.js`, `controllers/party.controller.js`, `routes/customer.routes.js`, `routes/vendor.routes.js` |
| **B — Purchase invoices & AP** | `type: sales\|purchase` on the existing `Invoice` (one ledger, no second book); server-side GST on bills — CGST/SGST intrastate vs IGST interstate computed from vendor state vs company state; `BILL-YYYYMMDD-NNNN` numbers; vendor fields (`vendorName`/`vendorId`/`billNumber`); sales-side list/stats/aged-receivables exclude purchases; `send` refused on bills (400 → must use `/post`); **idempotent** ledger posting `Dr 5000 + input GST / Cr 2000`; payables endpoints `/invoices/payables/aging`, `/schedule`, `/reports/aged-payables` (per-vendor aging) | `services/purchaseInvoice.service.js`, `models/Invoice.js`, `services/invoice.service.js`, `controllers/invoice.controller.js`, `routes/invoice.routes.js` |
| **C — Approval workflow** | `ApprovalRequest` with a per-request ordered chain (default `accountant → ceo → co_founder`, overridable from `admin → …`); sequential step acting; rejection terminates the chain; **initiator can never approve/reject their own request** (segregation of duties); **MITRA self-approval guard** — agent-initiated requests (`initiatedBy.viaAgent` + `agentCapability`) block the *initiating host* from approving while other identities proceed; admin may act on any step but the step is flagged `override: true`; approvals **never mutate the subject document** (subject link lives on `ApprovalRequest.subject*`, keeping accounting records immutable); cross-tenant 404; full audit trail (`APPROVAL` / `USER_ACTION` / `REJECTION`) | `models/ApprovalRequest.js`, `services/approval.service.js`, `controllers/approval.controller.js`, `routes/approval.routes.js`, `server.js` (mount), `capability_route_map.json` |
| **D — AP UI** | Aged Payables report page wired to the existing endpoint: route `/reports/aged-payables`, sidebar / nav / command-palette entries | `frontend/src/pages/reports/AgedPayables.jsx`, `App.jsx`, `Sidebar`, `Navbar`, `CommandPalette`, `PageHeader` |

### Test evidence (all green, run 2026-12-15)

| Harness / suite | Result |
|---|---|
| Party masters E2E (`test-parties.js`) | **39/39** — CRUD + validation, forged-balance stripping, deactivate-not-delete, cross-tenant read 404 **plus proof of no cross-tenant mutation**, role permissions |
| Purchase invoices E2E (`test-purchases.js`) | **53/53** — GST (IGST 1800 on 10000, MH vs KA), sales exclusion in list/stats/aged-receivables, send refusal, idempotent re-post returns the same JE, journal integrity (Dr 5000 = 10000, Dr 2303 input IGST = 1800, Cr 2000 AP = 11800, balanced), payables aging, payment settles AP (Dr 2000 / Cr 1010), viewer 403 |
| Approval workflow E2E (`test-approvals.js`) | **57/57** — validation, chain order/role enforcement, admin override flagged, self-approval guard (approve **and** reject), MITRA self-approval guard, rejection terminates, initiator cancel, cross-tenant 404, audit trail |
| Jest (`npm test`) | ✅ **7 suites / 64 tests** unchanged |
| Frontend build | ✅ 2818 modules, no errors |
| Live `artha` before **and** after every run | ✅ **Unchanged** — ledger 30, journal 11, invoices 4, expenses 3, users 18, CoA 40, provenanceblocks 17, audit 73, customers 0, vendors 0, **approvalrequests 0** |

### Live-DB drift finding (important)

The live `artha` database changed **before** any Day 2 work began: vs the Day 1 baseline it shows invoices 3→4 (+`RAJ-20261212-0001`), expenses 2→3 (+`EXP-000001` OCR demo), audit 68→73 (+5), provenanceblocks 15→17 (+2). Forensics attribute **all** of it to an external **browser session on 2026-12-12 06:09–06:27 UTC** (Chrome at `::1`, logins `admin@artha.local` → `raj@gmail.com`) — a human exercising the UI, not any agent harness: no browser-automation code exists in the repo, all agent runs target `artha_test`, and live `approvalrequests` = 0 proves Slice C never touched live. The baseline in `check-live.js` has been corrected to these post-drift values (and to the real collection name `provenanceblocks`), which are verified **unchanged** after every subsequent run.

### Defects / debt found during Day 2

1. **Freshly posted invoices flip to `overdue` immediately** — `Invoice.dueDate` defaults to *now*, and the pre-save hook (`Invoice.js:349`) flips `sent → overdue` the moment the date has passed, so a bill posted seconds after creation displays as overdue. Amounts are unaffected. *Fix candidate: default `dueDate` from `paymentTermsDays`, or compare against end-of-day.*
2. **Party update/deactivate return 400 instead of 404 for a foreign record** — `party.service.js` throws a plain `Error('… not found')` which the controller maps to 400. Isolation itself is proven intact (scoped lookup misses → no write; E2E asserts the target is not mutated), but the status code is inconsistent with reads.
3. **No UI yet for party masters or approvals** — Slices A and C are API-complete and E2E-tested; Customers / Vendors / Approvals pages remain to build (not Tier-1-blocking; the AP page is done).

---

## 0. Data-safety controls established (Day 1, prerequisite)

| Control | Status |
|---|---|
| Live Atlas DB `artha` read-only for this engagement | ✅ Enforced — no seed, reset, migrate or `verify:*` command is run against it |
| `backend/.env` → `MONGODB_TEST_URI` now points at `artha_test` (was the **live** `artha`) | ✅ Applied |
| All `npm test*` scripts set `NODE_ENV=test` → isolated automatically | ✅ Verified |
| Full backend boot + test suite executed; live DB counts compared before/after | ✅ **Unchanged**: ledger 30, journal 11, invoices 3, expenses 2, users 18, CoA 40, provenance 15, audit 68 |
| Day 2 (2026-12-15): live counts re-verified before **and** after all Slice A–D runs | ✅ **Unchanged** at the post-Dec-12-drift baseline — invoices 4, expenses 3, audit 73, provenanceblocks 17, approvalrequests 0 (drift forensics in the Day 2 report above) |
| ⚠️ `npm run seed*`, `npm run verify:*`, `npm run governance:*` do **not** set `NODE_ENV` → still target live `artha` | **DO NOT RUN** without an explicit `MONGODB_URI` override |

---

## 1. Runtime verification (what actually runs)

| Check | Result |
|---|---|
| Backend boot (`node src/server.js`) | ✅ ~10s to full init |
| Capability registry | ✅ 10 contracts, 38 route mappings, registration ID issued |
| Circuit breakers | ✅ 6 registered (mongodb, redis, setu_api, tantra_runtime, ocr_service, evidence_pipeline) |
| Provenance chain / decision ledger | ✅ Initialize and restore from tip |
| `GET /health`, `/ready`, `/live` | ✅ 200 |
| Protected routes without auth | ✅ 401 (correctly enforced) |
| Jest suite (`npm test`) | ✅ **7 suites / 64 tests passed**, 13.2s, on `artha_test` |
| Frontend build/audit | ✅ 40+ routes render; MITRA widget wired |

**Note:** `server.js:566` intentionally skips `app.listen` when `NODE_ENV=test`. Running the server in listen mode requires `NODE_ENV=development` with a `MONGODB_URI` override.

---

## 2. Capability inventory — module by module

Legend: **E** = Existing & working · **P** = Partial · **M** = Missing (must build) · **B** = Blocked (external dependency)

### A. Accounting and bookkeeping

| # | Capability | Status | Evidence / gap |
|---|---|---|---|
| 1 | Journal entries | **E** | `ledger.routes.js` — create/validate/post/void, HMAC hash chain, `JournalEntry.computeHash` |
| 2 | Accounting vouchers | **E** | Tally voucher import/export; credit notes / debit notes / reversals |
| 3 | Sales invoices | **E** | `invoice.routes.js` — full lifecycle, GST breakdown, PDF, payments |
| 3b | Purchase invoices | **E** *(Day 2)* | `type: purchase` on `Invoice` + `purchaseInvoice.service.js` — server-side GST, `BILL-` numbers, idempotent ledger post; **53/53 E2E** |
| 4 | Expense management | **E** | OCR receipts, approve/reject/record, journal posting via `expenseJournal.service` |
| 5 | Accounts payable | **E** *(Day 2)* | Bills + `/invoices/payables/aging`, `/schedule`, `/reports/aged-payables` (per-vendor aging) + **Aged Payables page**; payment settles AP (Dr 2000 / Cr 1010); **53/53 E2E** |
| 6 | Accounts receivable | **E** | Aged receivables + buckets (`current/1-30/31-60/61-90/90+`), invoice payments |
| 7 | Bank reconciliation | **E** | Upload → parse (CSV/Excel/PDF) → `autoReconcile` → `matchTransactions` → create expenses |
| 8 | General ledger | **E** | `getAccountBalances`, `getLedgerSummary`, chain verification |
| 9 | Financial statements | **E** | P&L, balance sheet, cash flow, trial balance, GL + PDF export |
| 10 | Month-end / year-end closing | **E** *(Day 5)* | `caWorkflow.service` monthClose/quarterClose/annual-close, `FinancialPeriod`, `LedgerLock` — **31/31 E2E**: correct period dates (Apr–Sep year fix), close checklist, as-of trial balance with computed `isBalanced`, posted closing/depreciation JEs, re-close refused, Q1 leaves month 4 open (off-by-one fix), annual close cascades Q2–Q4 |

### B. Accounts management

| # | Capability | Status | Evidence / gap |
|---|---|---|---|
| 1 | Customer accounts | **E** *(Day 2)* | `Customer` master + CRUD, `companyId` scoping (cross-tenant 404), GSTIN validation, deactivate-not-delete, balances read-only; **39/39 E2E** |
| 2 | Vendor accounts | **E** *(Day 2)* | `Vendor` master + CRUD, same controls as customers; feeds purchase-bill GST (state → IGST); **39/39 E2E** |
| 3 | Dealer accounts | **E** | `Dealer` model + full CRUD + Tally/SETU sync (0 documents in DB — unused) |
| 4 | Payments and collections | **P** | `Payment` model + `/api/v1/banking/payments` exist; **0 documents**, no collections page |
| 5 | **Settlements** | **E** *(Day 6)* | `Settlement` batch + legs under `/api/v1/banking/settlements` — legs post through `recordPayment` (no second ledger), `SETL-` ids, `SETTLEMENT_RECORDED` audit, cross-tenant scoped; **52/52 E2E** |
| 6 | Outstanding balances | **P** | `AccountBalance`, `TallyOutstanding`, aged reports — no single AP+AR position view |
| 7 | Account histories | **E** *(Day 6)* | `GET /ledger/accounts/:account/statement` — POSTED-line movements + running balance, opening/closing/totals, date range + pagination, credit/debit-nature signed, tenant-scoped; **23/23 E2E** |

### C. Financial control and compliance

| # | Capability | Status | Evidence / gap |
|---|---|---|---|
| 1 | Financial controls | **E** | Ledger/period locks, authority boundary, policy engine, rate limits |
| 2 | Audit records | **E** | `AuditEvent` append-only SHA-256 chain, before/after state; hash-verify defect fixed Day 3 (pre-fix history re-hash blocked on owner) |
| 3 | Exception detection | **E** *(Day 6)* | Signal engine + monitoring alerts **+ 5 finance-specific rules** (`UNBALANCED_POSTED_JE`, `DUPLICATE_JE_REFERENCE`, `STALE_DRAFT_JE`, `OVERDUE_PAYABLE`, `NEGATIVE_CASH`) under `/api/v1/signals/exceptions` — evaluate / day-dedup / auto-resolve on clear / manual resolve, `SIG_FIN_*` registered in SETU; **35/35 E2E** |
| 4 | GST and TDS | **E** | CGST/SGST/IGST engine, GSTR-1/3B packets, section-wise TDS, Form 26Q/24Q |
| 5 | Statutory reporting | **E** | Filing packets, CSV export, challan recording |
| 6 | Approval workflows | **E** *(Day 2)* | Generic `ApprovalRequest` chain — default `accountant(CA) → ceo → co_founder`, configurable per request; self-approval + MITRA self-approval guards, rejection terminates, admin override flagged, audit trail; **57/57 E2E**. *Expense approve/reject still a separate path; `JournalEntry.approvals[]` deliberately not written (approvals never mutate the subject); no UI yet* |
| 7 | Financial evidence & traceability | **E** | Provenance chain, `UnifiedTrace` (15 stages), runtime proofs, decision ledger |

### D. Financial planning and analysis (FP&A)

| # | Capability | Status | Evidence / gap |
|---|---|---|---|
| 1 | **Budget management** | **E** *(Day 4)* | `Budget` model + CRUD `/api/v1/budgets` (company + cost-centre scope) + `GET /budgets/:id/variance` — planned (estimate) vs actual from **posted journal-entry lines**; 27/27 E2E |
| 2 | **Financial forecasting** | **P** *(Day 4)* | Cash-flow forecast built (item 3); P&L / balance-sheet forward projections still missing |
| 3 | **Cash-flow forecasting** | **E** *(Day 4)* | `GET /reports/cash-flow-forecast` — actual opening cash from posted JEs, invoice commitments by due date, weekly/monthly buckets, labelled `forecast` with assumptions; 12/12 E2E incl. tenant isolation |
| 4 | **Project costing** | **E** *(Day 4)* | `Project` model + `projectId` tags on Invoice/Expense + `/projects/:id/costs` (actual/committed/pending buckets from ledger linkage); 44/44 E2E |
| 5 | **Product costing** | **M** | Nothing |
| 6 | **Working-capital analysis** | **M** | Nothing |
| 7 | **Cost-to-completion** | **E** *(Day 4)* | `costs.costToComplete` = committed + pending + ETC; `forecastTotalCost` vs `approvedBudget` variance; ETC explicitly an estimate |
| 8 | **Scenario modelling** | **E** *(Day 5)* | `POST /reports/scenario-model` — base actuals separated from projection, revenue/cost/delay shocks, uniform-collection delay model, 5-row sensitivity (−20%..+20%), `scenarioLabel` states not-actuals; viewer POST 403, bad range 400; **11/11 E2E** |
| 9 | Profitability analysis | **E** *(Day 5)* | `GET /reports/profitability?dimension=customer\|product\|company` — revenue from posted sales JEs, cost from posted purchase bills, margin + assumptions + basis, draft/cancelled excluded; project-level actual/committed/pending buckets from Day 4 `/projects/:id/costs`; **28/28 E2E** |
| 10 | Financial risk indicators | **E** *(Day 5)* | `GET /reports/risk-indicators` — `AR_OVERDUE_RATIO`, `DSO_DAYS`, `CURRENT_RATIO`, `CASH_COVERAGE_MONTHS`, `OPERATING_RESULT_90D`, `GST_OUTPUT_EXPOSURE`, each with label/value/unit/threshold/status/basis + assumptions; **7/7 E2E** |

### E. CFO intelligence

| Capability | Status | Evidence / gap |
|---|---|---|
| Current financial health | **P** | `generateDashboardSummary` / `generateKPIs` exist |
| Revenue and expenses, P&L | **E** | Report + chart endpoints |
| Cash availability | **P** | Cash-flow report; no "available now" figure |
| Upcoming payments | **P** *(Day 2)* | AP payment schedule `/invoices/payables/schedule` + aged payables endpoint now exist; no forward UI view yet |
| Outstanding receivables | **E** | Aged receivables |
| Project investment requirements | **E** *(Day 4)* | `GET /projects/:id/investment` — monthly series, NPV, payback, sunk cost excluded from forward series, assumptions documented |
| Financial risks | **E** *(Day 5)* | `GET /reports/risk-indicators` — CFO roll-up of 6 finance indicators with thresholds/status; generic signals still exist alongside |
| Forecasts / scenarios | **E** *(Day 5)* | Cash-flow forecast (Day 4) + scenario modelling with sensitivity rows and explicit not-actuals labelling (Day 5) |

### F. MITRA AI integration

| Capability | Status | Evidence / gap |
|---|---|---|
| Chat endpoint + role caps | **E** | `/api/v1/mitra/*` (6 routes), `ROLE_CAPABILITIES` viewer/accountant/admin |
| Intent routing | **E** | ~19 regex intents → local DB handlers (`getRevenue`, `getBalanceSheet`, `getGSTStatus`…) |
| Financial context assembly | **E** | `gatherFinancialContext()` pulls JE/Invoice/Expense/Balance/GST/TDS/Statements |
| External LLM | **E** | axios → `MITRA_API_URL` + `X-API-Key`; **reachability verified Day 3** — `/health` 200 `{"status":"ok","version":"3.0.0"}`, live chat round-trip ~3.7 s (endpoint ownership still to confirm — §4) |
| Audit + trace on every call | **E** | `MITRA_CHAT/ANALYZE/…` audit events, `trace_id` |
| **Self-approval guard on approvals** | **E** *(Day 2)* | Agent-initiated approval requests (`initiatedBy.viaAgent` + `agentCapability`) block the initiating host from approving its own request; other identities proceed normally (**57/57 E2E**) |
| **Answer with source, period, freshness, calculation, evidence** | **E** *(Day 3)* | Structured `evidence` block built **locally** (not by the LLM) on all four endpoints — sources + record counts, reporting period, dataAsOf freshness, calculation steps, records; denied capabilities recorded as `permissionDenied`; citation instruction injected into the prompt; frontend Evidence panel; **41/41 E2E** |
| **Agent orchestration / evaluation** | **M** | No agent runtime in this repo; `RLExperience` logging exists but unused |

### G. Multi-company / consolidation

| Capability | Status | Evidence / gap |
|---|---|---|
| Consolidated report + trial balance | **E** | `multiCompany.service.generateConsolidatedReport`, `getConsolidatedTrialBalance` |
| Cost centres | **E** | Model + routes (0 documents) |
| **Tenant isolation** | **E** *(Day 3)* | **32 models** now carry `companyId` + `companyScope` — Day 3 scoped the 8 flagged models (Dealer, SalesAgent, Visit, LocationPing, Payment, TDSChallan, ComplianceFiling, AuditEvent); fail-closed workspace on every authenticated request; **68 isolation checks E2E** (cross-tenant 404 + no-mutation proof, list exclusion, dashboard contamination, audit trail/export scoping). 73 legacy null-`companyId` audit events excluded until owner-approved backfill |

---

## 3. The eight mandatory acceptance scenarios

| # | Scenario | Day 1 status | Blocking gap |
|---|---|---|---|
| 1 | MITRA CFO question with evidence | **E** *(Day 3)* | Evidence envelope on every answer (source / period / freshness / calculation / records) + citation prompt; external LLM reachability verified live; **41/41 E2E** |
| 2 | Project investment analysis / cost-to-completion | **E** *(Day 4)* | Project costing + cost-to-completion + investment analysis built and tested **44/44**: actual/committed/pending buckets from ledger linkage, ETC & budget labelled estimates, NPV/payback, sunk cost excluded |
| 3 | Invoice processed once, posted, linked to ledger | **E** *(purchase side Day 2; sales side Day 5)* | Purchase re-post returns the same JE; Day-5 sales side **19/19**: re-send refused (400), exactly **1 JE** per invoice reference, payment JE `-PMT-` no collision, zero phantom AR for prepaid invoice |
| 4 | Consolidated view without cross-tenant leak | **E** *(Day 3 + Day 5)* | All 8 models scoped + **68 isolation checks pass**; Day 4 added 3 more cross-tenant checks; **Day 5 verified the consolidation path itself — 17/17**: report/TB aggregate exactly the requested companies (foreign excluded, no double-count), consolidated-TB cross-tenant + bad-input checks |
| 5 | Proactive financial alert, traceable and routable | **E** *(Day 5)* | E2E **10/10**: overdue-invoice evaluate → one tenant-scoped signal (`severity LOW`, `PRIORITIZE_COLLECTIONS`, `companyId` stamped), day-dedup on re-run, other tenant's admin cannot see it |
| 6 | Samruddhi market/trading data | **B** | Zero code, zero credentials in repo |
| 7 | VAJRA attestation reconciliation | **B** | Zero code, zero credentials in repo |
| 8 | Approval workflow per GC authority policy | **E** *(Day 2)* | Generic chain built & tested **57/57**: default accountant→CEO→co-founder, configurable, MITRA self-approval blocked, segregation of duties enforced |

---

## 4. BLOCKED — external systems (Rule 9: no invented APIs or credentials)

| System | Status | What exists in repo | Owner | Access needed |
|---|---|---|---|---|
| **BIQOS / CXO Suite** | **BLOCKED** | **Zero matches** in entire repo | *unknown — to confirm* | API contract, credentials, tenant context |
| **VAJRA** | **BLOCKED** | **Zero matches** (only prose "blockchain-style hash chain") | *unknown* | Attestation/proof API + keys |
| **Samruddhi** | **BLOCKED** | One string in `mitra-openapi.json` ("host application DOM map") | *unknown* | Market data API + trading authorization rules |
| **PMC** | **BLOCKED** | Zero matches | *unknown* | Cost estimates feed |
| **Pravah** | **BLOCKED** | `PravahReplayLedger` = a Python list; linked `docs/PRAVAH_DEPLOYMENT.md` does not exist | *unknown* | Real replay/orchestration contract |
| **Cybersecurity** | **BLOCKED** | No module; only backend helmet/CORS/rate-limit/HMAC basics | *unknown* | Security controls API |
| **MITRA (external LLM)** | **P** | Real proxy code; `MITRA_API_URL=https://mitra.blackholeinfiverse.com`, `MITRA_API_KEY=localtest`. **Reachability verified Day 3** (health 200, version 3.0.0, live chat ~3.7 s) | *unknown* | Confirmation that the endpoint is ours / production status |
| **SETU** | **P** | Real dispatch/ingest/HMAC code; external service not live (env points to `localhost:8000`) | *unknown* | Live endpoint |
| **TANTRA / InsightCore** | **B** | Code present; runtimes not live (`INSIGHTCORE_ENABLED=false`) | *unknown* | Runtime endpoint |

---

## 5. Defects and debt found (Day 1)

1. **`MONGODB_TEST_URI` pointed at the live production database** — fixed today.
2. **~35 npm `test:*` / `verify:*` scripts reference files that do not exist** (`tests/ledger-chain.test.js`, `tests/gst-filing.test.js`, `scripts/verify-dashboard-integration.js`, …). `ARTHA_STATUS.md` documents these as passing.
3. **`ARTHA_STATUS.md` "3 missing CI scripts" is a path bug** — the files exist under `backend/`, not repo root.
4. **`docker-compose.yml` `artha-evidence` service writes a pre-fabricated all-PASS manifest without running any test** — must never be used as acceptance evidence.
5. **Actual coverage:** only 7 Jest suites (64 tests) run. `services` coverage **4.48%**, `routes` **0%**, most models 0%.
6. **Cross-tenant gaps:** 8 models lack `companyId`/`companyScope` (§2G).
7. **Duplicate dead code:** `routes/index.js` never imported; `GET /ledger/verify-chain` declared twice (`ledger.routes.js:148` & `:158`).
8. **`POST /api/v1/auth/signup` always returns 403** — signup UI is unreachable.
9. **Committed secrets:** `.env.production.example` contains Atlas + Redis passwords; `render.yaml` commits VAPID keys; `connector/.env` holds live-looking API keys on disk.
10. **`notification/` gateway is complete but never wired** into `backend` or `docker-compose`.
11. **Python overlay is demo scaffolding** (~400 lines): `MitraClient` returns an f-string; "rule engine" is a SHA-256 of a dict; "Pravah" is a list; all 9 Setu-Aman connectors return hardcoded records.
12. **`₹1` typo bug** in `notificationEvent.service.js:237` renders "₹11,500" for ₹1,500 (documented in `ARCHITECTURE.md`, still unfixed).

*Day 2 defects (posted-invoice `overdue` flip, party 400-vs-404, missing party/approval UI) are listed in the Day 2 build report at the top of this document.*

*Day 3 defects (legacy audit invisibility, unverifiable pre-fix chain history, global-unique-vs-per-workspace counters on JournalEntry/TDSEntry/BankStatement, models without API surface) are listed in the Day 3 build report at the top of this document.*

---

## 6. Build list — what Day 2 must add

**Tier 1 (blocks acceptance scenarios):** — ✅ items 1–6 completed and tested (Day 2 + Day 3, 2026-12-15)
1. ✅ Purchase invoices
2. ✅ AP module — vendor master, bills, payment schedule, aged payables UI (wired the existing endpoint)
3. ✅ Customer master (extract from invoice strings)
4. ✅ Generic approval workflow with CA → CEO → co-founder authority policy — **backend complete & tested**; subject linkage lives on `ApprovalRequest.subject*` (approvals never mutate the subject document), so `JournalEntry.approvals[]` is intentionally left unwritten
5. ✅ MITRA evidence envelope: source + reporting period + freshness + calculation + supporting evidence — **completed Day 3, 41/41 E2E** (`test-day3.js` part E)
6. ✅ Tenant isolation hardening on the 8 unscoped models — **completed Day 3, 68/68 E2E** (`test-day3.js` part F); 32 models scoped total

**Tier 2 (FP&A — mandate section D):** — ✅ items 7–11 completed and tested (Day 4, 2026-12-16 + Day 5, 2026-12-21)
7. ✅ Budget management (company + cost-centre scope; project spend tracked via project costing) — **completed Day 4, 27/27 E2E**
8. ✅ Cash-flow forecasting — **completed Day 4, 11/11 E2E** (`test-day4.js` part H)
9. ✅ Project costing → cost-to-completion + investment analysis (acceptance scenario 2) — **completed Day 4, 44/44 E2E** (`test-day4.js` part I)
10. ✅ Profitability by project/product/customer — project buckets Day 4; **customer/product/company dimensions completed Day 5, 28/28 E2E** (`test-day5.js` part E)
11. ✅ Scenario modelling + financial risk indicators — **completed Day 5, 11/11 + 7/7 E2E** (`test-day5.js` parts G + F)

**Tier 3 (polish):**
12. ✅ Settlements, account statements, upcoming-payments view — **completed Day 6, 52 + 23 + 16 E2E** (`test-day6.js` parts A, B, D)
13. ✅ Finance-specific exception rules — **completed Day 6, 35/35 E2E** (`test-day6.js` part C)
14. ⏳ Test coverage for `routes` (0%) and `services` (4.48%) — **partial Day 6**: +4 jest suites / +54 tests (118 total, all DB-free); services **5.16%**, `routes` still **0%**

---

## 7. Deliverables checklist (mandate §8)

- [x] Capability inventory (this document)
- [ ] Architecture and sequence diagrams
- [ ] Team ownership and dependency matrix — **needs owner names for §4 systems**
- [ ] API, event and schema contracts
- [ ] Agent catalogue and permissions
- [ ] Data source freshness and provenance matrix
- [x] Financial calculation and reconciliation test results — **Day 5: 131/131 E2E** (`test-day5.js` — period close, trial balance, consolidation, profitability, risk indicators, scenario modelling; Day 2–4 suites re-run green, jest 64/64)
- [x] Tenant isolation and security test results — **Day 3: 68/68 E2E** (`test-day3.js` part F)
- [x] Approval workflow test results — **Day 2: 57/57 E2E** (`test-approvals.js`)
- [ ] RL feedback and evaluation status
- [ ] VAJRA and Samruddhi integration evidence — **BLOCKED**
- [ ] Deployed build, commit and environment details
- [ ] Monitoring and rollback instructions
- [ ] Integrated demonstration recording
- [ ] Known issues and next three tasks
