using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using StokFatura.Api.Common;
using StokFatura.Api.Features.Invoicing;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

public class InvoicesTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private async Task<(HttpClient Sales, int CustomerId, int ProductId)> SetupAsync(decimal stock = 100m, decimal price = 45.50m)
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreateCustomerAsync(admin);
        var product = await TestData.CreateProductAsync(admin, price: price);
        if (stock > 0)
        {
            await TestData.AdjustStockAsync(admin, product.Id, stock);
        }
        return (await factory.ClientAsAsync(Role.Sales), customer.Id, product.Id);
    }

    internal static async Task<InvoiceDto> IssueAsync(HttpClient client, int customerId, int productId, decimal quantity,
        decimal? unitPrice = null, decimal discountPercent = 0)
    {
        var res = await client.PostAsJsonAsync("/api/invoices",
            new { customerId, lines = new[] { new { productId, quantity, unitPrice, discountPercent } } });
        Assert.True(res.StatusCode == HttpStatusCode.Created, await res.Content.ReadAsStringAsync());
        return (await res.Content.ReadFromJsonAsync<InvoiceDto>(ApiFactory.Json))!;
    }

    private static long Sequence(string number) => long.Parse(number[7..]);

    [Fact]
    public async Task Issue_invoice_calculates_totals_and_decrements_stock()
    {
        var (sales, customerId, productId) = await SetupAsync();

        var invoice = await IssueAsync(sales, customerId, productId, 3m, discountPercent: 10m);

        var line = Assert.Single(invoice.Lines);
        Assert.Equal(122.85m, line.NetAmount);
        Assert.Equal(24.57m, line.VatAmount);
        Assert.Equal(122.85m, invoice.NetTotal);
        Assert.Equal(24.57m, invoice.VatTotal);
        Assert.Equal(147.42m, invoice.GrandTotal);
        Assert.Equal(InvoiceStatus.Issued, invoice.Status);
        Assert.Equal(97m, await TestData.BalanceAsync(sales, productId));
    }

    [Fact]
    public async Task Invoices_carry_the_customer_title()
    {
        var (sales, customerId, productId) = await SetupAsync();

        var issued = await IssueAsync(sales, customerId, productId, 1m);
        var single = await sales.GetFromJsonAsync<InvoiceDto>($"/api/invoices/{issued.Id}", ApiFactory.Json);
        var page = await sales.GetFromJsonAsync<PagedResult<InvoiceDto>>($"/api/invoices?search={issued.Number}", ApiFactory.Json);

        Assert.Equal("Manisa Ofis A.Ş.", issued.CustomerTitle);
        Assert.Equal("Manisa Ofis A.Ş.", single!.CustomerTitle);
        Assert.Equal("Manisa Ofis A.Ş.", Assert.Single(page!.Items).CustomerTitle);
    }

    [Fact]
    public async Task Number_format_and_sequence()
    {
        var (sales, customerId, productId) = await SetupAsync();

        var first = await IssueAsync(sales, customerId, productId, 1m);
        var second = await IssueAsync(sales, customerId, productId, 1m);

        Assert.Matches(new Regex($"^MRP{first.IssuedAt.Year}\\d{{9}}$"), first.Number);
        Assert.Equal(Sequence(first.Number) + 1, Sequence(second.Number));
    }

    [Fact]
    public async Task Insufficient_stock_returns_409_and_does_not_consume_number()
    {
        var (sales, customerId, productId) = await SetupAsync(stock: 5m);
        var before = await IssueAsync(sales, customerId, productId, 1m);

        var failed = await sales.PostAsJsonAsync("/api/invoices",
            new { customerId, lines = new[] { new { productId, quantity = 50m } } });
        var after = await IssueAsync(sales, customerId, productId, 1m);

        Assert.Equal(HttpStatusCode.Conflict, failed.StatusCode);
        var problem = await failed.Content.ReadAsStringAsync();
        Assert.Contains("requested 50, available 4", problem);
        Assert.Contains("\"code\":\"insufficient_stock\"", problem);
        Assert.Equal(Sequence(before.Number) + 1, Sequence(after.Number));
        Assert.Equal(3m, await TestData.BalanceAsync(sales, productId));
    }

    [Fact]
    public async Task Failed_second_line_rolls_back_first_line_stock()
    {
        var admin = await factory.AdminClientAsync();
        var (sales, customerId, plenty) = await SetupAsync(stock: 10m);
        var scarce = await TestData.CreateProductAsync(admin);

        var res = await sales.PostAsJsonAsync("/api/invoices", new
        {
            customerId,
            lines = new[] { new { productId = plenty, quantity = 4m }, new { productId = scarce.Id, quantity = 1m } }
        });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        Assert.Equal(10m, await TestData.BalanceAsync(sales, plenty));
    }

    [Fact]
    public async Task Inactive_customer_returns_409()
    {
        var (sales, customerId, productId) = await SetupAsync();
        var admin = await factory.AdminClientAsync();
        (await admin.PostAsync($"/api/customers/{customerId}/deactivate", null)).EnsureSuccessStatusCode();

        var res = await sales.PostAsJsonAsync("/api/invoices", new { customerId, lines = new[] { new { productId, quantity = 1m } } });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Unit_price_override_and_discount()
    {
        var (_, customerId, productId) = await SetupAsync(price: 100m);
        var admin = await factory.AdminClientAsync();

        var invoice = await IssueAsync(admin, customerId, productId, 2m, unitPrice: 80m, discountPercent: 25m);

        var line = invoice.Lines.Single();
        Assert.Equal(80m, line.UnitPrice);
        Assert.Equal(120m, line.NetAmount);
        Assert.Equal(24m, line.VatAmount);
    }

    [Theory]
    [InlineData(null, 20, true)]
    [InlineData(null, 20.01, false)]
    [InlineData(80.0, 0, true)]
    [InlineData(79.99, 0, false)]
    [InlineData(90.0, 15, false)]
    [InlineData(200.0, 60, true)]
    public async Task Sales_may_go_at_most_20_percent_below_the_list_price(double? unitPrice, double discountPercent, bool allowed)
    {
        var (sales, customerId, productId) = await SetupAsync(price: 100m);
        var body = new { customerId, lines = new[] { new { productId, quantity = 1m, unitPrice = (decimal?)unitPrice, discountPercent = (decimal)discountPercent } } };

        var res = await sales.PostAsJsonAsync("/api/invoices", body);

        Assert.Equal(allowed ? HttpStatusCode.Created : HttpStatusCode.Conflict, res.StatusCode);
        if (!allowed)
        {
            var problem = await res.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
            Assert.Equal("discount_limit", problem.GetProperty("code").GetString());
            var admin = await factory.AdminClientAsync();
            Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync("/api/invoices", body)).StatusCode);
        }
    }

    [Theory]
    [InlineData(Role.Sales, 20)]
    [InlineData(Role.Admin, 100)]
    [InlineData(Role.Warehouse, null)]
    public async Task The_discount_limit_depends_on_the_role(Role role, int? percent)
    {
        var client = await factory.ClientAsAsync(role);
        var res = await client.GetAsync("/api/invoices/discount-limit");

        Assert.Equal(percent is null ? HttpStatusCode.Forbidden : HttpStatusCode.OK, res.StatusCode);
        if (percent is not null)
        {
            Assert.Equal((decimal)percent, (await res.Content.ReadFromJsonAsync<DiscountLimitDto>())!.Percent);
        }
    }

    [Fact]
    public async Task Discount_over_100_returns_400()
    {
        var (sales, customerId, productId) = await SetupAsync();
        var res = await sales.PostAsJsonAsync("/api/invoices",
            new { customerId, lines = new[] { new { productId, quantity = 1m, discountPercent = 101m } } });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Parallel_invoices_get_unique_gapless_numbers()
    {
        var (sales, customerId, productId) = await SetupAsync();

        var responses = await Task.WhenAll(Enumerable.Range(0, 10).Select(_ =>
            sales.PostAsJsonAsync("/api/invoices", new { customerId, lines = new[] { new { productId, quantity = 1m } } })));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Created, r.StatusCode));
        var numbers = new List<long>();
        foreach (var r in responses)
        {
            numbers.Add(Sequence((await r.Content.ReadFromJsonAsync<InvoiceDto>(ApiFactory.Json))!.Number));
        }
        numbers.Sort();
        Assert.Equal(Enumerable.Range(0, 10).Select(i => numbers[0] + i), numbers);
    }

    [Fact]
    public async Task Warehouse_cannot_issue_invoice()
    {
        var (_, customerId, productId) = await SetupAsync();
        var warehouse = await factory.ClientAsAsync(Role.Warehouse);
        var res = await warehouse.PostAsJsonAsync("/api/invoices", new { customerId, lines = new[] { new { productId, quantity = 1m } } });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Get_returns_invoice_with_vat_breakdown()
    {
        var (sales, customerId, productId) = await SetupAsync();
        var issued = await IssueAsync(sales, customerId, productId, 2m);

        var got = await sales.GetFromJsonAsync<InvoiceDto>($"/api/invoices/{issued.Id}", ApiFactory.Json);

        Assert.Equal(issued.Number, got!.Number);
        var vat = Assert.Single(got.VatBreakdown);
        Assert.Equal(20, vat.Rate);
        Assert.Equal(91m, vat.Base);
    }
}
