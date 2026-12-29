using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
using StokFatura.Api.Data;

namespace StokFatura.Api.Features.Parties;

/// <summary>Some tax numbers are the identity numbers of people, so only the roles that work with a list can read it.</summary>
[ApiController]
public abstract class PartiesController<T>(AppDbContext db) : ControllerBase where T : class, IParty, new()
{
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
        return query.ToPageAsync(parties.OrderBy(p => p.Title).ThenBy(p => p.Id), p => PartyDto.From(p));
    }

    [HttpGet("{id:int}")]
    public async Task<PartyDto> Get(int id) => PartyDto.From(await Find(id));

    [HttpPost]
    public async Task<ActionResult<PartyDto>> Create(SavePartyRequest request)
    {
        var party = new T();
        await Apply(party, request);
        db.Set<T>().Add(party);
        await db.SaveChangesAsync();
        return Created($"{Request.Path}/{party.Id}", PartyDto.From(party));
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<PartyDto>> Update(int id, SavePartyRequest request)
    {
        var party = await Find(id);
        db.ExpectVersion(party, request.Version);
        await Apply(party, request);
        await db.SaveChangesAsync();
        return PartyDto.From(party);
    }

    [HttpPost("{id:int}/deactivate")]
    public Task<IActionResult> Deactivate(int id) => SetActive(id, false);

    [HttpPost("{id:int}/activate")]
    public Task<IActionResult> Activate(int id) => SetActive(id, true);

    private async Task<IActionResult> SetActive(int id, bool active)
    {
        var party = await Find(id);
        party.IsActive = active;
        await db.SaveChangesAsync();
        return NoContent();
    }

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
[Authorize(Roles = "Admin,Purchasing")]
public class SuppliersController(AppDbContext db) : PartiesController<Supplier>(db);

[Route("api/customers")]
[Authorize(Roles = "Admin,Sales")]
public class CustomersController(AppDbContext db) : PartiesController<Customer>(db);
