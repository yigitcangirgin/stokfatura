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

    public async Task<Invoice> CreateAsync(CreateInvoiceRequest request, int userId)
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
        var issuedAt = clock.GetUtcNow().ToOffset(TurkeyOffset);
        var sequence = await NextNumberAsync(issuedAt.Year);
        var invoice = new Invoice
        {
            Number = $"MRP{issuedAt.Year}{sequence:D9}",
            CustomerId = customer.Id,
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

        foreach (var line in lines)
        {
            await stock.RemoveAsync(line.ProductId, line.Quantity, MovementType.Sale, userId,
                new MovementSource(nameof(Invoice), invoice.Id));
        }

        await tx.CommitAsync();
        return invoice;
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
