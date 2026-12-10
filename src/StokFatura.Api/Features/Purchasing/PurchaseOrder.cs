using StokFatura.Domain.Purchasing;

namespace StokFatura.Api.Features.Purchasing;

public class PurchaseOrder
{
    public int Id { get; set; }
    public int SupplierId { get; set; }
    public int CreatedByUserId { get; set; }
    public int? ApprovedByUserId { get; set; }
    public PurchaseStatus Status { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public decimal Total { get; set; }
    public List<PurchaseOrderLine> Lines { get; set; } = [];
    public byte[] RowVersion { get; set; } = [];

    public void MoveTo(PurchaseStatus target)
    {
        PurchaseTransitions.Ensure(Status, target);
        Status = target;
    }
}

public class PurchaseOrderLine
{
    public int Id { get; set; }
    public int PurchaseOrderId { get; set; }
    public int ProductId { get; set; }
    public decimal Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public decimal ReceivedQuantity { get; set; }
}
