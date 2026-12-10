using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StokFatura.Api.Data;

namespace StokFatura.IntegrationTests;

public class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private const string LocalDb = @"Server=(localdb)\MSSQLLocalDB;Trusted_Connection=True;TrustServerCertificate=True";

    private readonly string _connectionString;

    static ApiFactory()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "StokFatura.sln")))
        {
            dir = dir.Parent;
        }
        if (dir is not null)
        {
            Environment.SetEnvironmentVariable(
                "ASPNETCORE_TEST_CONTENTROOT_STOKFATURA_API",
                Path.Combine(dir.FullName, "src", "StokFatura.Api"));
        }
    }

    public ApiFactory()
    {
        var baseConnection = Environment.GetEnvironmentVariable("STOKFATURA_TEST_SQL") ?? LocalDb;
        _connectionString = new SqlConnectionStringBuilder(baseConnection)
        {
            InitialCatalog = $"stokfatura_test_{Guid.NewGuid():N}"
        }.ConnectionString;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Default", _connectionString);
        builder.UseSetting("Jwt:Key", "test-signing-key-that-is-long-enough-1234567890");
        builder.UseSetting("Jwt:Issuer", "stokfatura-tests");
        builder.UseSetting("Jwt:Audience", "stokfatura-tests");
    }

    public async Task InitializeAsync()
    {
        using var scope = Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        using (var scope = Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureDeletedAsync();
        }
        await base.DisposeAsync();
    }
}
