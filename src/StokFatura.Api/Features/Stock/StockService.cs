using System.Globalization;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
using StokFatura.Api.Data;

namespace StokFatura.Api.Features.Stock;

public record MovementSource(string Type, int Id);

/// <summary>
/// Changes balances one product at a time. Callers with several products go through them in
/// <see cref="InLockOrder"/>, so that two transactions never wait for each other's rows.
/// </summary>
public class StockService(AppDbContext db, TimeProvider clock)
{
    public static IEnumerable<T> InLockOrder<T>(IEnumerable<T> lines, Func<T, int> productId) => lines.OrderBy(productId);

    public async Task AddAsync(int productId, decimal quantity, MovementType type, int userId,
        MovementSource? source = null, string? reason = null)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(quantity);
        await using var tx = await BeginIfNeededAsync();

        var updated = await db.StockBalances
            .Where(b => b.ProductId == productId)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.Quantity, b => b.Quantity + quantity));
        if (updated == 0)
        {
            throw new NotFoundException($"Product {productId} was not found.");
        }

        await RecordAsync(productId, quantity, type, userId, source, reason);
        if (tx is not null)
        {
            await tx.CommitAsync();
        }
    }

    public async Task RemoveAsync(int productId, decimal quantity, MovementType type, int userId,
        MovementSource? source = null, string? reason = null)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(quantity);
        await using var tx = await BeginIfNeededAsync();

        var updated = await db.StockBalances
            .Where(b => b.ProductId == productId && b.Quantity >= quantity)
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.Quantity, b => b.Quantity - quantity));
        if (updated == 0)
        {
            var balance = await db.StockBalances.AsNoTracking().Include(b => b.Product)
                .SingleOrDefaultAsync(b => b.ProductId == productId)
                ?? throw new NotFoundException($"Product {productId} was not found.");
            throw new ConflictException(
                string.Create(CultureInfo.InvariantCulture,
                    $"Insufficient stock for {balance.Product.Sku}: requested {quantity:0.###}, available {balance.Quantity:0.###}."),
                ErrorCodes.InsufficientStock);
        }

        await RecordAsync(productId, -quantity, type, userId, source, reason);
        if (tx is not null)
        {
            await tx.CommitAsync();
        }
    }

    private async Task RecordAsync(int productId, decimal signedQuantity, MovementType type, int userId,
        MovementSource? source, string? reason)
    {
        db.StockMovements.Add(new StockMovement
        {
            ProductId = productId,
            Type = type,
            Quantity = signedQuantity,
            SourceType = source?.Type,
            SourceId = source?.Id,
            Reason = reason,
            UserId = userId,
            CreatedAt = clock.GetUtcNow()
        });
        await db.SaveChangesAsync();
    }

    private async Task<Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction?> BeginIfNeededAsync() =>
        db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync() : null;
}
