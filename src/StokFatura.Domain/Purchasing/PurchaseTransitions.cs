using static StokFatura.Domain.Purchasing.PurchaseStatus;

namespace StokFatura.Domain.Purchasing;

public static class PurchaseTransitions
{
    private static readonly Dictionary<PurchaseStatus, PurchaseStatus[]> Allowed = new()
    {
        [Draft] = [PendingApproval, Approved, Cancelled],
        [PendingApproval] = [Approved, Rejected, Cancelled],
        [Rejected] = [Draft, Cancelled],
        [Approved] = [Ordered, Cancelled],
        [Ordered] = [PartiallyReceived, Received, Cancelled],
        [PartiallyReceived] = [PartiallyReceived, Received, Closed]
    };

    public static bool IsAllowed(PurchaseStatus from, PurchaseStatus to) =>
        Allowed.TryGetValue(from, out var targets) && targets.Contains(to);

    public static void Ensure(PurchaseStatus from, PurchaseStatus to)
    {
        if (!IsAllowed(from, to))
        {
            throw new DomainRuleException($"A purchase order cannot move from {from} to {to}.");
        }
    }
}
