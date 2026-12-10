using StokFatura.Domain;
using StokFatura.Domain.Purchasing;
using static StokFatura.Domain.Purchasing.PurchaseStatus;

namespace StokFatura.UnitTests;

public class PurchaseTransitionsTests
{
    [Theory]
    [InlineData(Draft, PendingApproval)]
    [InlineData(Draft, Approved)]
    [InlineData(Draft, Cancelled)]
    [InlineData(PendingApproval, Approved)]
    [InlineData(PendingApproval, Rejected)]
    [InlineData(PendingApproval, Cancelled)]
    [InlineData(Rejected, Draft)]
    [InlineData(Rejected, Cancelled)]
    [InlineData(Approved, Ordered)]
    [InlineData(Approved, Cancelled)]
    [InlineData(Ordered, PartiallyReceived)]
    [InlineData(Ordered, Received)]
    [InlineData(Ordered, Cancelled)]
    [InlineData(PartiallyReceived, PartiallyReceived)]
    [InlineData(PartiallyReceived, Received)]
    [InlineData(PartiallyReceived, Closed)]
    public void Allowed_transitions(PurchaseStatus from, PurchaseStatus to)
    {
        Assert.True(PurchaseTransitions.IsAllowed(from, to));
        PurchaseTransitions.Ensure(from, to);
    }

    [Theory]
    [InlineData(Draft, Ordered)]
    [InlineData(Received, Cancelled)]
    [InlineData(PartiallyReceived, Cancelled)]
    [InlineData(Closed, Draft)]
    [InlineData(Cancelled, Draft)]
    [InlineData(Approved, Approved)]
    public void Forbidden_transitions(PurchaseStatus from, PurchaseStatus to)
    {
        Assert.False(PurchaseTransitions.IsAllowed(from, to));
        Assert.Throws<DomainRuleException>(() => PurchaseTransitions.Ensure(from, to));
    }
}
