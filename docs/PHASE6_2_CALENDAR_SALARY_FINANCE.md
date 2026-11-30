# Phase 6.2 — Calendar, Salary, and Personal Finance

## Architecture

Phase 6.2 extends the existing Worker, HttpOnly development identity, career/employment records, Inbox, and TechOS shell. It does not create a second player or employment system.

- Phaser remains responsible for the office world.
- `TechLifeUi` provides the compact calendar control, End Workday modal, Inbox notices, Career summary, and the HTML/CSS TechOS Finance application.
- `FinanceService` owns calendar transitions, workday classification, salary accrual, payroll, expense settlement, and read models.
- `FinanceStore` has D1 and in-memory implementations. The D1 implementation commits each day as one `D1Database.batch()`.
- Account balance is reconstructed from the immutable transaction ledger. The browser never submits salary, activity, balance, payroll, expenses, or a target date.

## Fictional calendar

Configuration is centralized in `worker/src/finance/policy.ts`:

- Seven-day weeks, Monday through Sunday.
- Monday–Friday are workdays; Saturday–Sunday are weekends.
- Four weeks, 28 days, and 20 workdays per game month.
- Twelve months per game year.
- A new or migrated player starts at Year 1, Month 1, Day 1 (Monday).
- The final working day, Day 26 (Friday), is payday.

The persisted non-negative `day_index` is the only gameplay time source. Browser clocks, time zones, elapsed real time, page reloads, and opening TechOS cannot advance it. Real ISO timestamps are audit metadata only.

`POST /api/calendar/advance` accepts only an expected calendar version and request ID. It always attempts one day. It does not accept a target date. A unique request key makes retries idempotent; a unique source day, optimistic version, and D1 validation trigger reject competing transitions.

## Workday progression

The Worker derives one classification from trusted employment, assignment, session, and content state:

| Classification | Salary | XP | Assignment mutation |
|---|---:|---:|---|
| Completed qualifying assignment | Yes | Existing reward ledger only | None |
| Continued assignment | No | No duplicate XP | None |
| No assignment available | Yes | None | None |
| Skipped workday | No | None | None |
| Weekend | No | None | None |
| Unemployed | No | None | None |

`NO_ASSIGNMENT_AVAILABLE_PAID` is an explicit centralized policy. It is currently `true`. This lets IT Support employees and employees who have exhausted the eligible authored scenario pool continue the calendar without fabricated assignments, XP, or performance. Ending a day never abandons, completes, or fails an active scenario.

Completions older than the calendar initialization timestamp are not claimed as new paid work. This prevents Phase 6.2 from inventing historical salary for pre-existing gameplay.

## Salary configuration and compatibility

All money is integer sen (`RM1.00 = 100 sen`). Salaries are trusted vacancy configuration:

| Vacancy | Monthly salary |
|---|---:|
| Nexa Junior .NET Developer | RM3,200.00 |
| Nexa Graduate Software Developer | RM3,000.00 |
| PixelForge Junior Backend Developer | RM3,300.00 |
| Northstar IT Support Technician | RM2,800.00 |
| Northstar Junior IT Support Engineer | RM3,000.00 |
| PixelForge Helpdesk Analyst | RM2,900.00 |

New offers and employment records retain the agreed salary. On the first Phase 6.2 transition for an older employment record, the Worker creates a stable employment salary snapshot from its vacancy. The documented fallback is RM3,200 for `.NET Developer` and RM2,800 for `IT Support` if an old vacancy no longer resolves. No prior offers are rewritten and no earlier payroll is created.

Daily allocation is `floor(monthlySalary / 20)`, with the remainder distributed one sen at a time over the earliest workday ordinals. Therefore 20 eligible workdays always total the exact configured monthly integer amount. Employment that starts or ends mid-month accrues only its own eligible days. Scenario score and performance do not reduce an otherwise eligible day's salary.

## Payday and payroll

On Day 26 the Worker groups current-period accrual by employment and creates at most one payroll row per player, employment, year, and month. A payroll record contains the employment/company context, eligible day count, gross and paid sen, payment game day, linked salary transaction, and salary policy version. Zero-pay periods remain auditable without creating a fictional credit.

The salary ledger transaction and payroll marker are committed in the same atomic batch. Reopening the app, refreshing, retrying a request, double-clicking, or sending concurrent requests cannot create a second payment.

## Expenses and outstanding obligations

The centrally configured monthly obligations are:

- Rent: RM650.00
- Food: RM350.00
- Transportation: RM120.00
- Utilities: RM80.00
- Total: RM1,200.00

Day 28 creates one unique obligation per player, period, and category. Available cash is applied in deterministic category order without permitting a negative balance. Unpaid sen remains on the obligation. A later payday credits salary, pays oldest outstanding obligations first, and then leaves current-period expense creation to Day 28. There are no loans, interest, taxes, investments, or credit scoring.

## Ledger and summaries

`financial_transactions` is append-only through the public application API. Each row contains signed integer sen, game date, category/type, source type and unique source ID, audit timestamp, and its post-transaction balance. Public routes expose no balance-adjustment, salary-payment, expense-creation, or arbitrary-date operation.

Finance totals, available balance, monthly net change, ending balance, outstanding expenses, and transaction history are derived from the ledger and obligations. Accrued/expected payday earnings are shown separately and never included in cash before payroll.

## D1 migration

`0009_calendar_salary_finance.sql` is non-destructive and adds:

- `player_game_calendars`
- `employment_salary_snapshots`
- `daily_work_records`
- `payroll_records`
- `financial_transactions`
- `expense_obligations`
- `calendar_advancements`
- `validate_calendar_advance` trigger

Ownership, period, source, and request uniqueness constraints are the primary concurrency controls. No in-memory lock is required for D1 correctness. Existing tables and `.wrangler/state` are preserved.

## Worker API routes

All routes use the existing HttpOnly `techlife_dev_session` identity and return the existing `{ data }` / `{ error }` envelopes.

- `GET /api/calendar` and `GET /api/calendar/summary`
- `POST /api/calendar/advance`
- `GET /api/finance`
- `GET /api/finance/transactions`
- `GET /api/finance/monthly`
- `GET /api/finance/outstanding-expenses`
- `GET /api/payroll`
- `GET /api/career-profile` now includes a minimal finance summary

## TechOS and Inbox

Finance is an app in the existing TechOS desktop. Its responsive dashboard displays available cash, trusted salary, accrued/expected payday amount, eligible paid days, next payday, recurring/outstanding expenses, ledger-derived monthly summaries, obligations, and filterable transactions. Filters cover income, expenses, and month.

The office HUD has a compact date chip. End Workday shows a confirmation and a trusted result summary with classification, salary earned that day, existing career XP, cash balance, next date, payday, and expense events.

Salary and expense events become stable-ID messages in the existing Inbox. Local Inbox persistence is only presentation state; amounts and event identities originate from the Worker.

## Local development

```powershell
cd D:\Kerja\Games\TechLife
npm run backend:db:migrate
npm run dev:all
```

Do not delete or reset `worker/.wrangler/state`.

## Testing

Run:

```powershell
npm run test:finance
npm test
npm run backend:typecheck
npm run typecheck
npm run build
```

Finance coverage includes date boundaries, reload persistence, retry/concurrency conflicts, integer rounding, full and partial salary, zero payroll, skipped/continued work, IT Support no-content pay, unemployed expenses, outstanding repayment, ledger totals, and cross-player API isolation. The complete suite also preserves scenario, interview, hiring, career reward, and assignment rotation behavior.

## Known limitations

- IT Support scenarios are still unavailable; their paid no-assignment day is an explicit temporary game-balance policy.
- Finance uses the existing local development cookie identity. Production authentication is outside this phase.
- Expenses are fixed game-balance obligations with no shopping, tax, statutory deduction, loan, or interest systems.
- The End Workday action is intentionally rapid and player-controlled; there is no real-time waiting or overtime.
- Existing completed work is not retroactively converted into salary.
