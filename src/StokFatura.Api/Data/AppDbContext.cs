using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Features.Users;

namespace StokFatura.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<User>(e =>
        {
            e.Property(u => u.Email).HasMaxLength(200);
            e.HasIndex(u => u.Email).IsUnique();
            e.Property(u => u.FullName).HasMaxLength(100);
            e.HasMany(u => u.Roles).WithOne().HasForeignKey(r => r.UserId);
        });
        b.Entity<UserRole>(e =>
        {
            e.HasKey(r => new { r.UserId, r.Role });
            e.Property(r => r.Role).HasConversion<string>().HasMaxLength(20);
        });
    }
}
