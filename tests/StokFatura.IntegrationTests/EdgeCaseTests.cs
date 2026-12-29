using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Invoicing;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

/// <summary>Inputs and moments that nobody plans for, but that happen.</summary>
public class EdgeCaseTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Theory]
    [InlineData("/api/invoices?page=2147483647&pageSize=100", HttpStatusCode.OK)]
    [InlineData("/api/reports/sales?from=0001-01-01&to=2026-12-31", HttpStatusCode.OK)]
    [InlineData("/api/reports/sales?from=2026-01-01&to=9999-12-31", HttpStatusCode.OK)]
    [InlineData("/api/reports/purchases-by-supplier?from=0001-01-01&to=9999-12-31", HttpStatusCode.OK)]
    public async Task Extreme_query_values_are_not_server_errors(string url, HttpStatusCode expected)
    {
        var admin = await factory.AdminClientAsync();

        Assert.Equal(expected, (await admin.GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task An_amount_too_large_to_store_is_refused()
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreateCustomerAsync(admin);
        var product = await TestData.CreateProductAsync(admin);

        var res = await admin.PostAsJsonAsync("/api/invoices", new
        {
            customerId = customer.Id,
            lines = new[] { new { productId = product.Id, quantity = 999999999m, unitPrice = 999999999m } }
        });

        Assert.True((int)res.StatusCode is >= 400 and < 500, $"Got {(int)res.StatusCode}");
    }

    [Fact]
    public async Task Cancelling_invoices_with_the_same_products_in_a_different_order_does_not_deadlock()
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreateCustomerAsync(admin);
        var ids = new List<int>();
        for (var i = 0; i < 6; i++)
        {
            var product = await TestData.CreateProductAsync(admin);
            await TestData.AdjustStockAsync(admin, product.Id, 100m);
            ids.Add(product.Id);
        }
        var invoices = new List<int>();
        for (var i = 0; i < 16; i++)
        {
            var order = i % 2 == 0 ? ids : Enumerable.Reverse(ids);
            var res = await admin.PostAsJsonAsync("/api/invoices",
                new { customerId = customer.Id, lines = order.Select(productId => new { productId, quantity = 1m }) });
            res.EnsureSuccessStatusCode();
            invoices.Add((await res.Content.ReadFromJsonAsync<InvoiceDto>(ApiFactory.Json))!.Id);
        }

        var results = await Task.WhenAll(invoices.Select(id => admin.PostAsync($"/api/invoices/{id}/cancel", null)));

        Assert.All(results, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        Assert.Equal(100m, await TestData.BalanceAsync(admin, ids[0]));
    }

    [Fact]
    public async Task A_key_left_behind_by_a_crash_can_be_used_again_after_a_few_minutes()
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreateCustomerAsync(admin);
        var product = await TestData.CreateProductAsync(admin);
        await TestData.AdjustStockAsync(admin, product.Id, 10m);
        var body = new { customerId = customer.Id, lines = new[] { new { productId = product.Id, quantity = 1m } } };
        (await PostAsync(admin, "crashed", body)).EnsureSuccessStatusCode();
        using (var scope = factory.Services.CreateScope())
        {
            // What a process that died before its transaction finished leaves in the table.
            var old = DateTimeOffset.UtcNow.AddMinutes(-10);
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().IdempotencyKeys
                .Where(k => k.Key == "crashed")
                .ExecuteUpdateAsync(s => s.SetProperty(k => k.InvoiceId, (int?)null).SetProperty(k => k.CreatedAt, old));
        }

        Assert.Equal(HttpStatusCode.Created, (await PostAsync(admin, "crashed", body)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PostAsync(admin, "crashed", body)).StatusCode);
    }

    [Fact]
    public async Task A_discontinued_product_does_not_ask_to_be_reordered()
    {
        var admin = await factory.AdminClientAsync();
        var product = await TestData.CreateProductAsync(admin);
        (await admin.PostAsync($"/api/products/{product.Id}/deactivate", null)).EnsureSuccessStatusCode();

        var critical = await admin.GetFromJsonAsync<List<TestData.StockRow>>("/api/stock?criticalOnly=true", ApiFactory.Json);
        var all = await admin.GetFromJsonAsync<List<TestData.StockRow>>("/api/stock", ApiFactory.Json);

        Assert.DoesNotContain(critical!, r => r.ProductId == product.Id);
        Assert.False(all!.Single(r => r.ProductId == product.Id).IsCritical);
    }

    [Fact]
    public async Task An_unknown_email_takes_the_same_work_as_a_wrong_password()
    {
        var hasher = new CountingHasher();
        await using var app = factory.WithWebHostBuilder(b => b.ConfigureTestServices(
            s => s.AddSingleton<IPasswordHasher<User>>(hasher)));

        var res = await app.CreateClient().PostAsJsonAsync("/api/auth/login",
            new { email = "nobody@example.com", password = "wrong-password" });

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        Assert.Equal(1, hasher.Checks);
    }

    [Theory]
    [InlineData("")]
    [InlineData("too-short")]
    public async Task The_app_does_not_start_without_a_strong_signing_key(string key)
    {
        await using var app = factory.WithWebHostBuilder(b => b.UseSetting("Jwt:Key", key));

        Assert.ThrowsAny<Exception>(() => app.CreateClient());
    }

    private static Task<HttpResponseMessage> PostAsync(HttpClient client, string key, object body)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/invoices") { Content = JsonContent.Create(body) };
        request.Headers.Add("Idempotency-Key", key);
        return client.SendAsync(request);
    }

    private class CountingHasher : PasswordHasher<User>
    {
        public int Checks { get; private set; }

        public override PasswordVerificationResult VerifyHashedPassword(User user, string hashedPassword, string providedPassword)
        {
            Checks++;
            return base.VerifyHashedPassword(user, hashedPassword, providedPassword);
        }
    }
}
