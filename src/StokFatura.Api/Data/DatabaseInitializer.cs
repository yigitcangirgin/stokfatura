using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Features.Users;

namespace StokFatura.Api.Data;

public class DatabaseInitializer(IServiceProvider services, IConfiguration config) : IHostedService
{
    public async Task StartAsync(CancellationToken ct)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.MigrateAsync(ct);

        var email = config["Admin:Email"];
        var password = config["Admin:Password"];
        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password) || await db.Users.AnyAsync(ct))
        {
            return;
        }

        var admin = new User
        {
            Email = UserEmail.Normalize(email),
            FullName = "Administrator",
            Roles = [new UserRole { Role = Role.Admin }]
        };
        admin.PasswordHash = scope.ServiceProvider.GetRequiredService<IPasswordHasher<User>>().HashPassword(admin, password);
        db.Users.Add(admin);
        await db.SaveChangesAsync(ct);
    }

    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}
