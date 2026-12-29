using System.Net;
using System.Net.Http.Json;
using StokFatura.Api.Features.Reports;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

public class ReportsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static string Today => DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(3)).ToString("yyyy-MM-dd");

    [Fact]
    public async Task Sales_report_excludes_cancelled()
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreateCustomerAsync(admin);
        var product = await TestData.CreateProductAsync(admin, price: 100m, vatRate: 10);
        await TestData.AdjustStockAsync(admin, product.Id, 10m);
        var url = $"/api/reports/sales?from={Today}&to={Today}";
        var before = await admin.GetFromJsonAsync<SalesReport>(url, ApiFactory.Json);

        await InvoicesTests.IssueAsync(admin, customer.Id, product.Id, 2m);
        var cancelled = await InvoicesTests.IssueAsync(admin, customer.Id, product.Id, 5m);
        (await admin.PostAsync($"/api/invoices/{cancelled.Id}/cancel", null)).EnsureSuccessStatusCode();

        var sales = await factory.ClientAsAsync(Role.Sales);
        var after = await sales.GetFromJsonAsync<SalesReport>(url, ApiFactory.Json);
        Assert.Equal(before!.InvoiceCount + 1, after!.InvoiceCount);
        Assert.Equal(before.Net + 200m, after.Net);
        Assert.Equal(before.Vat + 20m, after.Vat);
        Assert.Equal(before.Grand + 220m, after.Grand);
        Assert.Contains(after.ByRate, r => r.Rate == 10 && r.Base >= 200m);
    }

    [Fact]
    public async Task Stock_report_flags_critical()
    {
        var admin = await factory.AdminClientAsync();
        var low = await TestData.CreateProductAsync(admin, critical: 5m);
        var ok = await TestData.CreateProductAsync(admin, critical: 5m);
        await TestData.AdjustStockAsync(admin, low.Id, 4m);
        await TestData.AdjustStockAsync(admin, ok.Id, 5m);
        var warehouse = await factory.ClientAsAsync(Role.Warehouse);

        var rows = await warehouse.GetFromJsonAsync<List<StokFatura.Api.Features.Stock.StockRowDto>>("/api/reports/stock?criticalOnly=true", ApiFactory.Json);

        Assert.Contains(rows!, r => r.ProductId == low.Id && r.IsCritical && r.Quantity == 4m);
        Assert.DoesNotContain(rows!, r => r.ProductId == ok.Id);
    }

    [Fact]
    public async Task Purchases_by_supplier_sums_orders()
    {
        var admin = await factory.AdminClientAsync();
        var supplier = await TestData.CreateSupplierAsync(admin, "Rapor Tedarik A.Ş.");
        var product = await TestData.CreateProductAsync(admin);
        async Task<int> OrderAsync(decimal cost, bool place)
        {
            var res = await admin.PostAsJsonAsync("/api/purchase-orders",
                new { supplierId = supplier.Id, lines = new[] { new { productId = product.Id, quantity = 1m, unitCost = cost } } });
            var id = (await res.Content.ReadFromJsonAsync<StokFatura.Api.Features.Purchasing.PurchaseOrderDto>(ApiFactory.Json))!.Id;
            (await admin.PostAsync($"/api/purchase-orders/{id}/submit", null)).EnsureSuccessStatusCode();
            if (place)
            {
                (await admin.PostAsync($"/api/purchase-orders/{id}/order", null)).EnsureSuccessStatusCode();
            }
            return id;
        }
        await OrderAsync(1_000m, true);
        await OrderAsync(250.50m, true);
        await OrderAsync(999m, false);

        var rows = await admin.GetFromJsonAsync<List<SupplierPurchaseRow>>(
            $"/api/reports/purchases-by-supplier?from={Today}&to={Today}", ApiFactory.Json);

        var row = Assert.Single(rows!, r => r.SupplierId == supplier.Id);
        Assert.Equal("Rapor Tedarik A.Ş.", row.Title);
        Assert.Equal(2, row.OrderCount);
        Assert.Equal(1_250.50m, row.Total);
    }

    [Theory]
    [InlineData("Day")]
    [InlineData("Product")]
    [InlineData("Customer")]
    public async Task Sales_groups_add_up_to_the_sales_report(string group)
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreateCustomerAsync(admin, "Grup Müşterisi");
        var product = await TestData.CreateProductAsync(admin, price: 50m);
        await TestData.AdjustStockAsync(admin, product.Id, 20m);
        await InvoicesTests.IssueAsync(admin, customer.Id, product.Id, 3m);
        await InvoicesTests.IssueAsync(admin, customer.Id, product.Id, 1m);
        var cancelled = await InvoicesTests.IssueAsync(admin, customer.Id, product.Id, 9m);
        (await admin.PostAsync($"/api/invoices/{cancelled.Id}/cancel", null)).EnsureSuccessStatusCode();
        var range = $"from={Today}&to={Today}";

        var total = await admin.GetFromJsonAsync<SalesReport>($"/api/reports/sales?{range}", ApiFactory.Json);
        var rows = await admin.GetFromJsonAsync<List<SalesGroupRow>>($"/api/reports/sales-by?group={group}&{range}", ApiFactory.Json);

        Assert.Equal(total!.Net, rows!.Sum(r => r.Net));
        var key = group switch { "Day" => Today, "Product" => $"{product.Id}", _ => $"{customer.Id}" };
        var row = Assert.Single(rows!, r => r.Key == key);
        if (group != "Day")
        {
            Assert.Equal((2, 200m), (row.InvoiceCount, row.Net));
        }
    }

    [Theory]
    [InlineData("/api/reports/sales-by?group=Day&from=2026-12-10&to=2026-12-01")]
    [InlineData("/api/reports/sales-by?group=Nothing&from=2026-12-01&to=2026-12-10")]
    [InlineData("/api/reports/sales?from=2026-12-10&to=2026-12-01")]
    [InlineData("/api/reports/purchases-by-supplier?from=2026-12-10&to=2026-12-01")]
    public async Task Invalid_range_returns_400(string url)
    {
        var admin = await factory.AdminClientAsync();
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.GetAsync(url)).StatusCode);
    }
}
