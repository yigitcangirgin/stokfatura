using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Invoicing;
using StokFatura.Api.Features.Stock;
using StokFatura.Domain.Invoicing;
using StokFatura.Domain.Purchasing;

namespace StokFatura.Api.Features.Reports;

[ApiController]
[Route("api/reports")]
[Authorize]
public class ReportsController(AppDbContext db) : ControllerBase
{
    private static readonly PurchaseStatus[] PlacedStatuses =
        [PurchaseStatus.Ordered, PurchaseStatus.PartiallyReceived, PurchaseStatus.Received, PurchaseStatus.Closed];

    [HttpGet("stock")]
    public Task<List<StockRowDto>> Stock(bool criticalOnly = false) => StockController.QueryAsync(db, criticalOnly);

    [HttpGet("sales")]
    public async Task<ActionResult<SalesReport>> Sales([BindRequired] DateOnly from, [BindRequired] DateOnly to)
    {
        if (!TryGetRange(from, to, out var start, out var end))
        {
            return ValidationProblem(ModelState);
        }
        var invoices = db.Invoices.AsNoTracking()
            .Where(i => i.Status == InvoiceStatus.Issued && i.IssuedAt >= start && i.IssuedAt < end);
        var byRate = await invoices
            .SelectMany(i => i.Lines)
            .GroupBy(l => l.VatRate)
            .OrderBy(g => g.Key)
            .Select(g => new VatBreakdown(g.Key, g.Sum(l => l.NetAmount), g.Sum(l => l.VatAmount)))
            .ToListAsync();
        var count = await invoices.CountAsync();
        var net = byRate.Sum(r => r.Base);
        var vat = byRate.Sum(r => r.Vat);
        return new SalesReport(count, net, vat, net + vat, byRate);
    }

    /// <summary>Net sales without cancelled invoices: days in order, products and customers by amount.</summary>
    [HttpGet("sales-by")]
    public async Task<ActionResult<List<SalesGroupRow>>> SalesBy(
        [BindRequired] SalesGroup group, [BindRequired] DateOnly from, [BindRequired] DateOnly to)
    {
        if (!TryGetRange(from, to, out var start, out var end))
        {
            return ValidationProblem(ModelState);
        }
        var invoices = db.Invoices.AsNoTracking()
            .Where(i => i.Status == InvoiceStatus.Issued && i.IssuedAt >= start && i.IssuedAt < end);
        switch (group)
        {
            case SalesGroup.Day:
                // IssuedAt is stored with the Turkish offset, so its date is the date on the invoice.
                var days = await invoices.GroupBy(i => i.IssuedAt.Date)
                    .Select(g => new { Day = g.Key, Count = g.Count(), Net = g.Sum(i => i.NetTotal) })
                    .OrderBy(d => d.Day).ToListAsync();
                return days.Select(d => (Date: d.Day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), d.Count, d.Net))
                    .Select(d => new SalesGroupRow(d.Date, d.Date, d.Count, d.Net)).ToList();
            case SalesGroup.Customer:
                var customers = await invoices.GroupBy(i => i.CustomerId)
                    .Select(g => new { Id = g.Key, Count = g.Count(), Net = g.Sum(i => i.NetTotal) })
                    .Join(db.Customers, s => s.Id, c => c.Id, (s, c) => new { s.Id, Name = c.Title, s.Count, s.Net })
                    .OrderByDescending(r => r.Net).ToListAsync();
                return customers.Select(r => new SalesGroupRow($"{r.Id}", r.Name, r.Count, r.Net)).ToList();
            default:
                var products = await invoices.SelectMany(i => i.Lines).GroupBy(l => l.ProductId)
                    .Select(g => new { Id = g.Key, Count = g.Select(l => l.InvoiceId).Distinct().Count(), Net = g.Sum(l => l.NetAmount) })
                    .Join(db.Products, s => s.Id, p => p.Id, (s, p) => new { s.Id, p.Name, s.Count, s.Net })
                    .OrderByDescending(r => r.Net).ToListAsync();
                return products.Select(r => new SalesGroupRow($"{r.Id}", r.Name, r.Count, r.Net)).ToList();
        }
    }

    [HttpGet("purchases-by-supplier")]
    public async Task<ActionResult<List<SupplierPurchaseRow>>> PurchasesBySupplier(
        [BindRequired] DateOnly from, [BindRequired] DateOnly to)
    {
        if (!TryGetRange(from, to, out var start, out var end))
        {
            return ValidationProblem(ModelState);
        }
        var totals = await db.PurchaseOrders.AsNoTracking()
            .Where(o => PlacedStatuses.Contains(o.Status) && o.CreatedAt >= start && o.CreatedAt < end)
            .GroupBy(o => o.SupplierId)
            .Select(g => new { SupplierId = g.Key, Count = g.Count(), Total = g.Sum(o => o.Total) })
            .ToListAsync();
        var ids = totals.Select(t => t.SupplierId).ToList();
        var titles = await db.Suppliers.AsNoTracking().Where(s => ids.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.Title);
        return totals
            .Select(t => new SupplierPurchaseRow(t.SupplierId, titles[t.SupplierId], t.Count, t.Total))
            .OrderByDescending(r => r.Total)
            .ToList();
    }

    private bool TryGetRange(DateOnly from, DateOnly to, out DateTimeOffset start, out DateTimeOffset end)
    {
        // The first and last day of the calendar have no neighbour to shift the time zone into.
        start = from == DateOnly.MinValue ? DateTimeOffset.MinValue : StartOf(from);
        end = to == DateOnly.MaxValue ? DateTimeOffset.MaxValue : StartOf(to.AddDays(1));
        if (to < from)
        {
            ModelState.AddModelError(nameof(to), "'to' must be on or after 'from'.");
            return false;
        }
        return true;
    }

    private static DateTimeOffset StartOf(DateOnly day) => new(day.ToDateTime(TimeOnly.MinValue), InvoiceService.TurkeyOffset);
}
