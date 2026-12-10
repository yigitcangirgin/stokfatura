using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Users;

namespace StokFatura.Api.Features.Parties;

[ApiController]
[Authorize]
public abstract class PartiesController<T>(AppDbContext db) : ControllerBase where T : class, IParty, new()
{
    protected abstract Role[] WriteRoles { get; }

    private string Name => typeof(T).Name;

    [HttpGet]
    public Task<PagedResult<PartyDto>> List([FromQuery] PageQuery query)
    {
        var parties = db.Set<T>().AsNoTracking();
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim();
            parties = parties.Where(p => p.Title.Contains(term) || p.TaxNumber.Contains(term));
        }
        return query.ToPageAsync(parties.OrderBy(p => p.Title), p => PartyDto.From(p));
    }

    [HttpGet("{id:int}")]
    public async Task<PartyDto> Get(int id) => PartyDto.From(await Find(id));

    [HttpPost]
    public async Task<ActionResult<PartyDto>> Create(SavePartyRequest request)
    {
        if (!CanWrite())
        {
            return Forbid();
        }
        var party = new T();
        await Apply(party, request);
        db.Set<T>().Add(party);
        await db.SaveChangesAsync();
        return Created($"{Request.Path}/{party.Id}", PartyDto.From(party));
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<PartyDto>> Update(int id, SavePartyRequest request)
    {
        if (!CanWrite())
        {
            return Forbid();
        }
        var party = await Find(id);
        await Apply(party, request);
        await db.SaveChangesAsync();
        return PartyDto.From(party);
    }

    [HttpPost("{id:int}/deactivate")]
    public async Task<IActionResult> Deactivate(int id)
    {
        if (!CanWrite())
        {
            return Forbid();
        }
        var party = await Find(id);
        party.IsActive = false;
        await db.SaveChangesAsync();
        return NoContent();
    }

    private bool CanWrite() => WriteRoles.Any(r => User.IsInRole(r.ToString()));

    private async Task<T> Find(int id) =>
        await db.Set<T>().FindAsync(id) ?? throw new NotFoundException($"{Name} {id} was not found.");

    private async Task Apply(T party, SavePartyRequest request)
    {
        var taxNumber = request.TaxNumber.Trim();
        if (await db.Set<T>().AnyAsync(p => p.TaxNumber == taxNumber && p.Id != party.Id))
        {
            throw new ConflictException($"A {Name.ToLowerInvariant()} with tax number {taxNumber} already exists.");
        }
        party.Title = request.Title.Trim();
        party.TaxNumber = taxNumber;
        party.Address = request.Address.Trim();
        party.Email = string.IsNullOrWhiteSpace(request.Email) ? null : request.Email.Trim();
    }
}

[Route("api/suppliers")]
public class SuppliersController(AppDbContext db) : PartiesController<Supplier>(db)
{
    protected override Role[] WriteRoles => [Role.Admin, Role.Purchasing];
}

[Route("api/customers")]
public class CustomersController(AppDbContext db) : PartiesController<Customer>(db)
{
    protected override Role[] WriteRoles => [Role.Admin, Role.Sales];
}
