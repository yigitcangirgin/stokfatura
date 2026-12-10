using System.Net;
using System.Net.Http.Json;
using StokFatura.Api.Common;
using StokFatura.Api.Features.Products;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

public class ProductsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static object NewProduct(string sku, int vatRate = 20, decimal price = 45.50m, decimal critical = 10m) => new
    {
        sku,
        name = "A4 Fotokopi Kağıdı 80 gr",
        unit = "Box",
        vatRate,
        salesPrice = price,
        criticalStockLevel = critical
    };

    [Fact]
    public async Task Create_and_get_product()
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);

        var create = await client.PostAsJsonAsync("/api/products", NewProduct("KGT-A4-80"));
        Assert.Equal(HttpStatusCode.Created, create.StatusCode);
        var created = await create.Content.ReadFromJsonAsync<ProductDto>(ApiFactory.Json);

        var got = await client.GetFromJsonAsync<ProductDto>($"/api/products/{created!.Id}", ApiFactory.Json);
        Assert.Equal("KGT-A4-80", got!.Sku);
        Assert.Equal(Unit.Box, got.Unit);
        Assert.Equal(20, got.VatRate);
        Assert.Equal(45.50m, got.SalesPrice);
        Assert.True(got.IsActive);
    }

    [Fact]
    public async Task Sku_is_normalized_and_unique()
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);

        var first = await client.PostAsJsonAsync("/api/products", NewProduct(" abc-1 "));
        var created = await first.Content.ReadFromJsonAsync<ProductDto>(ApiFactory.Json);
        Assert.Equal("ABC-1", created!.Sku);

        var second = await client.PostAsJsonAsync("/api/products", NewProduct("ABC-1"));
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
    }

    [Fact]
    public async Task Invalid_vat_rate_returns_400()
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);
        var res = await client.PostAsJsonAsync("/api/products", NewProduct("VAT-18", vatRate: 18));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(-0.01)]
    [InlineData(-0.5)]
    public async Task Negative_price_returns_400(decimal price)
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);
        var res = await client.PostAsJsonAsync("/api/products", NewProduct("NEG-1", price: price));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Theory]
    [InlineData(-5)]
    [InlineData(-0.01)]
    public async Task Negative_critical_stock_returns_400(decimal critical)
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);
        var res = await client.PostAsJsonAsync("/api/products", NewProduct("NEG-2", critical: critical));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Sales_role_cannot_create_product()
    {
        var client = await factory.ClientAsAsync(Role.Sales);
        var res = await client.PostAsJsonAsync("/api/products", NewProduct("SLS-1"));
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Anonymous_list_returns_401()
    {
        var res = await factory.CreateClient().GetAsync("/api/products");
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task List_paginates_and_searches()
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);
        for (var i = 1; i <= 25; i++)
        {
            (await client.PostAsJsonAsync("/api/products", NewProduct($"PG-{i:D2}"))).EnsureSuccessStatusCode();
        }

        var page = await client.GetFromJsonAsync<PagedResult<ProductDto>>(
            "/api/products?search=PG-&page=3&pageSize=10", ApiFactory.Json);

        Assert.Equal(25, page!.TotalCount);
        Assert.Equal(5, page.Items.Count);
        Assert.Equal("PG-21", page.Items[0].Sku);
    }

    [Theory]
    [InlineData("pageSize=101")]
    [InlineData("pageSize=0")]
    [InlineData("page=0")]
    public async Task Out_of_range_paging_returns_400(string query)
    {
        var client = await factory.ClientAsAsync(Role.Sales);
        var res = await client.GetAsync($"/api/products?{query}");
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Update_changes_fields()
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);
        var created = await (await client.PostAsJsonAsync("/api/products", NewProduct("UPD-1")))
            .Content.ReadFromJsonAsync<ProductDto>(ApiFactory.Json);

        var res = await client.PutAsJsonAsync($"/api/products/{created!.Id}", NewProduct("UPD-1", vatRate: 10, price: 12.75m));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var got = await client.GetFromJsonAsync<ProductDto>($"/api/products/{created.Id}", ApiFactory.Json);
        Assert.Equal(10, got!.VatRate);
        Assert.Equal(12.75m, got.SalesPrice);
    }

    [Fact]
    public async Task Deactivate_keeps_product_readable()
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);
        var created = await (await client.PostAsJsonAsync("/api/products", NewProduct("DEA-1")))
            .Content.ReadFromJsonAsync<ProductDto>(ApiFactory.Json);

        var res = await client.PostAsync($"/api/products/{created!.Id}/deactivate", null);
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);

        var got = await client.GetFromJsonAsync<ProductDto>($"/api/products/{created.Id}", ApiFactory.Json);
        Assert.False(got!.IsActive);
    }

    [Fact]
    public async Task Activate_restores_product()
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);
        var created = await (await client.PostAsJsonAsync("/api/products", NewProduct("ACT-1")))
            .Content.ReadFromJsonAsync<ProductDto>(ApiFactory.Json);
        (await client.PostAsync($"/api/products/{created!.Id}/deactivate", null)).EnsureSuccessStatusCode();

        var res = await client.PostAsync($"/api/products/{created.Id}/activate", null);

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var got = await client.GetFromJsonAsync<ProductDto>($"/api/products/{created.Id}", ApiFactory.Json);
        Assert.True(got!.IsActive);
    }

    [Fact]
    public async Task Unknown_id_returns_404_problem()
    {
        var client = await factory.ClientAsAsync(Role.Sales);
        var res = await client.GetAsync("/api/products/999999");
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
        Assert.Equal("application/problem+json", res.Content.Headers.ContentType?.MediaType);
    }
}
