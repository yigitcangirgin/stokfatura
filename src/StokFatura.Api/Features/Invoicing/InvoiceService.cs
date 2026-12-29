using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Stock;
using StokFatura.Domain.Invoicing;

namespace StokFatura.Api.Features.Invoicing;

public class InvoiceService(AppDbContext db, StockService stock, TimeProvider clock)
{
    public static readonly TimeSpan TurkeyOffset = TimeSpan.FromHours(3);

    public static readonly TimeSpan IdempotencyWindow = TimeSpan.FromHours(24);

    /// <summary>A key without an invoice for this long belongs to a request that died, not to a slow one.</summary>
    public static readonly TimeSpan AbandonedAfter = TimeSpan.FromMinutes(5);

    public async Task<(Invoice Invoice, bool Replayed)> CreateAsync(
        CreateInvoiceRequest request, int userId, decimal maxDiscountPercent, string idempotencyKey)
    {
        var hash = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(request)));
        var (existingInvoiceId, reservedAt) = await ReserveKeyAsync(userId, idempotencyKey, hash);
        if (existingInvoiceId is not null)
        {
            return (await FindAsync(existingInvoiceId.Value), true);
        }

        try
        {
            return (await CreateAsync(request, userId, maxDiscountPercent, (userId, idempotencyKey, reservedAt)), false);
        }
        catch
        {
            db.ChangeTracker.Clear();
            await db.IdempotencyKeys
                .Where(k => k.UserId == userId && k.Key == idempotencyKey && k.CreatedAt == reservedAt && k.InvoiceId == null)
                .ExecuteDeleteAsync();
            throw;
        }
    }

    public async Task<Invoice> CreateAsync(CreateInvoiceRequest request, int userId, decimal maxDiscountPercent,
        (int UserId, string Key, DateTimeOffset ReservedAt)? idempotencyKey = null)
    {
        await using var tx = await db.Database.BeginTransactionAsync();

        var customer = await db.Customers.FindAsync(request.CustomerId)
            ?? throw new NotFoundException($"Customer {request.CustomerId} was not found.");
        if (!customer.IsActive)
        {
            throw new ConflictException($"Customer {customer.Title} is inactive.");
        }

        var productIds = request.Lines.Select(l => l.ProductId).Distinct().ToList();
        var products = await db.Products.AsNoTracking().Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id);
        var lines = new List<InvoiceLine>();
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
            var unitPrice = line.UnitPrice ?? product.SalesPrice;
            // Compared with the list price, so that a lower unit price is not a way around the limit.
            if (unitPrice * (100 - line.DiscountPercent) < product.SalesPrice * (100 - maxDiscountPercent))
            {
                throw new ConflictException(
                    string.Create(CultureInfo.InvariantCulture,
                        $"Product {product.Sku} would be sold more than {maxDiscountPercent:0.##}% below its list price."),
                    ErrorCodes.DiscountLimit);
            }
            var amounts = VatCalculator.Line(line.Quantity, unitPrice, line.DiscountPercent, product.VatRate);
            lines.Add(new InvoiceLine
            {
                ProductId = product.Id,
                Description = product.Name,
                Unit = product.Unit,
                Quantity = line.Quantity,
                UnitPrice = unitPrice,
                DiscountPercent = line.DiscountPercent,
                VatRate = product.VatRate,
                NetAmount = amounts.Net,
                VatAmount = amounts.Vat
            });
        }

        var totals = VatCalculator.Totals(lines.Select(l => (l.VatRate, new LineAmounts(l.NetAmount, l.VatAmount))));
        Money.EnsureStorable(totals.Grand);
        var issuedAt = clock.GetUtcNow().ToOffset(TurkeyOffset);
        var sequence = await NextNumberAsync(issuedAt.Year);
        var invoice = new Invoice
        {
            Number = $"MRP{issuedAt.Year}{sequence:D9}",
            CustomerId = customer.Id,
            CustomerTitle = customer.Title,
            CustomerTaxNumber = customer.TaxNumber,
            CustomerAddress = customer.Address,
            IssuedAt = issuedAt,
            Status = InvoiceStatus.Issued,
            CreatedByUserId = userId,
            NetTotal = totals.Net,
            VatTotal = totals.Vat,
            GrandTotal = totals.Grand,
            Lines = lines
        };
        db.Invoices.Add(invoice);
        await db.SaveChangesAsync();

        foreach (var line in StockService.InLockOrder(lines, l => l.ProductId))
        {
            await stock.RemoveAsync(line.ProductId, line.Quantity, MovementType.Sale, userId,
                new MovementSource(nameof(Invoice), invoice.Id));
        }

        if (idempotencyKey is { } key)
        {
            var kept = await db.IdempotencyKeys
                .Where(k => k.UserId == key.UserId && k.Key == key.Key && k.CreatedAt == key.ReservedAt)
                .ExecuteUpdateAsync(s => s.SetProperty(k => k.InvoiceId, invoice.Id));
            if (kept == 0)
            {
                // This request was so slow that a repeat took the key over. Only that one may issue the invoice.
                throw new ConflictException(
                    "A request with this Idempotency-Key is still being processed.", ErrorCodes.RequestInProgress);
            }
        }

        await tx.CommitAsync();
        return invoice;
    }

    public async Task<Invoice> CancelAsync(int id, int userId)
    {
        await using var tx = await db.Database.BeginTransactionAsync();
        var now = clock.GetUtcNow().ToOffset(TurkeyOffset);
        var cancelled = await db.Invoices
            .Where(i => i.Id == id && i.Status == InvoiceStatus.Issued)
            .ExecuteUpdateAsync(s => s
                .SetProperty(i => i.Status, InvoiceStatus.Cancelled)
                .SetProperty(i => i.CancelledAt, now));
        var invoice = await db.Invoices.AsNoTracking().Include(i => i.Lines).SingleOrDefaultAsync(i => i.Id == id)
            ?? throw new NotFoundException($"Invoice {id} was not found.");
        if (cancelled == 0)
        {
            throw new ConflictException($"Invoice {invoice.Number} is already cancelled.");
        }

        db.AddAudit(nameof(Invoice), invoice.Id, "Updated", new Dictionary<string, object?>
        {
            [nameof(Invoice.Status)] = new { old = nameof(InvoiceStatus.Issued), @new = nameof(InvoiceStatus.Cancelled) },
            [nameof(Invoice.CancelledAt)] = new { old = (object?)null, @new = now }
        });
        await db.SaveChangesAsync();

        foreach (var line in StockService.InLockOrder(invoice.Lines, l => l.ProductId))
        {
            await stock.AddAsync(line.ProductId, line.Quantity, MovementType.InvoiceCancellation, userId,
                new MovementSource(nameof(Invoice), invoice.Id));
        }
        await tx.CommitAsync();
        return invoice;
    }

    private async Task<(int? InvoiceId, DateTimeOffset ReservedAt)> ReserveKeyAsync(int userId, string key, string hash)
    {
        while (true)
        {
            var now = clock.GetUtcNow();
            var reservation = new IdempotencyKey { UserId = userId, Key = key, RequestHash = hash, CreatedAt = now };
            db.IdempotencyKeys.Add(reservation);
            try
            {
                await db.SaveChangesAsync();
                return (null, now);
            }
            catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 })
            {
                db.Entry(reservation).State = EntityState.Detached;
            }

            var existing = await db.IdempotencyKeys.AsNoTracking().SingleOrDefaultAsync(k => k.UserId == userId && k.Key == key);
            if (existing is null)
            {
                continue;
            }
            if (existing.CreatedAt < now - IdempotencyWindow)
            {
                await db.IdempotencyKeys
                    .Where(k => k.UserId == userId && k.Key == key && k.CreatedAt == existing.CreatedAt)
                    .ExecuteDeleteAsync();
                continue;
            }
            if (existing.InvoiceId is null && existing.CreatedAt < now - AbandonedAfter)
            {
                // Waits for a transaction that is just linking the key, and then deletes nothing.
                await db.IdempotencyKeys
                    .Where(k => k.UserId == userId && k.Key == key && k.CreatedAt == existing.CreatedAt && k.InvoiceId == null)
                    .ExecuteDeleteAsync();
                continue;
            }
            if (existing.RequestHash != hash)
            {
                throw new UnprocessableException("This Idempotency-Key was already used with a different request body.");
            }
            return existing.InvoiceId is { } invoiceId
                ? (invoiceId, existing.CreatedAt)
                : throw new ConflictException(
                    "A request with this Idempotency-Key is still being processed.", ErrorCodes.RequestInProgress);
        }
    }

    public async Task<Invoice> FindAsync(int id) =>
        await db.Invoices.Include(i => i.Lines).SingleOrDefaultAsync(i => i.Id == id)
        ?? throw new NotFoundException($"Invoice {id} was not found.");

    private async Task<int> NextNumberAsync(int year)
    {
        while (true)
        {
            var updated = await db.InvoiceSequences
                .Where(s => s.Year == year)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.LastNumber, x => x.LastNumber + 1));
            if (updated == 1)
            {
                return await db.InvoiceSequences.AsNoTracking()
                    .Where(s => s.Year == year).Select(s => s.LastNumber).SingleAsync();
            }

            var first = new InvoiceSequence { Year = year, LastNumber = 1 };
            db.InvoiceSequences.Add(first);
            try
            {
                await db.SaveChangesAsync();
                return 1;
            }
            catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 })
            {
                db.Entry(first).State = EntityState.Detached;
            }
        }
    }
}
