# StokFatura

Purchasing, stock and invoicing API for small businesses, built with ASP.NET Core and SQL Server.

It is a small ERP core for a wholesale business: purchase requests with an approval step, goods receipt,
stock movements that never go negative, and VAT-calculated sales invoices with UBL-TR style XML and PDF
output.

## Features

- **Users and roles.** JWT login with five roles: `Admin`, `Purchasing`, `Approver`, `Warehouse`, `Sales`.
  A deactivated user's token stops working on the next request.
- **Master data.** Products (VAT rate 1/10/20 %, critical stock level), suppliers and customers with
  VKN/TCKN check-digit validation.
- **Purchasing.** Draft → submit → approval → order → goods receipt (partial or full) → close.
  Orders under 50,000 TL (excluding VAT) are approved automatically; larger ones need an approver,
  and nobody can approve their own request. Rejected orders can be reopened, edited and resubmitted.
- **Stock.** Every change is a stock movement (receipt, sale, cancellation, manual adjustment).
  The balance can never go below zero, even when requests arrive at the same time.
- **Invoices.** Per-line discount, VAT calculated on the rounded net amount of each line, gapless
  numbering (`MRP2026000000001`), safe retries with an `Idempotency-Key` header, and whole-invoice
  cancellation that puts the stock back.
- **Documents.** UBL-TR style XML (`/api/invoices/{id}/ubl`) and a PDF (`/api/invoices/{id}/pdf`).
  These are samples: nothing is sent to GİB (the Turkish Revenue Administration).
- **Audit log.** Old and new values for every change to products, parties, purchase orders, invoices
  and users. Password hashes are never written.
- **Reports.** Stock with critical items, sales by VAT rate for a date range, purchases by supplier.

## Design decisions

**Stock that cannot go negative.** A sale runs a single conditional update:
`UPDATE StockBalances SET Quantity = Quantity - @q WHERE ProductId = @id AND Quantity >= @q`.
If no row changes, there was not enough stock and the whole invoice transaction rolls back.
A `CHECK (Quantity >= 0)` constraint is the last line of defence. A test fires 20 parallel requests
at a stock of 5 and expects exactly 5 to succeed.

**Gapless invoice numbers.** The yearly counter lives in an `InvoiceSequences` row that is incremented
inside the invoice transaction. A failed invoice rolls back its number too, so numbers have no gaps;
parallel invoices queue on the row lock. Year and date use Turkish time (UTC+3).

**Idempotency.** `POST /api/invoices` accepts an `Idempotency-Key` header, scoped per user and valid for
24 hours. Repeating the same request returns the original invoice (`200`) instead of creating a second
one; the same key with a different body returns `422`; a repeat while the first request is still
running returns `409`. A failed request frees its key so the client can retry.

**Optimistic concurrency.** Purchase orders carry a `rowversion`; two people changing the same order
at once get `409` instead of silently overwriting each other.

**Audit in one place.** `AppDbContext.SaveChangesAsync` records changes for the audited entities in the
same transaction as the change itself, so an audit row can never exist without its change or the other
way round.

**Real database in tests.** Integration tests run against SQL Server, not the EF in-memory provider,
because transactions, unique indexes, check constraints and row locks are exactly what is being tested.

**Domain rules without the framework.** VAT calculation, tax number validation and the purchase order
state machine live in `StokFatura.Domain`, which has no ASP.NET or EF dependency and is unit tested
on its own.

## Tech

- .NET 10, ASP.NET Core Web API (controllers)
- EF Core 10 with SQL Server, code-first migrations
- JWT bearer authentication with role-based authorization
- RFC 7807 problem details for every error
- QuestPDF (Community licence) for PDF output
- xUnit unit tests and integration tests against a real SQL Server
- GitHub Actions CI with a SQL Server service container

## Project layout

```
src/StokFatura.Domain   Framework-free business rules: tax numbers, VAT, purchase order states
src/StokFatura.Api      HTTP API, EF Core, authentication; one folder per feature under Features/
tests/                  Unit tests for the domain, integration tests for the API
```

## Running locally

Requirements: .NET 10 SDK and SQL Server (Express or LocalDB).

```bash
dotnet run --project src/StokFatura.Api -- seed   # optional: load demo data
dotnet run --project src/StokFatura.Api
```

On startup the API applies migrations and creates the admin user from `Admin:Email` and
`Admin:Password` (see `appsettings.Development.json`). Swagger UI is at http://localhost:5062/swagger.

The `seed` command fills an empty database with an office supplies wholesaler: 15 products, 4 suppliers,
6 customers, 6 purchase orders between September and November 2026 (one waiting for approval, one
partially received) and 25 invoices (two cancelled). It goes through the same services the API uses,
so stock balances and invoice numbers are consistent. If the database already has products, it does
nothing.

Demo users (password `Demo-Passw0rd!`):

| Email | Role |
|---|---|
| `satinalma@ornek-toptan.example` | Purchasing |
| `onay@ornek-toptan.example` | Approver |
| `depo@ornek-toptan.example` | Warehouse |
| `satis@ornek-toptan.example` | Sales |

The development settings use LocalDB. Change `ConnectionStrings:Default` to use another server.

## Demo flow in Swagger

1. `POST /api/auth/login` as `satinalma@…`, click **Authorize** and paste the `accessToken`.
2. `GET /api/purchase-orders?status=PendingApproval` shows the toner order waiting for approval.
3. Log in as `onay@…` and `POST /api/purchase-orders/{id}/approve`.
4. As `satinalma@…`, `POST /api/purchase-orders/{id}/order`.
5. As `depo@…`, `POST /api/purchase-orders/{id}/receipts` and check `GET /api/stock`.
6. As `satis@…`, `POST /api/invoices` with an `Idempotency-Key` header. Send it twice: one invoice.
7. Download `GET /api/invoices/{id}/pdf` and `GET /api/invoices/{id}/ubl`.
8. `GET /api/reports/sales?from=2026-09-01&to=2026-12-31` and `GET /api/reports/stock?criticalOnly=true`.
9. As `admin@example.com`, `GET /api/audit` shows who changed what.

## Tests

```bash
dotnet test
```

Integration tests create a throwaway database per test class and drop it afterwards. They use LocalDB
by default; set `STOKFATURA_TEST_SQL` to point them at another SQL Server
(e.g. `Server=localhost,1433;User Id=sa;Password=...;TrustServerCertificate=True`). CI runs the same
suite against SQL Server 2022 in a container.

## Out of scope

Real e-invoice submission to GİB, accounting and payroll, returns to suppliers, partial invoice
cancellation, a web or mobile front end.
