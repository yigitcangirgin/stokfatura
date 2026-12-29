using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using StokFatura.Api.Common;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Users;

namespace StokFatura.Api.Features.Invoicing;

[ApiController]
[Route("api/invoices")]
[Authorize]
public class InvoicesController(
    AppDbContext db, InvoiceService invoices, IOptions<CompanyOptions> company, IOptions<InvoicingOptions> invoicing) : ControllerBase
{
    private const string Sellers = "Admin,Sales";

    private decimal MaxDiscountPercent =>
        User.IsInRole(nameof(Role.Admin)) ? 100m : invoicing.Value.MaxSalesDiscountPercent;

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
            var term = query.Search.Trim();
            list = list.Where(i => i.Number.Contains(term) || i.CustomerTitle.Contains(term));
        }
        var page = await query.ToPageAsync(list.OrderByDescending(i => i.Id), i => i);
        return new PagedResult<InvoiceDto>(
            page.Items.Select(InvoiceDto.From).ToList(), page.Page, page.PageSize, page.TotalCount);
    }

    [HttpGet("{id:int}")]
    public async Task<InvoiceDto> Get(int id) => InvoiceDto.From(await invoices.FindAsync(id));

    [HttpGet("discount-limit")]
    [Authorize(Roles = Sellers)]
    public DiscountLimitDto DiscountLimit() => new(MaxDiscountPercent);

    [HttpPost]
    [Authorize(Roles = Sellers)]
    public async Task<ActionResult<InvoiceDto>> Create(
        CreateInvoiceRequest request,
        [FromHeader(Name = "Idempotency-Key"), MaxLength(100)] string? idempotencyKey)
    {
        if (string.IsNullOrWhiteSpace(idempotencyKey))
        {
            var invoice = await invoices.CreateAsync(request, User.GetUserId(), MaxDiscountPercent);
            return Created($"/api/invoices/{invoice.Id}", InvoiceDto.From(invoice));
        }

        var (result, replayed) = await invoices.CreateAsync(
            request, User.GetUserId(), MaxDiscountPercent, idempotencyKey.Trim());
        var dto = InvoiceDto.From(result);
        return replayed ? Ok(dto) : Created($"/api/invoices/{result.Id}", dto);
    }

    // Both documents carry the customer's tax or identity number, which only these roles may read.
    [HttpGet("{id:int}/ubl")]
    [Authorize(Roles = Sellers)]
    public async Task<IActionResult> Ubl(int id)
    {
        var invoice = await invoices.FindAsync(id);
        var xml = UblWriter.Write(invoice, company.Value);
        return File(System.Text.Encoding.UTF8.GetBytes(xml.Declaration + Environment.NewLine + xml), "application/xml",
            $"{invoice.Number}.xml");
    }

    [HttpGet("{id:int}/pdf")]
    [Authorize(Roles = Sellers)]
    public async Task<IActionResult> Pdf(int id)
    {
        var invoice = await invoices.FindAsync(id);
        return File(InvoicePdf.Render(invoice, company.Value), "application/pdf", $"{invoice.Number}.pdf");
    }

    [HttpPost("{id:int}/cancel")]
    [Authorize(Roles = Sellers)]
    public async Task<InvoiceDto> Cancel(int id) => InvoiceDto.From(await invoices.CancelAsync(id, User.GetUserId()));
}
