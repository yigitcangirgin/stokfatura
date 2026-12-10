using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
using StokFatura.Api.Data;

namespace StokFatura.Api.Features.Invoicing;

[ApiController]
[Route("api/invoices")]
[Authorize]
public class InvoicesController(AppDbContext db, InvoiceService invoices) : ControllerBase
{
    private const string Sellers = "Admin,Sales";

    [HttpGet]
    public Task<PagedResult<InvoiceDto>> List(InvoiceStatus? status, int? customerId, [FromQuery] PageQuery query)
    {
        var list = db.Invoices.AsNoTracking().Include(i => i.Lines).AsQueryable();
        if (status is not null)
        {
            list = list.Where(i => i.Status == status);
        }
        if (customerId is not null)
        {
            list = list.Where(i => i.CustomerId == customerId);
        }
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            list = list.Where(i => i.Number.Contains(query.Search.Trim()));
        }
        return query.ToPageAsync(list.OrderByDescending(i => i.Id), InvoiceDto.From);
    }

    [HttpGet("{id:int}")]
    public async Task<InvoiceDto> Get(int id) => InvoiceDto.From(await invoices.FindAsync(id));

    [HttpPost]
    [Authorize(Roles = Sellers)]
    public async Task<ActionResult<InvoiceDto>> Create(CreateInvoiceRequest request)
    {
        var invoice = await invoices.CreateAsync(request, User.GetUserId());
        return Created($"/api/invoices/{invoice.Id}", InvoiceDto.From(invoice));
    }
}
