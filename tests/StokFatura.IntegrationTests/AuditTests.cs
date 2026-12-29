using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using StokFatura.Api.Common;
using StokFatura.Api.Features.Audit;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

public class AuditTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static async Task<List<AuditEntryDto>> ReadAsync(HttpClient admin, string entityType, int id)
    {
        var page = await admin.GetFromJsonAsync<PagedResult<AuditEntryDto>>(
            $"/api/audit?entityType={entityType}&entityId={id}", ApiFactory.Json);
        return page!.Items.ToList();
    }

    [Fact]
    public async Task Product_update_writes_old_and_new_values()
    {
        var admin = await factory.AdminClientAsync();
        var product = await TestData.CreateProductAsync(admin, price: 100m);

        (await admin.PutAsJsonAsync($"/api/products/{product.Id}", new
        {
            product.Sku,
            product.Name,
            unit = "Piece",
            product.VatRate,
            salesPrice = 150m,
            product.CriticalStockLevel
        })).EnsureSuccessStatusCode();

        var entries = await ReadAsync(admin, "Product", product.Id);
        var update = Assert.Single(entries, e => e.Action == "Updated");
        Assert.Equal(entries.Max(e => e.Id), update.Id);
        Assert.NotNull(update.UserId);
        var price = JsonDocument.Parse(update.Changes).RootElement.GetProperty("SalesPrice");
        Assert.Equal(100m, price.GetProperty("old").GetDecimal());
        Assert.Equal(150m, price.GetProperty("new").GetDecimal());
        Assert.False(JsonDocument.Parse(update.Changes).RootElement.TryGetProperty("Name", out _));
    }

    [Fact]
    public async Task Created_entity_has_real_id()
    {
        var admin = await factory.AdminClientAsync();
        var product = await TestData.CreateProductAsync(admin);

        var created = Assert.Single(await ReadAsync(admin, "Product", product.Id), e => e.Action == "Created");

        Assert.Equal(product.Id.ToString(), created.EntityId);
        Assert.Equal(product.Sku, JsonDocument.Parse(created.Changes).RootElement.GetProperty("Sku").GetProperty("new").GetString());
    }

    [Fact]
    public async Task Created_order_line_names_its_order()
    {
        var admin = await factory.AdminClientAsync();
        var product = await TestData.CreateProductAsync(admin);
        var supplier = await TestData.CreateSupplierAsync(admin);
        var res = await admin.PostAsJsonAsync("/api/purchase-orders",
            new { supplierId = supplier.Id, lines = new[] { new { productId = product.Id, quantity = 1m, unitCost = 10m } } });
        res.EnsureSuccessStatusCode();
        var orderId = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();

        var page = await admin.GetFromJsonAsync<PagedResult<AuditEntryDto>>("/api/audit?entityType=PurchaseOrderLine", ApiFactory.Json);

        var changes = JsonDocument.Parse(page!.Items.First().Changes).RootElement;
        Assert.Equal(orderId, changes.GetProperty("PurchaseOrderId").GetProperty("new").GetInt32());
        Assert.Equal(page.Items.First().EntityId, changes.GetProperty("Id").GetProperty("new").GetInt32().ToString());
    }

    [Fact]
    public async Task Password_hash_is_never_logged()
    {
        var admin = await factory.AdminClientAsync();
        var res = await admin.PostAsJsonAsync("/api/users", new
        {
            email = $"audit-{Guid.NewGuid():N}@example.com",
            fullName = "Denetim Test",
            password = "Audit-Passw0rd!",
            roles = new[] { "Sales" }
        });
        var user = await res.Content.ReadFromJsonAsync<UserDto>(ApiFactory.Json);

        var entries = await ReadAsync(admin, "User", user!.Id);

        Assert.NotEmpty(entries);
        Assert.All(entries, e => Assert.DoesNotContain("PasswordHash", e.Changes));
    }

    [Fact]
    public async Task Invoice_cancellation_is_logged()
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreateCustomerAsync(admin);
        var product = await TestData.CreateProductAsync(admin);
        await TestData.AdjustStockAsync(admin, product.Id, 2m);
        var invoice = await InvoicesTests.IssueAsync(admin, customer.Id, product.Id, 1m);
        (await admin.PostAsync($"/api/invoices/{invoice.Id}/cancel", null)).EnsureSuccessStatusCode();

        var entries = await ReadAsync(admin, "Invoice", invoice.Id);

        Assert.Contains(entries, e => e.Action == "Created");
        Assert.Contains(entries, e => e.Action == "Updated" && e.Changes.Contains("Cancelled"));
    }

    [Fact]
    public async Task Non_admin_cannot_read_audit()
    {
        var sales = await factory.ClientAsAsync(Role.Sales);
        Assert.Equal(HttpStatusCode.Forbidden, (await sales.GetAsync("/api/audit")).StatusCode);
    }

    [Fact]
    public async Task Goods_receipt_line_change_is_logged()
    {
        var admin = await factory.AdminClientAsync();
        var supplier = await TestData.CreateSupplierAsync(admin);
        var product = await TestData.CreateProductAsync(admin);
        var res = await admin.PostAsJsonAsync("/api/purchase-orders",
            new { supplierId = supplier.Id, lines = new[] { new { productId = product.Id, quantity = 10m, unitCost = 1m } } });
        var order = await res.Content.ReadFromJsonAsync<StokFatura.Api.Features.Purchasing.PurchaseOrderDto>(ApiFactory.Json);
        foreach (var action in new[] { "submit", "order" })
        {
            (await admin.PostAsync($"/api/purchase-orders/{order!.Id}/{action}", null)).EnsureSuccessStatusCode();
        }
        for (var i = 0; i < 2; i++)
        {
            (await admin.PostAsJsonAsync($"/api/purchase-orders/{order!.Id}/receipts",
                new { lines = new[] { new { productId = product.Id, quantity = 3m } } })).EnsureSuccessStatusCode();
        }

        var page = await admin.GetFromJsonAsync<PagedResult<AuditEntryDto>>("/api/audit?entityType=PurchaseOrderLine&pageSize=100", ApiFactory.Json);

        Assert.Contains(page!.Items, e => e.Action == "Updated"
            && e.Changes.Contains($"\"PurchaseOrderId\":{order!.Id}")
            && e.Changes.Contains("\"ReceivedQuantity\":{\"old\":3"));
    }
}
