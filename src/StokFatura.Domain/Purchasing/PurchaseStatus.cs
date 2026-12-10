namespace StokFatura.Domain.Purchasing;

public enum PurchaseStatus
{
    Draft,
    PendingApproval,
    Approved,
    Rejected,
    Ordered,
    PartiallyReceived,
    Received,
    Closed,
    Cancelled
}
