using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

/// <summary>Has its own database, because it closes every other administrator.</summary>
public class LastAdminTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Two_administrators_cannot_remove_each_other_at_the_same_time(bool deactivate)
    {
        for (var round = 0; round < 8; round++)
        {
            await ReopenFirstAdminAsync();
            var first = await factory.ClientAsAsync(Role.Admin);
            var second = await factory.ClientAsAsync(Role.Admin);
            var ids = await AdminIdsAsync();
            foreach (var other in ids[..^2])
            {
                (await first.PostAsync($"/api/users/{other}/deactivate", null)).EnsureSuccessStatusCode();
            }

            await Task.WhenAll(RemoveAsync(first, ids[^1]), RemoveAsync(second, ids[^2]));

            Assert.Single(await AdminIdsAsync());
        }

        Task<HttpResponseMessage> RemoveAsync(HttpClient client, int id) => deactivate
            ? client.PostAsync($"/api/users/{id}/deactivate", null)
            : client.PutAsJsonAsync($"/api/users/{id}", new { fullName = "Test User", roles = new[] { Role.Sales.ToString() } });
    }

    private async Task<int[]> AdminIdsAsync()
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
            .Where(u => u.IsActive && u.Roles.Any(r => r.Role == Role.Admin)).OrderBy(u => u.Id).Select(u => u.Id).ToArrayAsync();
    }

    private async Task ReopenFirstAdminAsync()
    {
        using var scope = factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
            .Where(u => u.Email == ApiFactory.AdminEmail).ExecuteUpdateAsync(s => s.SetProperty(u => u.IsActive, true));
    }
}
