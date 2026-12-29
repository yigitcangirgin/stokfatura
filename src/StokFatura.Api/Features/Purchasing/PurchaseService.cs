using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using StokFatura.Api.Common;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Stock;
using StokFatura.Domain.Purchasing;

namespace StokFatura.Api.Features.Purchasing;

public class PurchaseService(AppDbContext db, StockService stock, TimeProvider clock, IOptions<PurchasingOptions> options)
{
    public async Task<PurchaseOrder> CreateAsync(SavePurchaseOrderRequest request, int userId)
    {
        var order = new PurchaseOrder
        {
            CreatedByUserId = userId,
            Status = PurchaseStatus.Draft,
            CreatedAt = clock.GetUtcNow()
        };
        await ApplyAsync(order, request);
        db.PurchaseOrders.Add(order);
        await db.SaveChangesAsync();
        return order;
    }

    public async Task<PurchaseOrder> UpdateAsync(int id, SavePurchaseOrderRequest request, int userId)
    {
        var order = await FindAsync(id);
        EnsureCreator(order, userId);
        if (order.Status != PurchaseStatus.Draft)
        {
            throw new ConflictException("Only draft purchase orders can be edited.");
        }
        db.RemoveRange(order.Lines);
        order.Lines = [];
        await ApplyAsync(order, request);
        // Only a write to the order row checks its version. Without one, new lines with the same total would
        // slip into an order that was sent for approval in the meantime.
        db.Entry(order).Property(o => o.Total).IsModified = true;
        await db.SaveChangesAsync();
        return order;
    }

    public async Task<PurchaseOrder> SubmitAsync(int id)
    {
        var order = await FindAsync(id);
        // Either may have gone out of use since the draft was written.
        var productIds = order.Lines.Select(l => l.ProductId).ToList();
        if (await db.Suppliers.AnyAsync(s => s.Id == order.SupplierId && !s.IsActive)
            || await db.Products.AnyAsync(p => productIds.Contains(p.Id) && !p.IsActive))
        {
            throw new ConflictException("The supplier or a product of this order is inactive.", ErrorCodes.Inactive);
        }
        order.MoveTo(order.Total < options.Value.ApprovalThreshold ? PurchaseStatus.Approved : PurchaseStatus.PendingApproval);
        await db.SaveChangesAsync();
        return order;
    }

    public async Task<PurchaseOrder> DecideAsync(int id, bool approve, int userId, byte[]? version = null)
    {
        var order = await FindAsync(id);
        db.ExpectVersion(order, version);
        if (order.CreatedByUserId == userId)
        {
            throw new ForbiddenException("You cannot approve or reject your own purchase request.");
        }
        if (order.Status != PurchaseStatus.PendingApproval)
        {
            throw new ConflictException("Only purchase orders waiting for approval can be approved or rejected.");
        }
        order.MoveTo(approve ? PurchaseStatus.Approved : PurchaseStatus.Rejected);
        order.ApprovedByUserId = approve ? userId : null;
        await db.SaveChangesAsync();
        return order;
    }

    public async Task<PurchaseOrder> ReopenAsync(int id, int userId)
    {
        var order = await FindAsync(id);
        EnsureCreator(order, userId);
        if (order.Status != PurchaseStatus.Rejected)
        {
            throw new ConflictException("Only rejected purchase orders can be reopened.");
        }
        order.MoveTo(PurchaseStatus.Draft);
        await db.SaveChangesAsync();
        return order;
    }

    public async Task<PurchaseOrder> MoveAsync(int id, PurchaseStatus target)
    {
        var order = await FindAsync(id);
        order.MoveTo(target);
        await db.SaveChangesAsync();
        return order;
    }

    public async Task<PurchaseOrder> CancelAsync(int id)
    {
        var order = await FindAsync(id);
        if (order.Lines.Any(l => l.ReceivedQuantity > 0))
        {
            throw new ConflictException("Goods were already received; close the order instead of cancelling it.");
        }
        order.MoveTo(PurchaseStatus.Cancelled);
        await db.SaveChangesAsync();
        return order;
    }

    public async Task<PurchaseOrder> ReceiveAsync(int id, ReceiptRequest request, int userId)
    {
        await using var tx = await db.Database.BeginTransactionAsync();

        // Touch the order row first: the update lock serializes concurrent receipts and closes of the same
        // order until commit, and the new rowversion makes any stale save of this order fail with 409.
        var locked = await db.PurchaseOrders
            .Where(o => o.Id == id && (o.Status == PurchaseStatus.Ordered || o.Status == PurchaseStatus.PartiallyReceived)
                && (request.Version == null || o.RowVersion == request.Version))
            .ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, o => o.Status));
        foreach (var stale in db.ChangeTracker.Entries()
                     .Where(e => e.Entity is PurchaseOrder { Id: var o } && o == id
                         || e.Entity is PurchaseOrderLine { PurchaseOrderId: var p } && p == id)
                     .ToList())
        {
            stale.State = EntityState.Detached;
        }
        var order = await FindAsync(id);
        if (locked == 0)
        {
            if (order.Status is PurchaseStatus.Ordered or PurchaseStatus.PartiallyReceived)
            {
                throw new ConflictException("The record was changed by someone else. Reload and try again.", ErrorCodes.StaleVersion);
            }
            throw new ConflictException("Goods can only be received for ordered purchase orders.");
        }

        foreach (var receipt in request.Lines)
        {
            var line = order.Lines.SingleOrDefault(l => l.ProductId == receipt.ProductId)
                ?? throw new ConflictException($"Product {receipt.ProductId} is not on purchase order {id}.");
            var remaining = line.Quantity - line.ReceivedQuantity;
            if (receipt.Quantity > remaining)
            {
                throw new ConflictException(
                    string.Create(CultureInfo.InvariantCulture,
                        $"Cannot receive {receipt.Quantity:0.###} of product {receipt.ProductId}; only {remaining:0.###} is outstanding."));
            }
            line.ReceivedQuantity += receipt.Quantity;
        }

        order.MoveTo(order.Lines.All(l => l.ReceivedQuantity == l.Quantity)
            ? PurchaseStatus.Received
            : PurchaseStatus.PartiallyReceived);
        await db.SaveChangesAsync();

        foreach (var receipt in StockService.InLockOrder(request.Lines, l => l.ProductId))
        {
            await stock.AddAsync(receipt.ProductId, receipt.Quantity, MovementType.PurchaseReceipt, userId,
                new MovementSource(nameof(PurchaseOrder), order.Id));
        }
        await tx.CommitAsync();
        return order;
    }

    public async Task<PurchaseOrder> FindAsync(int id) =>
        await db.PurchaseOrders.Include(o => o.Lines).SingleOrDefaultAsync(o => o.Id == id)
        ?? throw new NotFoundException($"Purchase order {id} was not found.");

    private static void EnsureCreator(PurchaseOrder order, int userId)
    {
        if (order.CreatedByUserId != userId)
        {
            throw new ForbiddenException("Only the person who created the purchase order can change it.");
        }
    }

    private async Task ApplyAsync(PurchaseOrder order, SavePurchaseOrderRequest request)
    {
        var supplier = await db.Suppliers.FindAsync(request.SupplierId)
            ?? throw new NotFoundException($"Supplier {request.SupplierId} was not found.");
        if (!supplier.IsActive)
        {
            throw new ConflictException($"Supplier {supplier.Title} is inactive.");
        }

        var productIds = request.Lines.Select(l => l.ProductId).ToList();
        var products = await db.Products.Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id);
        foreach (var line in request.Lines)
        {
            if (!products.TryGetValue(line.ProductId, out var product))
            {
                throw new NotFoundException($"Product {line.ProductId} was not found.");
            }
            if (!product.IsActive)
            {
                throw new ConflictException($"Product {product.Sku} is inactive.");
            }
            order.Lines.Add(new PurchaseOrderLine { ProductId = line.ProductId, Quantity = line.Quantity, UnitCost = line.UnitCost });
        }

        order.SupplierId = supplier.Id;
        order.Total = order.Lines.Sum(l => Math.Round(l.Quantity * l.UnitCost, 2, MidpointRounding.AwayFromZero));
        Money.EnsureStorable(order.Total);
    }
}
