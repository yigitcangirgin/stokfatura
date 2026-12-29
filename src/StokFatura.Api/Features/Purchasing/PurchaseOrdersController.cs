using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
using StokFatura.Api.Data;
using StokFatura.Domain.Purchasing;

namespace StokFatura.Api.Features.Purchasing;

[ApiController]
[Route("api/purchase-orders")]
[Authorize]
public class PurchaseOrdersController(AppDbContext db, PurchaseService purchases) : ControllerBase
{
    private const string Buyers = "Admin,Purchasing";
    private const string Approvers = "Admin,Approver";

    [HttpGet]
    public async Task<PagedResult<PurchaseOrderDto>> List([FromQuery] PurchaseStatus[]? status, [FromQuery] PageQuery query)
    {
        var orders = db.PurchaseOrders.AsNoTracking().Include(o => o.Lines).AsQueryable();
        if (status is { Length: > 0 })
        {
            orders = orders.Where(o => status.Contains(o.Status));
        }
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim();
            var number = int.TryParse(term.TrimStart('#'), out var id) ? id : 0;
            orders = orders.Where(o => o.Id == number || db.Suppliers.Any(s => s.Id == o.SupplierId && s.Title.Contains(term)));
        }
        var page = await query.ToPageAsync(orders.OrderByDescending(o => o.Id), o => o);
        return new PagedResult<PurchaseOrderDto>(
            await PurchaseOrderDto.FromAsync(db, page.Items), page.Page, page.PageSize, page.TotalCount);
    }

    [HttpGet("{id:int}")]
    public async Task<PurchaseOrderDto> Get(int id) => await DtoAsync(await purchases.FindAsync(id));

    [HttpPost]
    [Authorize(Roles = Buyers)]
    public async Task<ActionResult<PurchaseOrderDto>> Create(SavePurchaseOrderRequest request)
    {
        var order = await purchases.CreateAsync(request, User.GetUserId());
        return Created($"/api/purchase-orders/{order.Id}", await DtoAsync(order));
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Update(int id, SavePurchaseOrderRequest request) =>
        await DtoAsync(await purchases.UpdateAsync(id, request, User.GetUserId()));

    [HttpPost("{id:int}/submit")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Submit(int id) => await DtoAsync(await purchases.SubmitAsync(id));

    [HttpPost("{id:int}/approve")]
    [Authorize(Roles = Approvers)]
    public async Task<PurchaseOrderDto> Approve(int id, [FromQuery] byte[]? version) =>
        await DtoAsync(await purchases.DecideAsync(id, true, User.GetUserId(), version));

    [HttpPost("{id:int}/reject")]
    [Authorize(Roles = Approvers)]
    public async Task<PurchaseOrderDto> Reject(int id, [FromQuery] byte[]? version) =>
        await DtoAsync(await purchases.DecideAsync(id, false, User.GetUserId(), version));

    [HttpPost("{id:int}/reopen")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Reopen(int id) =>
        await DtoAsync(await purchases.ReopenAsync(id, User.GetUserId()));

    [HttpPost("{id:int}/order")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Order(int id) =>
        await DtoAsync(await purchases.MoveAsync(id, PurchaseStatus.Ordered));

    [HttpPost("{id:int}/receipts")]
    [Authorize(Roles = "Admin,Warehouse")]
    public async Task<PurchaseOrderDto> Receive(int id, ReceiptRequest request) =>
        await DtoAsync(await purchases.ReceiveAsync(id, request, User.GetUserId()));

    [HttpPost("{id:int}/close")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Close(int id) =>
        await DtoAsync(await purchases.MoveAsync(id, PurchaseStatus.Closed));

    [HttpPost("{id:int}/cancel")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Cancel(int id) => await DtoAsync(await purchases.CancelAsync(id));

    private async Task<PurchaseOrderDto> DtoAsync(PurchaseOrder order) => (await PurchaseOrderDto.FromAsync(db, [order]))[0];
}
