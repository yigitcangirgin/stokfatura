using System.Net.Http.Json;
using StokFatura.Api.Features.Parties;
using StokFatura.Api.Features.Products;

namespace StokFatura.IntegrationTests;

public static class TestData
{
    private static int _counter;

    public static async Task<ProductDto> CreateProductAsync(
        HttpClient client, decimal price = 100m, int vatRate = 20, decimal critical = 5m)
    {
        var sku = $"T-{Interlocked.Increment(ref _counter):D4}-{Guid.NewGuid().ToString("N")[..6]}";
        var res = await client.PostAsJsonAsync("/api/products", new
        {
            sku,
            name = $"Test ürünü {sku}",
            unit = "Piece",
            vatRate,
            salesPrice = price,
            criticalStockLevel = critical
        });
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<ProductDto>(ApiFactory.Json))!;
    }

    public static async Task AdjustStockAsync(HttpClient client, int productId, decimal quantity)
    {
        var res = await client.PostAsJsonAsync("/api/stock/adjustments",
            new { productId, quantity, reason = "Açılış sayımı" });
        res.EnsureSuccessStatusCode();
    }

    public static async Task<decimal> BalanceAsync(HttpClient client, int productId)
    {
        var rows = await client.GetFromJsonAsync<List<StockRow>>("/api/stock", ApiFactory.Json);
        return rows!.Single(r => r.ProductId == productId).Quantity;
    }

    public static async Task<PartyDto> CreatePartyAsync(HttpClient client, string path, string taxNumber, string title)
    {
        var res = await client.PostAsJsonAsync(path, new { title, taxNumber, address = "Manisa", email = (string?)null });
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<PartyDto>(ApiFactory.Json))!;
    }

    public record StockRow(int ProductId, string Sku, decimal Quantity, decimal CriticalStockLevel, bool IsCritical);
}
