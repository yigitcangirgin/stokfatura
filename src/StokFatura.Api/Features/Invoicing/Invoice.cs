using StokFatura.Api.Features.Products;

namespace StokFatura.Api.Features.Invoicing;

public enum InvoiceStatus
{
    Issued,
    Cancelled
}

public class Invoice
{
    public int Id { get; set; }
    public string Number { get; set; } = "";
    public int CustomerId { get; set; }
    /// <summary>The customer as it was when the invoice was issued. Later changes to the customer do not reach it.</summary>
    public string CustomerTitle { get; set; } = "";
    public string CustomerTaxNumber { get; set; } = "";
    public string CustomerAddress { get; set; } = "";
    public DateTimeOffset IssuedAt { get; set; }
    public InvoiceStatus Status { get; set; }
    public DateTimeOffset? CancelledAt { get; set; }
    public int CreatedByUserId { get; set; }
    public decimal NetTotal { get; set; }
    public decimal VatTotal { get; set; }
    public decimal GrandTotal { get; set; }
    public List<InvoiceLine> Lines { get; set; } = [];
}

public class InvoiceLine
{
    public int Id { get; set; }
    public int InvoiceId { get; set; }
    public int ProductId { get; set; }
    public string Description { get; set; } = "";
    public Unit Unit { get; set; }
    public decimal Quantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal DiscountPercent { get; set; }
    public int VatRate { get; set; }
    public decimal NetAmount { get; set; }
    public decimal VatAmount { get; set; }
}

public class InvoiceSequence
{
    public int Year { get; set; }
    public int LastNumber { get; set; }
}
