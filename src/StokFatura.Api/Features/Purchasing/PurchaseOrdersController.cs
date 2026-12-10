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
    public Task<PagedResult<PurchaseOrderDto>> List(PurchaseStatus? status, [FromQuery] PageQuery query)
    {
        var orders = db.PurchaseOrders.AsNoTracking().Include(o => o.Lines).AsQueryable();
        if (status is not null)
        {
            orders = orders.Where(o => o.Status == status);
        }
        return query.ToPageAsync(orders.OrderByDescending(o => o.Id), PurchaseOrderDto.From);
    }

    [HttpGet("{id:int}")]
    public async Task<PurchaseOrderDto> Get(int id) => PurchaseOrderDto.From(await purchases.FindAsync(id));

    [HttpPost]
    [Authorize(Roles = Buyers)]
    public async Task<ActionResult<PurchaseOrderDto>> Create(SavePurchaseOrderRequest request)
    {
        var order = await purchases.CreateAsync(request, User.GetUserId());
        return Created($"/api/purchase-orders/{order.Id}", PurchaseOrderDto.From(order));
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Update(int id, SavePurchaseOrderRequest request) =>
        PurchaseOrderDto.From(await purchases.UpdateAsync(id, request, User.GetUserId()));

    [HttpPost("{id:int}/submit")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Submit(int id) => PurchaseOrderDto.From(await purchases.SubmitAsync(id));

    [HttpPost("{id:int}/approve")]
    [Authorize(Roles = Approvers)]
    public async Task<PurchaseOrderDto> Approve(int id) =>
        PurchaseOrderDto.From(await purchases.DecideAsync(id, true, User.GetUserId()));

    [HttpPost("{id:int}/reject")]
    [Authorize(Roles = Approvers)]
    public async Task<PurchaseOrderDto> Reject(int id) =>
        PurchaseOrderDto.From(await purchases.DecideAsync(id, false, User.GetUserId()));

    [HttpPost("{id:int}/reopen")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Reopen(int id) =>
        PurchaseOrderDto.From(await purchases.ReopenAsync(id, User.GetUserId()));

    [HttpPost("{id:int}/order")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Order(int id) =>
        PurchaseOrderDto.From(await purchases.MoveAsync(id, PurchaseStatus.Ordered));

    [HttpPost("{id:int}/receipts")]
    [Authorize(Roles = "Admin,Warehouse")]
    public async Task<PurchaseOrderDto> Receive(int id, ReceiptRequest request) =>
        PurchaseOrderDto.From(await purchases.ReceiveAsync(id, request, User.GetUserId()));

    [HttpPost("{id:int}/close")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Close(int id) =>
        PurchaseOrderDto.From(await purchases.MoveAsync(id, PurchaseStatus.Closed));

    [HttpPost("{id:int}/cancel")]
    [Authorize(Roles = Buyers)]
    public async Task<PurchaseOrderDto> Cancel(int id) => PurchaseOrderDto.From(await purchases.CancelAsync(id));
}
