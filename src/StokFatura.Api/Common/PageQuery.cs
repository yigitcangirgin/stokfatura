using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;

namespace StokFatura.Api.Common;

public class PageQuery
{
    [Range(1, int.MaxValue)]
    public int Page { get; set; } = 1;

    [Range(1, 100)]
    public int PageSize { get; set; } = 20;

    [MaxLength(100)]
    public string? Search { get; set; }

    public async Task<PagedResult<TOut>> ToPageAsync<TIn, TOut>(IQueryable<TIn> query, Func<TIn, TOut> map)
    {
        var total = await query.CountAsync();
        var items = await query.Skip((Page - 1) * PageSize).Take(PageSize).ToListAsync();
        return new PagedResult<TOut>(items.Select(map).ToList(), Page, PageSize, total);
    }
}
