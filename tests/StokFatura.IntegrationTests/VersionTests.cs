using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using StokFatura.Api.Common;
using StokFatura.Api.Features.Parties;
using StokFatura.Api.Features.Products;
using StokFatura.Api.Features.Purchasing;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

/// <summary>Nobody decides on, or writes over, something that has changed since they saw it.</summary>
public class VersionTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static async Task AssertStaleAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("stale_version", problem.GetProperty("code").GetString());
    }

    private static async Task<PurchaseOrderDto> SendAsync(HttpClient client, string path, object? body = null)
    {
        var res = await client.PostAsJsonAsync($"/api/purchase-orders{path}", body);
        Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
        return (await res.Content.ReadFromJsonAsync<PurchaseOrderDto>(ApiFactory.Json))!;
    }

    private async Task<(HttpClient Buyer, PurchaseOrderDto Order, object Body)> DraftAsync(decimal cost)
    {
        var admin = await factory.AdminClientAsync();
        var supplier = await TestData.CreateSupplierAsync(admin);
        var product = await TestData.CreateProductAsync(admin);
        var buyer = await factory.ClientAsAsync(Role.Purchasing);
        var body = new { supplierId = supplier.Id, lines = new[] { new { productId = product.Id, quantity = 10m, unitCost = cost } } };
        return (buyer, await SendAsync(buyer, "", body), body);
    }

    [Theory]
    [InlineData("approve")]
    [InlineData("reject")]
    public async Task An_approver_cannot_decide_on_an_order_that_changed_since_they_saw_it(string decision)
    {
        var (buyer, order, _) = await DraftAsync(6_000m);
        var approver = await factory.ClientAsAsync(Role.Approver);
        var seen = await SendAsync(buyer, $"/{order.Id}/submit");

        await SendAsync(await factory.ClientAsAsync(Role.Approver), $"/{order.Id}/reject");
        await SendAsync(buyer, $"/{order.Id}/reopen");
        var dearer = new { supplierId = order.SupplierId, lines = new[] { new { productId = order.Lines[0].ProductId, quantity = 10m, unitCost = 60_000m } } };
        (await buyer.PutAsJsonAsync($"/api/purchase-orders/{order.Id}", dearer)).EnsureSuccessStatusCode();
        var current = await SendAsync(buyer, $"/{order.Id}/submit");

        await AssertStaleAsync(await approver.PostAsync(
            $"/api/purchase-orders/{order.Id}/{decision}?version={Uri.EscapeDataString(Convert.ToBase64String(seen.Version))}", null));
        await SendAsync(approver, $"/{order.Id}/{decision}?version={Uri.EscapeDataString(Convert.ToBase64String(current.Version))}");
    }

    [Fact]
    public async Task A_repeated_receipt_does_not_count_the_goods_twice()
    {
        var (buyer, order, _) = await DraftAsync(10m);
        await SendAsync(buyer, $"/{order.Id}/submit");
        var placed = await SendAsync(buyer, $"/{order.Id}/order");
        var warehouse = await factory.ClientAsAsync(Role.Warehouse);
        var productId = order.Lines[0].ProductId;
        var receipt = new { lines = new[] { new { productId, quantity = 4m } }, version = placed.Version };

        var received = await SendAsync(warehouse, $"/{order.Id}/receipts", receipt);
        await AssertStaleAsync(await warehouse.PostAsJsonAsync($"/api/purchase-orders/{order.Id}/receipts", receipt));
        Assert.Equal(4m, await TestData.BalanceAsync(warehouse, productId));

        await SendAsync(warehouse, $"/{order.Id}/receipts", new { receipt.lines, version = received.Version });
        Assert.Equal(8m, await TestData.BalanceAsync(warehouse, productId));
    }

    [Fact]
    public async Task Two_people_editing_a_product_do_not_undo_each_other()
    {
        var admin = await factory.AdminClientAsync();
        var seen = await TestData.CreateProductAsync(admin, price: 100m);
        object Edit(string name, decimal salesPrice, byte[]? version) =>
            new { seen.Sku, name, unit = "Piece", seen.VatRate, salesPrice, seen.CriticalStockLevel, version };

        var first = await admin.PutAsJsonAsync($"/api/products/{seen.Id}", Edit(seen.Name, 150m, seen.Version));
        first.EnsureSuccessStatusCode();
        await AssertStaleAsync(await admin.PutAsJsonAsync($"/api/products/{seen.Id}", Edit("Yeni ad", 100m, seen.Version)));

        var current = (await first.Content.ReadFromJsonAsync<ProductDto>(ApiFactory.Json))!;
        Assert.Equal(150m, current.SalesPrice);
        (await admin.PutAsJsonAsync($"/api/products/{seen.Id}", Edit("Yeni ad", 150m, current.Version))).EnsureSuccessStatusCode();
        // Clients that do not send a version keep working.
        (await admin.PutAsJsonAsync($"/api/products/{seen.Id}", Edit("Son ad", 150m, null))).EnsureSuccessStatusCode();
    }

    [Theory]
    [InlineData("customers")]
    [InlineData("suppliers")]
    public async Task Two_people_editing_a_party_do_not_undo_each_other(string path)
    {
        var admin = await factory.AdminClientAsync();
        var seen = await TestData.CreatePartyAsync(admin, $"/api/{path}", TestData.NewVkn(), "Eski Unvan");
        object Edit(string title, string address) => new { title, seen.TaxNumber, address, version = seen.Version };

        (await admin.PutAsJsonAsync($"/api/{path}/{seen.Id}", Edit(seen.Title, "Yeni adres"))).EnsureSuccessStatusCode();
        await AssertStaleAsync(await admin.PutAsJsonAsync($"/api/{path}/{seen.Id}", Edit("Yeni Unvan", seen.Address)));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_draft_cannot_be_sent_once_its_supplier_or_product_is_inactive(bool supplier)
    {
        var (buyer, order, _) = await DraftAsync(10m);
        var path = supplier ? $"/api/suppliers/{order.SupplierId}" : $"/api/products/{order.Lines[0].ProductId}";
        (await buyer.PostAsync($"{path}/deactivate", null)).EnsureSuccessStatusCode();

        var res = await buyer.PostAsync($"/api/purchase-orders/{order.Id}/submit", null);

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal("inactive", (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
    }

    [Fact]
    public async Task Orders_are_found_by_number_and_supplier()
    {
        var (buyer, order, _) = await DraftAsync(10m);
        var admin = await factory.AdminClientAsync();
        var title = $"Aranan {Guid.NewGuid():N}";
        var supplier = await admin.GetFromJsonAsync<PartyDto>($"/api/suppliers/{order.SupplierId}", ApiFactory.Json);
        (await admin.PutAsJsonAsync($"/api/suppliers/{order.SupplierId}", new { title, supplier!.TaxNumber, supplier.Address })).EnsureSuccessStatusCode();

        foreach (var search in new[] { title[..20], $"%23{order.Id}", $"{order.Id}" })
        {
            var found = await buyer.GetFromJsonAsync<PagedResult<PurchaseOrderDto>>($"/api/purchase-orders?search={search}", ApiFactory.Json);
            Assert.Contains(found!.Items, o => o.Id == order.Id);
        }
        var none = await buyer.GetFromJsonAsync<PagedResult<PurchaseOrderDto>>("/api/purchase-orders?search=böyle-biri-yok", ApiFactory.Json);
        Assert.Empty(none!.Items);
    }
}
