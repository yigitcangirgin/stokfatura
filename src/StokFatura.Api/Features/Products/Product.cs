namespace StokFatura.Api.Features.Products;

public enum Unit
{
    Piece,
    Kg,
    Box
}

public class Product
{
    public int Id { get; set; }
    public string Sku { get; set; } = "";
    public string Name { get; set; } = "";
    public Unit Unit { get; set; }
    public int VatRate { get; set; }
    public decimal SalesPrice { get; set; }
    public decimal CriticalStockLevel { get; set; }
    public bool IsActive { get; set; } = true;
    public byte[] RowVersion { get; set; } = [];

    public static string NormalizeSku(string sku) => sku.Trim().ToUpperInvariant();
}
