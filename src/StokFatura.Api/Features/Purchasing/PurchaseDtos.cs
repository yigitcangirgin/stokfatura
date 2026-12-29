using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Products;
using StokFatura.Domain.Purchasing;

namespace StokFatura.Api.Features.Purchasing;

public record PurchaseLineRequest(
    int ProductId,
    [DecimalRange("0.001", "999999999", 3)] decimal Quantity,
    [DecimalRange("0", "999999999", 2)] decimal UnitCost);

public record SavePurchaseOrderRequest(int SupplierId, [Lines] PurchaseLineRequest[] Lines) : IValidatableObject
{
    public IEnumerable<ValidationResult> Validate(ValidationContext context)
    {
        if (Lines.GroupBy(l => l.ProductId).Any(g => g.Count() > 1))
        {
            yield return new ValidationResult("Each product can appear only once.", [nameof(Lines)]);
        }
    }
}

public record ReceiptLineRequest(int ProductId, [DecimalRange("0.001", "999999999", 3)] decimal Quantity);

/// <param name="Version">The order as the client saw it. A repeat of the same receipt then gets 409.</param>
public record ReceiptRequest([Lines] ReceiptLineRequest[] Lines, byte[]? Version = null) : IValidatableObject
{
    public IEnumerable<ValidationResult> Validate(ValidationContext context)
    {
        if (Lines.GroupBy(l => l.ProductId).Any(g => g.Count() > 1))
        {
            yield return new ValidationResult("Each product can appear only once.", [nameof(Lines)]);
        }
    }
}

public record PurchaseOrderLineDto(
    int ProductId, string Sku, string Name, Unit Unit, decimal Quantity, decimal UnitCost, decimal ReceivedQuantity);

public record PurchaseOrderDto(
    int Id, int SupplierId, string SupplierTitle, PurchaseStatus Status, decimal Total,
    int CreatedByUserId, string CreatedByName, int? ApprovedByUserId, string? ApprovedByName,
    DateTimeOffset CreatedAt, byte[] Version, List<PurchaseOrderLineDto> Lines)
{
    /// <summary>Maps orders with the names behind their ids, reading each referenced table once.</summary>
    public static async Task<List<PurchaseOrderDto>> FromAsync(AppDbContext db, IReadOnlyCollection<PurchaseOrder> orders)
    {
        var supplierIds = orders.Select(o => o.SupplierId).Distinct().ToList();
        var userIds = orders.Select(o => o.CreatedByUserId)
            .Concat(orders.Select(o => o.ApprovedByUserId).OfType<int>()).Distinct().ToList();
        var productIds = orders.SelectMany(o => o.Lines).Select(l => l.ProductId).Distinct().ToList();

        var suppliers = await db.Suppliers.Where(s => supplierIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.Title);
        var users = await db.Users.Where(u => userIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName);
        var products = await db.Products.AsNoTracking().Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id);

        return orders.Select(o => new PurchaseOrderDto(
            o.Id, o.SupplierId, suppliers[o.SupplierId], o.Status, o.Total,
            o.CreatedByUserId, users[o.CreatedByUserId],
            o.ApprovedByUserId, o.ApprovedByUserId is { } approver ? users[approver] : null,
            o.CreatedAt,
            o.RowVersion,
            o.Lines.Select(l => new PurchaseOrderLineDto(
                l.ProductId, products[l.ProductId].Sku, products[l.ProductId].Name, products[l.ProductId].Unit,
                l.Quantity, l.UnitCost, l.ReceivedQuantity)).ToList())).ToList();
    }
}
