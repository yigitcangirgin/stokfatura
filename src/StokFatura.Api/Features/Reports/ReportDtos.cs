using StokFatura.Domain.Invoicing;

namespace StokFatura.Api.Features.Reports;

public record SalesReport(int InvoiceCount, decimal Net, decimal Vat, decimal Grand, List<VatBreakdown> ByRate);

public record SupplierPurchaseRow(int SupplierId, string Title, int OrderCount, decimal Total);
