using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Stock;

namespace StokFatura.Api.Features.Products;

[ApiController]
[Route("api/products")]
[Authorize]
public class ProductsController(AppDbContext db) : ControllerBase
{
    private const string Writers = "Admin,Purchasing";

    [HttpGet]
    public Task<PagedResult<ProductDto>> List([FromQuery] PageQuery query)
    {
        var products = db.Products.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = query.Search.Trim();
            products = products.Where(p => p.Sku.Contains(term) || p.Name.Contains(term));
        }
        return query.ToPageAsync(products.OrderBy(p => p.Sku), ProductDto.From);
    }

    [HttpGet("{id:int}")]
    public async Task<ProductDto> Get(int id) => ProductDto.From(await Find(id));

    [HttpPost]
    [Authorize(Roles = Writers)]
    public async Task<ActionResult<ProductDto>> Create(SaveProductRequest request)
    {
        var product = new Product();
        await Apply(product, request);
        db.Products.Add(product);
        db.StockBalances.Add(new StockBalance { Product = product });
        await db.SaveChangesAsync();
        return Created($"/api/products/{product.Id}", ProductDto.From(product));
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = Writers)]
    public async Task<ProductDto> Update(int id, SaveProductRequest request)
    {
        var product = await Find(id);
        db.ExpectVersion(product, request.Version);
        await Apply(product, request);
        await db.SaveChangesAsync();
        return ProductDto.From(product);
    }

    [HttpPost("{id:int}/deactivate")]
    [Authorize(Roles = Writers)]
    public Task<IActionResult> Deactivate(int id) => SetActive(id, false);

    [HttpPost("{id:int}/activate")]
    [Authorize(Roles = Writers)]
    public Task<IActionResult> Activate(int id) => SetActive(id, true);

    private async Task<IActionResult> SetActive(int id, bool active)
    {
        var product = await Find(id);
        product.IsActive = active;
        await db.SaveChangesAsync();
        return NoContent();
    }

    private async Task<Product> Find(int id) =>
        await db.Products.FindAsync(id) ?? throw new NotFoundException($"Product {id} was not found.");

    private async Task Apply(Product product, SaveProductRequest request)
    {
        var sku = Product.NormalizeSku(request.Sku);
        if (await db.Products.AnyAsync(p => p.Sku == sku && p.Id != product.Id))
        {
            throw new ConflictException($"SKU '{sku}' is already in use.");
        }
        product.Sku = sku;
        product.Name = request.Name.Trim();
        product.Unit = request.Unit;
        product.VatRate = request.VatRate;
        product.SalesPrice = request.SalesPrice;
        product.CriticalStockLevel = request.CriticalStockLevel;
    }
}
