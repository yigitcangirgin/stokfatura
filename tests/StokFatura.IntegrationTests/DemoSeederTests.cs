using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StokFatura.Api.Data;
using StokFatura.Api.Data.Seed;
using StokFatura.Api.Features.Invoicing;
using StokFatura.Domain;
using StokFatura.Domain.Purchasing;

namespace StokFatura.IntegrationTests;

public class DemoSeederTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Seeder_runs_once_and_produces_consistent_stock()
    {
        await using var seeding = factory.WithWebHostBuilder(b => b.ConfigureTestServices(DemoSeeder.UseSettableClock));
        using var scope = seeding.Services.CreateScope();
        var seeder = scope.ServiceProvider.GetRequiredService<DemoSeeder>();

        Assert.True(await seeder.SeedAsync());
        Assert.False(await seeder.SeedAsync());

        using var readScope = seeding.Services.CreateScope();
        var db = readScope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.Equal(15, await db.Products.CountAsync());
        Assert.Equal(4, await db.Suppliers.CountAsync());
        Assert.Equal(6, await db.Customers.CountAsync());
        Assert.All(await db.Customers.Select(c => c.TaxNumber).ToListAsync(), n => Assert.True(TaxNumbers.IsValid(n), n));
        Assert.All(await db.Suppliers.Select(c => c.TaxNumber).ToListAsync(), n => Assert.True(TaxNumbers.IsValid(n), n));
        Assert.Equal(3, await db.Products.Select(p => p.VatRate).Distinct().CountAsync());

        var orders = await db.PurchaseOrders.ToListAsync();
        Assert.Equal(6, orders.Count);
        Assert.Contains(orders, o => o.Status == PurchaseStatus.PendingApproval);
        Assert.Contains(orders, o => o.Status == PurchaseStatus.PartiallyReceived);

        var invoices = await db.Invoices.OrderBy(i => i.Number).ToListAsync();
        Assert.Equal(25, invoices.Count);
        Assert.Equal(2, invoices.Count(i => i.Status == InvoiceStatus.Cancelled));
        Assert.All(invoices, i => Assert.InRange(i.IssuedAt.Month, 9, 11));
        Assert.Equal(Enumerable.Range(1, 25).Select(n => $"MRP2026{n:D9}"), invoices.Select(i => i.Number));

        var balances = await db.StockBalances.ToDictionaryAsync(b => b.ProductId, b => b.Quantity);
        var movements = await db.StockMovements.GroupBy(m => m.ProductId)
            .Select(g => new { g.Key, Sum = g.Sum(m => m.Quantity) }).ToDictionaryAsync(x => x.Key, x => x.Sum);
        Assert.All(balances, b => Assert.Equal(movements.GetValueOrDefault(b.Key), b.Value));
        Assert.Contains(balances, b => b.Value > 0);
        Assert.True(await db.StockBalances.AnyAsync(b => b.Quantity < b.Product.CriticalStockLevel), "demo data should show a critical stock item");
    }
}
