namespace StokFatura.Api.Features.Invoicing;

public class InvoicingOptions
{
    /// <summary>The furthest below the list price a salesperson may sell. Administrators have no limit.</summary>
    public decimal MaxSalesDiscountPercent { get; set; } = 20m;
}
