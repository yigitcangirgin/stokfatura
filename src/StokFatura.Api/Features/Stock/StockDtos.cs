using System.ComponentModel.DataAnnotations;

namespace StokFatura.Api.Features.Stock;

public record AdjustStockRequest(
    int ProductId,
    [Range(typeof(decimal), "-999999999", "999999999")] decimal Quantity,
    [Required, MaxLength(200)] string Reason);

public record StockRowDto(int ProductId, string Sku, string Name, decimal Quantity, decimal CriticalStockLevel, bool IsCritical);

public record StockMovementDto(
    long Id, MovementType Type, decimal Quantity, string? SourceType, int? SourceId,
    string? Reason, int UserId, DateTimeOffset CreatedAt)
{
    public static StockMovementDto From(StockMovement m) =>
        new(m.Id, m.Type, m.Quantity, m.SourceType, m.SourceId, m.Reason, m.UserId, m.CreatedAt);
}
