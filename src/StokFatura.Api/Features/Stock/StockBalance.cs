using StokFatura.Api.Features.Products;

namespace StokFatura.Api.Features.Stock;

public class StockBalance
{
    public int ProductId { get; set; }
    public Product Product { get; set; } = null!;
    public decimal Quantity { get; set; }
}
