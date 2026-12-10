# StokFatura

Purchasing, stock and invoicing API for small businesses, built with ASP.NET Core and SQL Server.

The goal is a small ERP core for a wholesale business: purchase requests with approval, goods receipt,
stock movements that never go negative, and VAT-calculated sales invoices with UBL-style XML and PDF output.

## Status

| Area | State |
|---|---|
| Users, roles, JWT login | Done |
| Products, suppliers, customers (VKN/TCKN validation) | Done |
| Purchasing and approval flow, goods receipt, stock | Planned |
| Sales invoices, VAT, numbering, idempotency, UBL XML, PDF | Planned |
| Audit log and reports | Planned |

## Tech

- .NET 10, ASP.NET Core Web API (controllers)
- EF Core 10 with SQL Server, code-first migrations
- JWT bearer authentication with role-based authorization
- RFC 7807 problem details for every error
- xUnit unit tests and integration tests against a real SQL Server (no in-memory provider)
- GitHub Actions CI with a SQL Server service container

## Project layout

```
src/StokFatura.Domain   Framework-free business rules (tax number validation, later VAT and state machines)
src/StokFatura.Api      HTTP API, EF Core, authentication; one folder per feature under Features/
tests/                  Unit tests for the domain, integration tests for the API
```

## Running locally

Requirements: .NET 10 SDK and SQL Server (Express or LocalDB).

```bash
dotnet run --project src/StokFatura.Api
```

On startup the API applies migrations and creates the first admin user from `Admin:Email` and
`Admin:Password` (see `appsettings.Development.json`). Swagger UI is at
http://localhost:5062/swagger.

1. `POST /api/auth/login` with the admin credentials.
2. Click **Authorize** and paste the `accessToken`.
3. Create users with roles (`Admin`, `Purchasing`, `Warehouse`, `Sales`, `Approver`) via `POST /api/users`.

The development settings use LocalDB. Change `ConnectionStrings:Default` to use another server.

## Tests

```bash
dotnet test
```

Integration tests create a throwaway database per test class and drop it afterwards. They use LocalDB
by default; set `STOKFATURA_TEST_SQL` to point them at another SQL Server
(e.g. `Server=localhost,1433;User Id=sa;Password=...;TrustServerCertificate=True`).
