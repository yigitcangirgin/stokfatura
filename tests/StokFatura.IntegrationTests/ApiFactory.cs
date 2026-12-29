using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Auth;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

public class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private const string LocalDb = @"Server=(localdb)\MSSQLLocalDB;Trusted_Connection=True;TrustServerCertificate=True";

    public const string AdminEmail = "admin@example.com";
    public const string AdminPassword = "Admin-Passw0rd!";

    public static readonly JsonSerializerOptions Json =
        new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };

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
        builder.UseSetting("Admin:Email", AdminEmail);
        builder.UseSetting("Admin:Password", AdminPassword);
    }

    public async Task<HttpClient> AdminClientAsync()
        => await LoginAsync(AdminEmail, AdminPassword);

    public async Task<HttpClient> ClientAsAsync(params Role[] roles)
    {
        var admin = await AdminClientAsync();
        var email = $"user-{Guid.NewGuid():N}@example.com";
        const string password = "Passw0rd!";
        var res = await admin.PostAsJsonAsync("/api/users", new { email, fullName = "Test User", password, roles });
        res.EnsureSuccessStatusCode();
        return await LoginAsync(email, password);
    }

    public async Task<HttpClient> LoginAsync(string email, string password)
    {
        var client = CreateClient();
        var res = await client.PostAsJsonAsync("/api/auth/login", new { email, password });
        res.EnsureSuccessStatusCode();
        var body = await res.Content.ReadFromJsonAsync<LoginResponse>(Json);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", body!.AccessToken);
        return client;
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
