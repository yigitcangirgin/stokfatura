using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
using StokFatura.Api.Data;

namespace StokFatura.Api.Features.Stock;

[ApiController]
[Route("api/stock")]
[Authorize]
public class StockController(AppDbContext db, StockService stock) : ControllerBase
{
    [HttpGet]
    public Task<List<StockRowDto>> List(bool criticalOnly = false) => QueryAsync(db, criticalOnly);

    internal static async Task<List<StockRowDto>> QueryAsync(AppDbContext db, bool criticalOnly)
    {
        var balances = db.StockBalances.AsNoTracking();
        if (criticalOnly)
        {
            balances = balances.Where(b => b.Product.IsActive && b.Quantity < b.Product.CriticalStockLevel);
        }
        return await balances
            .OrderBy(b => b.Product.Sku)
            .Select(b => new StockRowDto(b.ProductId, b.Product.Sku, b.Product.Name, b.Quantity,
                b.Product.CriticalStockLevel, b.Product.IsActive && b.Quantity < b.Product.CriticalStockLevel,
                b.Product.IsActive))
            .ToListAsync();
    }

    [HttpGet("{productId:int}/movements")]
    public Task<PagedResult<StockMovementDto>> Movements(int productId, [FromQuery] PageQuery query) =>
        query.ToPageAsync(
            db.StockMovements.AsNoTracking().Where(m => m.ProductId == productId).OrderByDescending(m => m.Id),
            StockMovementDto.From);

    [HttpPost("adjustments")]
    [Authorize(Roles = "Admin,Warehouse")]
    public async Task<IActionResult> Adjust(AdjustStockRequest request)
    {
        if (request.Quantity == 0)
        {
            ModelState.AddModelError(nameof(request.Quantity), "Quantity cannot be zero.");
            return ValidationProblem();
        }

        var userId = User.GetUserId();
        var reason = request.Reason.Trim();
        if (request.Quantity > 0)
        {
            await stock.AddAsync(request.ProductId, request.Quantity, MovementType.Adjustment, userId, reason: reason);
        }
        else
        {
            await stock.RemoveAsync(request.ProductId, -request.Quantity, MovementType.Adjustment, userId, reason: reason);
        }

        var movement = await db.StockMovements.AsNoTracking()
            .Where(m => m.ProductId == request.ProductId).OrderByDescending(m => m.Id).FirstAsync();
        return Created($"/api/stock/{request.ProductId}/movements", StockMovementDto.From(movement));
    }
}
