using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using StokFatura.Api.Common;
using StokFatura.Api.Data;

namespace StokFatura.Api.Features.Invoicing;

[ApiController]
[Route("api/invoices")]
[Authorize]
public class InvoicesController(AppDbContext db, InvoiceService invoices, IOptions<CompanyOptions> company) : ControllerBase
{
    private const string Sellers = "Admin,Sales";

    [HttpGet]
    public async Task<PagedResult<InvoiceDto>> List(InvoiceStatus? status, int? customerId, [FromQuery] PageQuery query)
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
        var page = await query.ToPageAsync(list.OrderByDescending(i => i.Id), i => i);
        var customerIds = page.Items.Select(i => i.CustomerId).Distinct().ToList();
        var titles = await db.Customers.Where(c => customerIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Title);
        return new PagedResult<InvoiceDto>(
            page.Items.Select(i => InvoiceDto.From(i, titles[i.CustomerId])).ToList(), page.Page, page.PageSize, page.TotalCount);
    }

    [HttpGet("{id:int}")]
    public async Task<InvoiceDto> Get(int id) => await DtoAsync(await invoices.FindAsync(id));

    [HttpPost]
    [Authorize(Roles = Sellers)]
    public async Task<ActionResult<InvoiceDto>> Create(
        CreateInvoiceRequest request,
        [FromHeader(Name = "Idempotency-Key"), MaxLength(100)] string? idempotencyKey)
    {
        if (string.IsNullOrWhiteSpace(idempotencyKey))
        {
            var invoice = await invoices.CreateAsync(request, User.GetUserId());
            return Created($"/api/invoices/{invoice.Id}", await DtoAsync(invoice));
        }

        var (result, replayed) = await invoices.CreateAsync(request, User.GetUserId(), idempotencyKey.Trim());
        var dto = await DtoAsync(result);
        return replayed ? Ok(dto) : Created($"/api/invoices/{result.Id}", dto);
    }

    [HttpGet("{id:int}/ubl")]
    public async Task<IActionResult> Ubl(int id)
    {
        var (invoice, customer) = await LoadForDocumentAsync(id);
        var xml = UblWriter.Write(invoice, customer, company.Value);
        return File(System.Text.Encoding.UTF8.GetBytes(xml.Declaration + Environment.NewLine + xml), "application/xml",
            $"{invoice.Number}.xml");
    }

    [HttpGet("{id:int}/pdf")]
    public async Task<IActionResult> Pdf(int id)
    {
        var (invoice, customer) = await LoadForDocumentAsync(id);
        return File(InvoicePdf.Render(invoice, customer, company.Value), "application/pdf", $"{invoice.Number}.pdf");
    }

    private async Task<(Invoice, Parties.Customer)> LoadForDocumentAsync(int id)
    {
        var invoice = await invoices.FindAsync(id);
        var customer = await db.Customers.AsNoTracking().SingleAsync(c => c.Id == invoice.CustomerId);
        return (invoice, customer);
    }

    [HttpPost("{id:int}/cancel")]
    [Authorize(Roles = Sellers)]
    public async Task<InvoiceDto> Cancel(int id) => await DtoAsync(await invoices.CancelAsync(id, User.GetUserId()));

    private async Task<InvoiceDto> DtoAsync(Invoice invoice) => InvoiceDto.From(
        invoice, await db.Customers.Where(c => c.Id == invoice.CustomerId).Select(c => c.Title).SingleAsync());
}
