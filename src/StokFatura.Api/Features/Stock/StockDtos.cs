using System.ComponentModel.DataAnnotations;
using StokFatura.Api.Common;

namespace StokFatura.Api.Features.Stock;

public record AdjustStockRequest(
    int ProductId,
    [DecimalRange("-999999999", "999999999", 3)] decimal Quantity,
    [Required, MaxLength(200)] string Reason);

public record StockRowDto(int ProductId, string Sku, string Name, decimal Quantity, decimal CriticalStockLevel, bool IsCritical, bool IsActive);

public record StockMovementDto(
    long Id, MovementType Type, decimal Quantity, string? SourceType, int? SourceId,
    string? Reason, int UserId, DateTimeOffset CreatedAt)
{
    public static StockMovementDto From(StockMovement m) =>
        new(m.Id, m.Type, m.Quantity, m.SourceType, m.SourceId, m.Reason, m.UserId, m.CreatedAt);
}
