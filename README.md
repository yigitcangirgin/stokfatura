# Restockline

Purchasing, stock and invoicing for small businesses: an ASP.NET Core and SQL Server API with a React
web app. The project started as **StokFatura**, and the repository and the code keep that name.

It is a small ERP core for a wholesale business: purchase requests with an approval step, goods receipt,
stock movements that never go negative, and VAT-calculated sales invoices with UBL-TR style XML and PDF
output.

![Stock screen: products as bars against one red line, their critical level](docs/stock.png)

A product that drops below its red line needs to be reordered. An order above the approval limit waits
for a second person, who sees what it would do to the stock:

![Overview: net sales by week, their split by product, and the products closest to their line](docs/overview.png)

![The same overview in the dark theme](docs/overview-dark.png)

![Approval screen: a pending toner order, with stock today and after delivery](docs/approval.png)

![New invoice screen: lines, VAT by rate and the total](docs/invoice.png)

![Purchase order with the goods receipt form for what is still expected](docs/receipt.png)

## Try it

With Docker running:

```bash
docker compose up --build
```

Open http://localhost:8080 and pick a role under "Ya da demo hesabıyla dene". The first start downloads
SQL Server (about 1.5 GB) and loads demo data, so it takes a few minutes. The web app opens in
Turkish; the EN button switches it to English.
`docker compose down -v` removes everything, including the data.

A short tour:

1. As **Onaylayan** (approver), open the waiting toner order and approve it.
2. As **Satışçı** (sales), issue an invoice and download its PDF.
3. As **Depocu** (warehouse), see the sale in the product's movements.
4. As **Yönetici** (administrator), open your name in the header to add a user or change a role.

The password and signing key in `compose.yaml` are public and the port is only open on your own machine.
Do not deploy that file as it is. SQL Server's image is built for x64; ARM machines have not been tested.

## Features

- **Users and roles.** JWT login with five roles: `Admin`, `Purchasing`, `Approver`, `Warehouse`, `Sales`.
  A token stops working on the next request once its user is deactivated, gets other roles or a new
  password.
- **Master data.** Products (VAT rate 1/10/20 %, critical stock level), suppliers and customers with
  VKN/TCKN check-digit validation. A TCKN is a personal identity number, so only `Admin` and `Sales` can read
  customers, and only `Admin` and `Purchasing` can read suppliers.
- **Purchasing.** Draft → submit → approval → order → goods receipt (partial or full) → close.
  Orders under 50,000 TL (excluding VAT) are approved automatically; larger ones need an approver,
  and nobody can approve their own request. Rejected orders can be reopened, edited and resubmitted.
- **Stock.** Every change is a stock movement (receipt, sale, cancellation, manual adjustment).
  The balance can never go below zero, even when requests arrive at the same time.
- **Invoices.** Per-line discount with a limit for salespeople, VAT calculated on the rounded net amount of each line, gapless
  numbering (`MRP2026000000001`), safe retries with an `Idempotency-Key` header, and whole-invoice
  cancellation that puts the stock back.
- **Documents.** UBL-TR style XML (`/api/invoices/{id}/ubl`) and a PDF (`/api/invoices/{id}/pdf`).
  Both show the customer's tax number, so only `Admin` and `Sales` can download them.
  These are samples: nothing is sent to GİB (the Turkish Revenue Administration).
- **Audit log.** Old and new values for every change to products, parties, purchase orders, invoices
  and users. Password hashes are never written.
- **Web app.** An overview of sales and stock, and screens for the daily work: stock levels, purchase
  requests and orders, approval, goods receipt, and invoices with their cancellation. Orders are found by number or supplier, invoices by number or customer. Each role sees
  only the actions it may take, and the API checks them again. Charts can be grouped, switched to another view or read as a table, and work
  with the keyboard. A light and a dark theme, following the device until one is chosen. Turkish and English, with the
  numbers, dates and decimal mark of each; invoice documents stay Turkish. Administrators manage users, roles
  and passwords, purchasers manage products and suppliers, salespeople manage customers, the warehouse corrects
  balances after a count, and everyone can change their own password. Administrators also read the change log.
- **Reports.** Stock with critical items, sales by VAT rate, day, product and customer
  for a date range, purchases by supplier.

## Design decisions

**Stock that cannot go negative.** A sale runs a single conditional update:
`UPDATE StockBalances SET Quantity = Quantity - @q WHERE ProductId = @id AND Quantity >= @q`.
If no row changes, there was not enough stock and the whole invoice transaction rolls back.
A `CHECK (Quantity >= 0)` constraint is the last line of defence. A test fires 20 parallel requests
at a stock of 5 and expects exactly 5 to succeed.

**No deadlocks between documents.** Invoices, cancellations and receipts that touch several products lock
the stock rows in product order, so two of them never wait for each other.

**Invoices do not change after the fact.** An issued invoice stores the customer's title, tax number and
address, as it does product names and prices. Correcting a customer card later leaves the PDF and XML of
older invoices as they were. The seller's details still come from the configuration.

**Gapless invoice numbers.** The yearly counter lives in an `InvoiceSequences` row that is incremented
inside the invoice transaction. A failed invoice rolls back its number too, so numbers have no gaps;
parallel invoices queue on the row lock. Year and date use Turkish time (UTC+3).

**Idempotency.** `POST /api/invoices` accepts an `Idempotency-Key` header, scoped per user and valid for
24 hours. Repeating the same request returns the original invoice (`200`) instead of creating a second
one; the same key with a different body returns `422`; a repeat while the first request is still
running returns `409`. A failed request frees its key so the client can retry. If the
process dies instead, the key is free again after five minutes; should the first request still be alive
then, its transaction notices that it lost the key and rolls back.

The invoice screen relies on this: if the connection drops while an invoice is being issued, the form
locks and can only repeat the same request with the same key, so a second invoice cannot appear.
That state machine lives in one hook, `web/src/lib/useIssueInvoice.ts`, and not in the screen.

**A discount limit without a way around it.** A salesperson may sell at most 20 % below the list price
(`Invoicing:MaxSalesDiscountPercent`); administrators have no limit. The API compares the final price with the
list price, so a lower unit price does not get past it, and the invoice screen asks the API for the limit.

**One origin.** The API serves the built web app, so there is no CORS setup and one address to open.
The access token lives in `sessionStorage`: it ends with the browser tab, but a script injected into the
page could read it. A `Content-Security-Policy` only allows scripts from the app itself; for a public
deployment an `HttpOnly` cookie would be the safer choice still.

**Error codes.** Clients must not depend on the wording of a message. Conflicts that a client has to tell
apart carry a stable `code` next to the title, for example `insufficient_stock`.

**Sign-in.** An unknown email costs the same work as a wrong password, so timing does not reveal who has
an account, and the app refuses to start with a signing key under 32 bytes. One address gets 20 login attempts per minute, then `429`. The counter is in memory, so
it is per instance; see [Deployment](#deployment) for running behind a reverse proxy.

**One line, one colour.** Orange is reserved for the stock line, what is below it and the count of waiting
work. Motion explains something or is absent: bars rise once, the approval bar grows from today's stock
to the stock after delivery, and nothing moves when the system asks for reduced motion.

**Nobody overwrites what they have not seen.** Products, customers, suppliers and purchase orders carry a
`rowversion`, which the API returns as `version`. A client that sends it back gets `409` with the code
`stale_version` if the record has changed since, instead of undoing someone else's work. The web app sends it when it
saves a card, when an approver decides, so a decision is always about the amounts on the screen, and with a
goods receipt, so a repeated request cannot count the same delivery twice. The field is optional for other clients.
Replacing the lines of a draft always writes the order row too, so an edit cannot slip into an order that
was sent for approval in the meantime, even when the total stays the same.

**There is always an administrator.** Nobody can remove their own rights, but two administrators could
remove each other's at the same moment. Those changes take a lock, and the one that would leave nobody is refused.

**No silent rounding.** Quantities with more than three decimals and amounts with more than two are refused
with 400. Rounded on save, a balance could drift away from the sum of its movements.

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
- React 19, TypeScript, Vite and React Router, with plain CSS; visx for the charts and Motion for animation
- xUnit unit tests and integration tests against a real SQL Server; Vitest and Testing Library for the web app,
  Playwright for the way through all roles
- GitHub Actions CI with a SQL Server service container

## Project layout

```
src/StokFatura.Domain   Framework-free business rules: tax numbers, VAT, purchase order states
src/StokFatura.Api      HTTP API, EF Core, authentication; one folder per feature under Features/
web/                    React web app, served by the API once built
tests/                  Unit tests for the domain, integration tests for the API
```

## Running locally without Docker

Requirements: .NET 10 SDK, SQL Server (Express or LocalDB) and Node.js 22.12 or newer for the web app.

```bash
dotnet run --project src/StokFatura.Api -- seed   # optional: load demo data
dotnet run --project src/StokFatura.Api
```

In a second terminal, start the web app at http://localhost:5173. It forwards `/api` to the API:

```bash
cd web
npm install
npm run dev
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
| `yonetici@ornek-toptan.example` | Admin |

The development settings use LocalDB. Change `ConnectionStrings:Default` to use another server.

## Deployment

`compose.yaml` is a demo. For a real installation:

- **Secrets.** Set your own `ConnectionStrings__Default`, `Jwt__Key` (32 random bytes or more), `Admin__Email`
  and `Admin__Password` as environment variables. Leave out the `seed` step and the `VITE_DEMO` build argument.
- **HTTPS.** Put the app behind a reverse proxy that ends TLS and set `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true`.
  The app then sees the visitor's address, which the login limit counts by, and sends `Strict-Transport-Security`.
  Set it only when the app cannot be reached except through the proxy, because anyone else could fake those headers.
- **Health.** `GET /health` checks the database too; point the monitoring at it.
- **Backups.** Everything is in the database. Schedule a backup, copy it to another machine and try a restore now
  and then. With the containers of this repository:

```bash
docker compose exec db sh -c '/opt/mssql-tools18/bin/sqlcmd -C -b -S localhost -U sa -P "$MSSQL_SA_PASSWORD" \
  -Q "BACKUP DATABASE restockline TO DISK = '"'/var/opt/mssql/data/restockline.bak'"' WITH INIT, CHECKSUM"'
docker compose cp db:/var/opt/mssql/data/restockline.bak .
```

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
cd web && npm test
npm run e2e   # needs the app from `docker compose up` and changes its demo data
```

Integration tests create a throwaway database per test class and drop it afterwards. They use LocalDB
by default; set `STOKFATURA_TEST_SQL` to point them at another SQL Server
(e.g. `Server=localhost,1433;User Id=sa;Password=...;TrustServerCertificate=True`). CI runs the same
suite against SQL Server 2022 in a container.

The end-to-end tests drive the installed Google Chrome through the running app: a purchase that three people
handle, a sale with its discount limit and PDF, and every main screen at 320 px. `E2E_URL` points them at another address.

## Out of scope

Real e-invoice submission to GİB, accounting and payroll, returns to suppliers, partial invoice
cancellation, a mobile app.
