namespace StokFatura.Api.Features.Invoicing;

public class IdempotencyKey
{
    public int UserId { get; set; }
    public string Key { get; set; } = "";
    public string RequestHash { get; set; } = "";
    public int? InvoiceId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
