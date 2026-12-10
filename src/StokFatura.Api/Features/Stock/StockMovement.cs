namespace StokFatura.Api.Features.Stock;

public enum MovementType
{
    PurchaseReceipt,
    Sale,
    InvoiceCancellation,
    Adjustment
}

public class StockMovement
{
    public long Id { get; set; }
    public int ProductId { get; set; }
    public MovementType Type { get; set; }
    public decimal Quantity { get; set; }
    public string? SourceType { get; set; }
    public int? SourceId { get; set; }
    public string? Reason { get; set; }
    public int UserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
