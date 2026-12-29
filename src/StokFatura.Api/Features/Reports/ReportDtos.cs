using StokFatura.Domain.Invoicing;

namespace StokFatura.Api.Features.Reports;

public record SalesReport(int InvoiceCount, decimal Net, decimal Vat, decimal Grand, List<VatBreakdown> ByRate);

public record SupplierPurchaseRow(int SupplierId, string Title, int OrderCount, decimal Total);

public enum SalesGroup { Day, Product, Customer }

/// <summary>Net sales of one day, product or customer. The key is a date (yyyy-MM-dd) or an id.</summary>
public record SalesGroupRow(string Key, string Label, int InvoiceCount, decimal Net);
