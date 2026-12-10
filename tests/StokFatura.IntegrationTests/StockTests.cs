using System.Net;
using System.Net.Http.Json;
using StokFatura.Api.Common;
using StokFatura.Api.Features.Stock;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

public class StockTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Adjustment_changes_balance_and_records_movement()
    {
        var admin = await factory.AdminClientAsync();
        var product = await TestData.CreateProductAsync(admin);
        Assert.Equal(0m, await TestData.BalanceAsync(admin, product.Id));

        var res = await admin.PostAsJsonAsync("/api/stock/adjustments",
            new { productId = product.Id, quantity = 12.5m, reason = "Sayım farkı" });

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        Assert.Equal(12.5m, await TestData.BalanceAsync(admin, product.Id));
        var movements = await admin.GetFromJsonAsync<PagedResult<StockMovementDto>>(
            $"/api/stock/{product.Id}/movements", ApiFactory.Json);
        var movement = Assert.Single(movements!.Items);
        Assert.Equal(MovementType.Adjustment, movement.Type);
        Assert.Equal(12.5m, movement.Quantity);
        Assert.Equal("Sayım farkı", movement.Reason);
    }

    [Fact]
    public async Task Adjustment_without_reason_returns_400()
    {
        var admin = await factory.AdminClientAsync();
        var product = await TestData.CreateProductAsync(admin);
        var res = await admin.PostAsJsonAsync("/api/stock/adjustments", new { productId = product.Id, quantity = 1m, reason = "" });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Zero_adjustment_returns_400()
    {
        var admin = await factory.AdminClientAsync();
        var product = await TestData.CreateProductAsync(admin);
        var res = await admin.PostAsJsonAsync("/api/stock/adjustments", new { productId = product.Id, quantity = 0m, reason = "x" });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Negative_adjustment_below_zero_returns_409()
    {
        var admin = await factory.AdminClientAsync();
        var product = await TestData.CreateProductAsync(admin);
        await TestData.AdjustStockAsync(admin, product.Id, 3m);

        var res = await admin.PostAsJsonAsync("/api/stock/adjustments", new { productId = product.Id, quantity = -4m, reason = "Fire" });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(3m, await TestData.BalanceAsync(admin, product.Id));
    }

    [Fact]
    public async Task Purchasing_cannot_adjust()
    {
        var admin = await factory.AdminClientAsync();
        var product = await TestData.CreateProductAsync(admin);
        var purchasing = await factory.ClientAsAsync(Role.Purchasing);
        var res = await purchasing.PostAsJsonAsync("/api/stock/adjustments", new { productId = product.Id, quantity = 1m, reason = "x" });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Parallel_removals_never_go_negative()
    {
        var admin = await factory.AdminClientAsync();
        var product = await TestData.CreateProductAsync(admin);
        await TestData.AdjustStockAsync(admin, product.Id, 5m);

        var results = await Task.WhenAll(Enumerable.Range(0, 20).Select(_ =>
            admin.PostAsJsonAsync("/api/stock/adjustments", new { productId = product.Id, quantity = -1m, reason = "Paralel çıkış" })));

        Assert.Equal(5, results.Count(r => r.StatusCode == HttpStatusCode.Created));
        Assert.Equal(15, results.Count(r => r.StatusCode == HttpStatusCode.Conflict));
        Assert.Equal(0m, await TestData.BalanceAsync(admin, product.Id));
        var movements = await admin.GetFromJsonAsync<PagedResult<StockMovementDto>>(
            $"/api/stock/{product.Id}/movements?pageSize=100", ApiFactory.Json);
        Assert.Equal(0m, movements!.Items.Sum(m => m.Quantity));
    }

    [Fact]
    public async Task Critical_only_filter()
    {
        var admin = await factory.AdminClientAsync();
        var low = await TestData.CreateProductAsync(admin, critical: 10m);
        var ok = await TestData.CreateProductAsync(admin, critical: 1m);
        await TestData.AdjustStockAsync(admin, ok.Id, 5m);

        var rows = await admin.GetFromJsonAsync<List<TestData.StockRow>>("/api/stock?criticalOnly=true", ApiFactory.Json);

        Assert.Contains(rows!, r => r.ProductId == low.Id && r.IsCritical);
        Assert.DoesNotContain(rows!, r => r.ProductId == ok.Id);
    }
}
