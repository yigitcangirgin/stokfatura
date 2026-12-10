namespace StokFatura.Api.Features.Audit;

public class AuditEntry
{
    public long Id { get; set; }
    public string EntityType { get; set; } = "";
    public string EntityId { get; set; } = "";
    public string Action { get; set; } = "";
    public string Changes { get; set; } = "{}";
    public int? UserId { get; set; }
    public DateTimeOffset Timestamp { get; set; }
}

public record AuditEntryDto(
    long Id, string EntityType, string EntityId, string Action, string Changes, int? UserId, DateTimeOffset Timestamp)
{
    public static AuditEntryDto From(AuditEntry e) => new(e.Id, e.EntityType, e.EntityId, e.Action, e.Changes, e.UserId, e.Timestamp);
}
