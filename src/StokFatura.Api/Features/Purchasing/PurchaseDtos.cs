using System.ComponentModel.DataAnnotations;
using StokFatura.Api.Common;
using StokFatura.Domain.Purchasing;

namespace StokFatura.Api.Features.Purchasing;

public record PurchaseLineRequest(
    int ProductId,
    [DecimalRange("0.001", "999999999")] decimal Quantity,
    [DecimalRange("0", "999999999")] decimal UnitCost);

public record SavePurchaseOrderRequest(int SupplierId, [Required, MinLength(1)] PurchaseLineRequest[] Lines) : IValidatableObject
{
    public IEnumerable<ValidationResult> Validate(ValidationContext context)
    {
        if (Lines.GroupBy(l => l.ProductId).Any(g => g.Count() > 1))
        {
            yield return new ValidationResult("Each product can appear only once.", [nameof(Lines)]);
        }
    }
}

public record ReceiptLineRequest(int ProductId, [DecimalRange("0.001", "999999999")] decimal Quantity);

public record ReceiptRequest([Required, MinLength(1)] ReceiptLineRequest[] Lines) : IValidatableObject
{
    public IEnumerable<ValidationResult> Validate(ValidationContext context)
    {
        if (Lines.GroupBy(l => l.ProductId).Any(g => g.Count() > 1))
        {
            yield return new ValidationResult("Each product can appear only once.", [nameof(Lines)]);
        }
    }
}

public record PurchaseOrderLineDto(int ProductId, decimal Quantity, decimal UnitCost, decimal ReceivedQuantity);

public record PurchaseOrderDto(
    int Id, int SupplierId, PurchaseStatus Status, decimal Total, int CreatedByUserId, int? ApprovedByUserId,
    DateTimeOffset CreatedAt, List<PurchaseOrderLineDto> Lines)
{
    public static PurchaseOrderDto From(PurchaseOrder o) => new(
        o.Id, o.SupplierId, o.Status, o.Total, o.CreatedByUserId, o.ApprovedByUserId, o.CreatedAt,
        o.Lines.Select(l => new PurchaseOrderLineDto(l.ProductId, l.Quantity, l.UnitCost, l.ReceivedQuantity)).ToList());
}
