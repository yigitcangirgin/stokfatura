using System.ComponentModel.DataAnnotations;
using StokFatura.Api.Common;
using StokFatura.Api.Features.Products;
using StokFatura.Domain.Invoicing;

namespace StokFatura.Api.Features.Invoicing;

public record InvoiceLineRequest(
    int ProductId,
    [DecimalRange("0.001", "999999999")] decimal Quantity,
    [DecimalRange("0", "999999999")] decimal? UnitPrice = null,
    [DecimalRange("0", "100")] decimal DiscountPercent = 0);

public record CreateInvoiceRequest(int CustomerId, [Required, MinLength(1)] InvoiceLineRequest[] Lines);

public record InvoiceLineDto(
    int ProductId, string Description, Unit Unit, decimal Quantity, decimal UnitPrice, decimal DiscountPercent,
    int VatRate, decimal NetAmount, decimal VatAmount);

public record InvoiceDto(
    int Id, string Number, int CustomerId, string CustomerTitle, DateTimeOffset IssuedAt, InvoiceStatus Status, DateTimeOffset? CancelledAt,
    decimal NetTotal, decimal VatTotal, decimal GrandTotal, List<InvoiceLineDto> Lines, IReadOnlyList<VatBreakdown> VatBreakdown)
{
    public static InvoiceDto From(Invoice i, string customerTitle) => new(
        i.Id, i.Number, i.CustomerId, customerTitle, i.IssuedAt, i.Status, i.CancelledAt, i.NetTotal, i.VatTotal, i.GrandTotal,
        i.Lines.Select(l => new InvoiceLineDto(l.ProductId, l.Description, l.Unit, l.Quantity, l.UnitPrice,
            l.DiscountPercent, l.VatRate, l.NetAmount, l.VatAmount)).ToList(),
        VatCalculator.Totals(i.Lines.Select(l => (l.VatRate, new LineAmounts(l.NetAmount, l.VatAmount)))).ByRate);
}
