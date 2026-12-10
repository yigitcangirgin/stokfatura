using System.Net;
using System.Net.Http.Json;
using StokFatura.Api.Features.Invoicing;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

public class InvoiceIdempotencyTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<(HttpClient Sales, int CustomerId, int ProductId)> SetupAsync(decimal stock = 50m)
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreateCustomerAsync(admin);
        var product = await TestData.CreateProductAsync(admin);
        if (stock > 0)
        {
            await TestData.AdjustStockAsync(admin, product.Id, stock);
        }
        return (await factory.ClientAsAsync(Role.Sales), customer.Id, product.Id);
    }

    private static Task<HttpResponseMessage> PostAsync(HttpClient client, string key, object body)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/invoices") { Content = JsonContent.Create(body) };
        request.Headers.Add("Idempotency-Key", key);
        return client.SendAsync(request);
    }

    [Fact]
    public async Task Same_key_same_body_returns_same_invoice()
    {
        var (sales, customerId, productId) = await SetupAsync();
        var body = new { customerId, lines = new[] { new { productId, quantity = 2m } } };

        var first = await PostAsync(sales, "order-123", body);
        var second = await PostAsync(sales, "order-123", body);

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        var a = await first.Content.ReadFromJsonAsync<InvoiceDto>(ApiFactory.Json);
        var b = await second.Content.ReadFromJsonAsync<InvoiceDto>(ApiFactory.Json);
        Assert.Equal(a!.Id, b!.Id);
        Assert.Equal(48m, await TestData.BalanceAsync(sales, productId));
    }

    [Fact]
    public async Task Same_key_different_body_returns_422()
    {
        var (sales, customerId, productId) = await SetupAsync();
        await PostAsync(sales, "order-456", new { customerId, lines = new[] { new { productId, quantity = 1m } } });

        var res = await PostAsync(sales, "order-456", new { customerId, lines = new[] { new { productId, quantity = 9m } } });

        Assert.Equal(HttpStatusCode.UnprocessableEntity, res.StatusCode);
    }

    [Fact]
    public async Task Keys_are_per_user()
    {
        var (sales, customerId, productId) = await SetupAsync();
        var otherSales = await factory.ClientAsAsync(Role.Sales);
        var body = new { customerId, lines = new[] { new { productId, quantity = 1m } } };

        var a = await PostAsync(sales, "shared-key", body);
        var b = await PostAsync(otherSales, "shared-key", body);

        Assert.Equal(HttpStatusCode.Created, a.StatusCode);
        Assert.Equal(HttpStatusCode.Created, b.StatusCode);
    }

    [Fact]
    public async Task Failed_invoice_releases_key()
    {
        var (sales, customerId, productId) = await SetupAsync(stock: 0m);
        var body = new { customerId, lines = new[] { new { productId, quantity = 3m } } };
        Assert.Equal(HttpStatusCode.Conflict, (await PostAsync(sales, "retry-me", body)).StatusCode);

        var admin = await factory.AdminClientAsync();
        await TestData.AdjustStockAsync(admin, productId, 3m);

        Assert.Equal(HttpStatusCode.Created, (await PostAsync(sales, "retry-me", body)).StatusCode);
    }

    [Fact]
    public async Task Parallel_same_key_creates_one_invoice()
    {
        var (sales, customerId, productId) = await SetupAsync();
        var body = new { customerId, lines = new[] { new { productId, quantity = 1m } } };

        var results = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => PostAsync(sales, "burst", body)));

        Assert.Single(results, r => r.StatusCode == HttpStatusCode.Created);
        Assert.All(results, r => Assert.Contains(r.StatusCode, new[] { HttpStatusCode.Created, HttpStatusCode.OK, HttpStatusCode.Conflict }));
        Assert.Equal(49m, await TestData.BalanceAsync(sales, productId));
    }

    [Fact]
    public async Task Cancel_restores_stock()
    {
        var (sales, customerId, productId) = await SetupAsync(stock: 10m);
        var invoice = await InvoicesTests.IssueAsync(sales, customerId, productId, 4m);

        var res = await sales.PostAsync($"/api/invoices/{invoice.Id}/cancel", null);

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var cancelled = await res.Content.ReadFromJsonAsync<InvoiceDto>(ApiFactory.Json);
        Assert.Equal(InvoiceStatus.Cancelled, cancelled!.Status);
        Assert.NotNull(cancelled.CancelledAt);
        Assert.Equal(10m, await TestData.BalanceAsync(sales, productId));
    }

    [Fact]
    public async Task Cancel_twice_returns_409()
    {
        var (sales, customerId, productId) = await SetupAsync();
        var invoice = await InvoicesTests.IssueAsync(sales, customerId, productId, 1m);
        (await sales.PostAsync($"/api/invoices/{invoice.Id}/cancel", null)).EnsureSuccessStatusCode();

        var res = await sales.PostAsync($"/api/invoices/{invoice.Id}/cancel", null);

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }
}
