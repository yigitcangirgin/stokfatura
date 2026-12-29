using System.Net;
using Microsoft.Extensions.DependencyInjection;
using StokFatura.Api.Data;

namespace StokFatura.IntegrationTests;

public class HealthTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Health_returns_ok()
    {
        var res = await factory.CreateClient().GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task Health_fails_without_the_database()
    {
        await using var broken = new ApiFactory();
        await broken.InitializeAsync();
        var client = broken.CreateClient();
        using var scope = broken.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureDeletedAsync();

        var res = await client.GetAsync("/health");

        Assert.Equal(HttpStatusCode.ServiceUnavailable, res.StatusCode);
    }
}
