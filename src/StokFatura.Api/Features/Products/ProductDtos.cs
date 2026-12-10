using System.ComponentModel.DataAnnotations;

namespace StokFatura.Api.Features.Products;

public record SaveProductRequest(
    [Required, MaxLength(40)] string Sku,
    [Required, MaxLength(200)] string Name,
    Unit Unit,
    [AllowedValues(1, 10, 20)] int VatRate,
    [Range(typeof(decimal), "0", "999999999")] decimal SalesPrice,
    [Range(typeof(decimal), "0", "999999999")] decimal CriticalStockLevel);

public record ProductDto(
    int Id, string Sku, string Name, Unit Unit, int VatRate,
    decimal SalesPrice, decimal CriticalStockLevel, bool IsActive)
{
    public static ProductDto From(Product p) =>
        new(p.Id, p.Sku, p.Name, p.Unit, p.VatRate, p.SalesPrice, p.CriticalStockLevel, p.IsActive);
}
