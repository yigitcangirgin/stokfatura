using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StokFatura.Api.Common;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Parties;
using StokFatura.Api.Features.Purchasing;
using StokFatura.Api.Features.Users;
using StokFatura.Domain.Purchasing;

namespace StokFatura.IntegrationTests;

/// <summary>Records stay right when two people work at the same time or a client sends unusual values.</summary>
public class ConsistencyTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task A_draft_that_was_sent_meanwhile_keeps_its_lines_even_if_the_total_is_the_same()
    {
        var admin = await factory.AdminClientAsync();
        var supplier = await TestData.CreateSupplierAsync(admin);
        var first = await TestData.CreateProductAsync(admin);
        var second = await TestData.CreateProductAsync(admin);
        var res = await admin.PostAsJsonAsync("/api/purchase-orders",
            new { supplierId = supplier.Id, lines = new[] { new { productId = first.Id, quantity = 10m, unitCost = 6000m } } });
        var order = (await res.Content.ReadFromJsonAsync<PurchaseOrderDto>(ApiFactory.Json))!;

        using var scope = factory.Services.CreateScope();
        // The edit has read the draft, and then the order is sent for approval.
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().PurchaseOrders.Include(o => o.Lines).SingleAsync(o => o.Id == order.Id);
        (await admin.PostAsync($"/api/purchase-orders/{order.Id}/submit", null)).EnsureSuccessStatusCode();
        var edit = scope.ServiceProvider.GetRequiredService<PurchaseService>().UpdateAsync(
            order.Id, new SavePurchaseOrderRequest(supplier.Id, [new PurchaseLineRequest(second.Id, 10m, 6000m)]), order.CreatedByUserId);

        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => edit);
        var now = await admin.GetFromJsonAsync<PurchaseOrderDto>($"/api/purchase-orders/{order.Id}", ApiFactory.Json);
        Assert.Equal(PurchaseStatus.PendingApproval, now!.Status);
        Assert.Equal(first.Id, Assert.Single(now.Lines).ProductId);
    }

    [Fact]
    public async Task Opening_a_closed_account_does_not_bring_its_old_sessions_back()
    {
        var (admin, user, session) = await UserAsync();

        (await admin.PostAsync($"/api/users/{user.Id}/deactivate", null)).EnsureSuccessStatusCode();
        (await admin.PostAsync($"/api/users/{user.Id}/activate", null)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Unauthorized, (await session.GetAsync("/api/products")).StatusCode);
    }

    [Fact]
    public async Task Two_changes_that_end_sessions_cannot_hide_each_other()
    {
        var (admin, user, _) = await UserAsync();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var stale = await db.Users.SingleAsync(u => u.Id == user.Id);
        (await admin.PutAsJsonAsync($"/api/users/{user.Id}", new { user.FullName, roles = new[] { Role.Sales } })).EnsureSuccessStatusCode();

        db.SetPassword(stale, "another hash");

        // Both would write the same version, and a token of one would survive the other.
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => db.SaveChangesAsync());
    }

    [Fact]
    public async Task Pages_of_customers_with_the_same_title_leave_nobody_out()
    {
        var admin = await factory.AdminClientAsync();
        for (var i = 0; i < 40; i++)
        {
            await TestData.CreateCustomerAsync(admin, "Aynı Ünvan Ltd. Şti.");
        }

        var ids = new List<int>();
        for (var page = 1; page <= 14; page++)
        {
            var result = await admin.GetFromJsonAsync<PagedResult<PartyDto>>($"/api/customers?search=Aynı&page={page}&pageSize=3", ApiFactory.Json);
            ids.AddRange(result!.Items.Select(c => c.Id));
        }

        Assert.Equal(40, ids.Distinct().Count());
        Assert.Equal(ids.Order(), ids);
    }

    [Theory]
    [InlineData("/api/purchase-orders", """{"supplierId":1,"lines":[null]}""")]
    [InlineData("/api/purchase-orders/1/receipts", """{"lines":[null]}""")]
    [InlineData("/api/invoices", """{"customerId":1,"lines":[null]}""")]
    [InlineData("/api/stock/adjustments", """{"productId":1,"quantity":1.0005,"reason":"Sayım"}""")]
    [InlineData("/api/purchase-orders", """{"supplierId":1,"lines":[{"productId":1,"quantity":1,"unitCost":0.005}]}""")]
    [InlineData("/api/purchase-orders/1/receipts", """{"lines":[{"productId":1,"quantity":0.0015}]}""")]
    [InlineData("/api/invoices", """{"customerId":1,"lines":[{"productId":1,"quantity":0.0015}]}""")]
    [InlineData("/api/invoices", """{"customerId":1,"lines":[{"productId":1,"quantity":1,"unitPrice":0.005}]}""")]
    [InlineData("/api/invoices", """{"customerId":1,"lines":[{"productId":1,"quantity":1,"discountPercent":0.005}]}""")]
    public async Task Missing_lines_and_decimals_that_cannot_be_stored_return_400(string path, string body)
    {
        var admin = await factory.AdminClientAsync();
        var res = await admin.PostAsync(path, new StringContent(body, System.Text.Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Trailing_zeros_are_not_extra_decimals()
    {
        var admin = await factory.AdminClientAsync();
        var product = await TestData.CreateProductAsync(admin);

        await TestData.AdjustStockAsync(admin, product.Id, 1.50000m);

        Assert.Equal(1.5m, await TestData.BalanceAsync(admin, product.Id));
    }

    private async Task<(HttpClient Admin, UserDto User, HttpClient Session)> UserAsync()
    {
        var admin = await factory.AdminClientAsync();
        var email = $"user-{Guid.NewGuid():N}@example.com";
        var res = await admin.PostAsJsonAsync("/api/users",
            new { email, fullName = "Test User", password = "Passw0rd!", roles = new[] { Role.Purchasing } });
        res.EnsureSuccessStatusCode();
        var user = (await res.Content.ReadFromJsonAsync<UserDto>(ApiFactory.Json))!;
        return (admin, user, await factory.LoginAsync(email, "Passw0rd!"));
    }
}
