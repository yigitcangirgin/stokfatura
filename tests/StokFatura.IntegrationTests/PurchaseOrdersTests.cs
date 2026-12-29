using System.Net;
using System.Net.Http.Json;
using StokFatura.Api.Common;
using StokFatura.Api.Features.Purchasing;
using StokFatura.Api.Features.Users;
using StokFatura.Domain.Purchasing;

namespace StokFatura.IntegrationTests;

public class PurchaseOrdersTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<(HttpClient Buyer, int SupplierId, int ProductId)> SetupAsync()
    {
        var admin = await factory.AdminClientAsync();
        var supplier = await TestData.CreateSupplierAsync(admin);
        var product = await TestData.CreateProductAsync(admin);
        var buyer = await factory.ClientAsAsync(Role.Purchasing);
        return (buyer, supplier.Id, product.Id);
    }

    private static async Task<PurchaseOrderDto> CreateAsync(HttpClient client, int supplierId, int productId,
        decimal quantity, decimal unitCost)
    {
        var res = await client.PostAsJsonAsync("/api/purchase-orders",
            new { supplierId, lines = new[] { new { productId, quantity, unitCost } } });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<PurchaseOrderDto>(ApiFactory.Json))!;
    }

    private static async Task<PurchaseOrderDto> ActAsync(HttpClient client, int id, string action, object? body = null)
    {
        var res = body is null
            ? await client.PostAsync($"/api/purchase-orders/{id}/{action}", null)
            : await client.PostAsJsonAsync($"/api/purchase-orders/{id}/{action}", body);
        Assert.True(res.IsSuccessStatusCode, $"{action}: {(int)res.StatusCode} {await res.Content.ReadAsStringAsync()}");
        return (await res.Content.ReadFromJsonAsync<PurchaseOrderDto>(ApiFactory.Json))!;
    }

    [Fact]
    public async Task Small_order_is_auto_approved_on_submit()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var order = await CreateAsync(buyer, supplierId, productId, 1m, 49_999.99m);
        Assert.Equal(PurchaseStatus.Draft, order.Status);
        Assert.Equal(49_999.99m, order.Total);

        var submitted = await ActAsync(buyer, order.Id, "submit");

        Assert.Equal(PurchaseStatus.Approved, submitted.Status);
        Assert.Null(submitted.ApprovedByUserId);
    }

    [Fact]
    public async Task Large_order_needs_approval()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var order = await CreateAsync(buyer, supplierId, productId, 2m, 25_000m);

        var submitted = await ActAsync(buyer, order.Id, "submit");

        Assert.Equal(PurchaseStatus.PendingApproval, submitted.Status);
    }

    [Fact]
    public async Task Orders_carry_display_names()
    {
        var admin = await factory.AdminClientAsync();
        var supplier = await TestData.CreateSupplierAsync(admin, "Marmara Toner Ltd. Şti.");
        var product = await TestData.CreateProductAsync(admin);
        var buyer = await factory.ClientAsAsync(Role.Purchasing);
        var approver = await factory.ClientAsAsync(Role.Approver);
        var order = await CreateAsync(buyer, supplier.Id, product.Id, 150m, 460m);
        await ActAsync(buyer, order.Id, "submit");

        var page = await approver.GetFromJsonAsync<PagedResult<PurchaseOrderDto>>(
            "/api/purchase-orders?status=PendingApproval&pageSize=100", ApiFactory.Json);
        var listed = page!.Items.Single(o => o.Id == order.Id);
        Assert.Equal("Marmara Toner Ltd. Şti.", listed.SupplierTitle);
        Assert.Equal("Test User", listed.CreatedByName);
        Assert.Null(listed.ApprovedByName);
        var line = Assert.Single(listed.Lines);
        Assert.Equal((product.Sku, product.Name, product.Unit), (line.Sku, line.Name, line.Unit));

        var approved = await ActAsync(approver, order.Id, "approve");
        Assert.Equal("Marmara Toner Ltd. Şti.", approved.SupplierTitle);
        Assert.Equal("Test User", approved.ApprovedByName);
    }

    [Fact]
    public async Task Creator_cannot_approve_own_request()
    {
        var (_, supplierId, productId) = await SetupAsync();
        var both = await factory.ClientAsAsync(Role.Purchasing, Role.Approver);
        var order = await CreateAsync(both, supplierId, productId, 10m, 10_000m);
        await ActAsync(both, order.Id, "submit");

        var res = await both.PostAsync($"/api/purchase-orders/{order.Id}/approve", null);

        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Approver_approves_then_order_and_receive_full()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var approver = await factory.ClientAsAsync(Role.Approver);
        var warehouse = await factory.ClientAsAsync(Role.Warehouse);
        var order = await CreateAsync(buyer, supplierId, productId, 100m, 600m);
        await ActAsync(buyer, order.Id, "submit");

        var approved = await ActAsync(approver, order.Id, "approve");
        Assert.Equal(PurchaseStatus.Approved, approved.Status);
        Assert.NotNull(approved.ApprovedByUserId);
        await ActAsync(buyer, order.Id, "order");
        var received = await ActAsync(warehouse, order.Id, "receipts", new { lines = new[] { new { productId, quantity = 100m } } });

        Assert.Equal(PurchaseStatus.Received, received.Status);
        Assert.Equal(100m, received.Lines.Single().ReceivedQuantity);
        Assert.Equal(100m, await TestData.BalanceAsync(warehouse, productId));
    }

    [Fact]
    public async Task Partial_receipt_then_close()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var warehouse = await factory.ClientAsAsync(Role.Warehouse);
        var order = await CreateAsync(buyer, supplierId, productId, 10m, 5m);
        await ActAsync(buyer, order.Id, "submit");
        await ActAsync(buyer, order.Id, "order");

        var partial = await ActAsync(warehouse, order.Id, "receipts", new { lines = new[] { new { productId, quantity = 4m } } });
        Assert.Equal(PurchaseStatus.PartiallyReceived, partial.Status);
        var closed = await ActAsync(buyer, order.Id, "close");

        Assert.Equal(PurchaseStatus.Closed, closed.Status);
        Assert.Equal(4m, await TestData.BalanceAsync(buyer, productId));
    }

    [Fact]
    public async Task Cannot_cancel_after_partial_receipt()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var warehouse = await factory.ClientAsAsync(Role.Warehouse);
        var order = await CreateAsync(buyer, supplierId, productId, 10m, 5m);
        await ActAsync(buyer, order.Id, "submit");
        await ActAsync(buyer, order.Id, "order");
        await ActAsync(warehouse, order.Id, "receipts", new { lines = new[] { new { productId, quantity = 1m } } });

        var res = await buyer.PostAsync($"/api/purchase-orders/{order.Id}/cancel", null);

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Over_receipt_returns_409()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var warehouse = await factory.ClientAsAsync(Role.Warehouse);
        var order = await CreateAsync(buyer, supplierId, productId, 10m, 5m);
        await ActAsync(buyer, order.Id, "submit");
        await ActAsync(buyer, order.Id, "order");
        await ActAsync(warehouse, order.Id, "receipts", new { lines = new[] { new { productId, quantity = 8m } } });

        var res = await warehouse.PostAsJsonAsync($"/api/purchase-orders/{order.Id}/receipts",
            new { lines = new[] { new { productId, quantity = 3m } } });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Contains("only 2 is outstanding", await res.Content.ReadAsStringAsync());
        Assert.Equal(8m, await TestData.BalanceAsync(warehouse, productId));
    }

    [Fact]
    public async Task Receipt_before_order_returns_409()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var warehouse = await factory.ClientAsAsync(Role.Warehouse);
        var order = await CreateAsync(buyer, supplierId, productId, 10m, 5m);
        await ActAsync(buyer, order.Id, "submit");

        var res = await warehouse.PostAsJsonAsync($"/api/purchase-orders/{order.Id}/receipts",
            new { lines = new[] { new { productId, quantity = 1m } } });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Rejected_can_be_reopened_edited_and_resubmitted()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var approver = await factory.ClientAsAsync(Role.Approver);
        var order = await CreateAsync(buyer, supplierId, productId, 10m, 10_000m);
        await ActAsync(buyer, order.Id, "submit");
        Assert.Equal(PurchaseStatus.Rejected, (await ActAsync(approver, order.Id, "reject")).Status);

        Assert.Equal(PurchaseStatus.Draft, (await ActAsync(buyer, order.Id, "reopen")).Status);
        var put = await buyer.PutAsJsonAsync($"/api/purchase-orders/{order.Id}",
            new { supplierId, lines = new[] { new { productId, quantity = 1m, unitCost = 100m } } });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);

        Assert.Equal(PurchaseStatus.Approved, (await ActAsync(buyer, order.Id, "submit")).Status);
    }

    [Fact]
    public async Task Only_creator_can_edit_draft()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var otherBuyer = await factory.ClientAsAsync(Role.Purchasing);
        var order = await CreateAsync(buyer, supplierId, productId, 1m, 1m);

        var res = await otherBuyer.PutAsJsonAsync($"/api/purchase-orders/{order.Id}",
            new { supplierId, lines = new[] { new { productId, quantity = 2m, unitCost = 1m } } });

        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Inactive_supplier_returns_409()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var admin = await factory.AdminClientAsync();
        (await admin.PostAsync($"/api/suppliers/{supplierId}/deactivate", null)).EnsureSuccessStatusCode();

        var res = await buyer.PostAsJsonAsync("/api/purchase-orders",
            new { supplierId, lines = new[] { new { productId, quantity = 1m, unitCost = 1m } } });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Duplicate_product_lines_return_400()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var res = await buyer.PostAsJsonAsync("/api/purchase-orders", new
        {
            supplierId,
            lines = new[] { new { productId, quantity = 1m, unitCost = 1m }, new { productId, quantity = 2m, unitCost = 1m } }
        });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Empty_lines_return_400()
    {
        var (buyer, supplierId, _) = await SetupAsync();
        var res = await buyer.PostAsJsonAsync("/api/purchase-orders", new { supplierId, lines = Array.Empty<object>() });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Warehouse_cannot_create_order()
    {
        var (_, supplierId, productId) = await SetupAsync();
        var warehouse = await factory.ClientAsAsync(Role.Warehouse);
        var res = await warehouse.PostAsJsonAsync("/api/purchase-orders",
            new { supplierId, lines = new[] { new { productId, quantity = 1m, unitCost = 1m } } });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task List_filters_by_status()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var order = await CreateAsync(buyer, supplierId, productId, 1m, 1m);
        await ActAsync(buyer, order.Id, "cancel");

        var page = await buyer.GetFromJsonAsync<StokFatura.Api.Common.PagedResult<PurchaseOrderDto>>(
            "/api/purchase-orders?status=Cancelled", ApiFactory.Json);

        Assert.Contains(page!.Items, o => o.Id == order.Id);
        Assert.All(page.Items, o => Assert.Equal(PurchaseStatus.Cancelled, o.Status));
    }

    [Fact]
    public async Task List_filters_by_several_statuses()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var draft = await CreateAsync(buyer, supplierId, productId, 1m, 1m);
        var cancelled = await CreateAsync(buyer, supplierId, productId, 1m, 1m);
        await ActAsync(buyer, cancelled.Id, "cancel");
        var ordered = await CreateAsync(buyer, supplierId, productId, 1m, 1m);
        await ActAsync(buyer, ordered.Id, "submit");
        await ActAsync(buyer, ordered.Id, "order");

        var page = await buyer.GetFromJsonAsync<PagedResult<PurchaseOrderDto>>(
            "/api/purchase-orders?status=Draft&status=Ordered&pageSize=100", ApiFactory.Json);

        var ids = page!.Items.Select(o => o.Id).ToList();
        Assert.Contains(draft.Id, ids);
        Assert.Contains(ordered.Id, ids);
        Assert.DoesNotContain(cancelled.Id, ids);
    }

    [Fact]
    public async Task Parallel_receipts_never_exceed_ordered_quantity()
    {
        var (buyer, supplierId, productId) = await SetupAsync();
        var warehouse = await factory.ClientAsAsync(Role.Warehouse);
        var order = await CreateAsync(buyer, supplierId, productId, 10m, 5m);
        await ActAsync(buyer, order.Id, "submit");
        await ActAsync(buyer, order.Id, "order");
        await ActAsync(warehouse, order.Id, "receipts", new { lines = new[] { new { productId, quantity = 2m } } });

        var results = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ =>
            warehouse.PostAsJsonAsync($"/api/purchase-orders/{order.Id}/receipts",
                new { lines = new[] { new { productId, quantity = 7m } } })));

        Assert.Single(results, r => r.StatusCode == HttpStatusCode.OK);
        Assert.All(results, r => Assert.Contains(r.StatusCode, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }));
        Assert.Equal(9m, await TestData.BalanceAsync(warehouse, productId));
        var current = await warehouse.GetFromJsonAsync<PurchaseOrderDto>($"/api/purchase-orders/{order.Id}", ApiFactory.Json);
        Assert.Equal(9m, current!.Lines.Single().ReceivedQuantity);
    }
}
