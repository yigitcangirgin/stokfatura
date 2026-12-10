using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
using StokFatura.Api.Data;

namespace StokFatura.Api.Features.Audit;

[ApiController]
[Route("api/audit")]
[Authorize(Roles = "Admin")]
public class AuditController(AppDbContext db) : ControllerBase
{
    [HttpGet]
    public Task<PagedResult<AuditEntryDto>> List(
        string? entityType, string? entityId, DateTimeOffset? from, DateTimeOffset? to, [FromQuery] PageQuery query)
    {
        var entries = db.AuditEntries.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(entityType))
        {
            entries = entries.Where(e => e.EntityType == entityType);
        }
        if (!string.IsNullOrWhiteSpace(entityId))
        {
            entries = entries.Where(e => e.EntityId == entityId);
        }
        if (from is not null)
        {
            entries = entries.Where(e => e.Timestamp >= from);
        }
        if (to is not null)
        {
            entries = entries.Where(e => e.Timestamp <= to);
        }
        return query.ToPageAsync(entries.OrderByDescending(e => e.Id), AuditEntryDto.From);
    }
}
