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
