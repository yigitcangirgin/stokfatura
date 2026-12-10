using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Features.Parties;
using StokFatura.Api.Features.Products;
using StokFatura.Api.Features.Purchasing;
using StokFatura.Api.Features.Stock;
using StokFatura.Api.Features.Users;

namespace StokFatura.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Supplier> Suppliers => Set<Supplier>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<StockBalance> StockBalances => Set<StockBalance>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();
    public DbSet<PurchaseOrder> PurchaseOrders => Set<PurchaseOrder>();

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
        b.Entity<Product>(e =>
        {
            e.Property(p => p.Sku).HasMaxLength(40);
            e.HasIndex(p => p.Sku).IsUnique();
            e.Property(p => p.Name).HasMaxLength(200);
            e.Property(p => p.Unit).HasConversion<string>().HasMaxLength(10);
            e.Property(p => p.SalesPrice).HasPrecision(18, 2);
            e.Property(p => p.CriticalStockLevel).HasPrecision(18, 3);
            e.ToTable(t => t.HasCheckConstraint("CK_Products_VatRate", "[VatRate] IN (1, 10, 20)"));
        });
        b.Entity<StockBalance>(e =>
        {
            e.HasKey(x => x.ProductId);
            e.HasOne(x => x.Product).WithOne().HasForeignKey<StockBalance>(x => x.ProductId);
            e.Property(x => x.Quantity).HasPrecision(18, 3);
            e.ToTable(t => t.HasCheckConstraint("CK_StockBalances_Quantity", "[Quantity] >= 0"));
        });
        b.Entity<StockMovement>(e =>
        {
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(30);
            e.Property(x => x.Quantity).HasPrecision(18, 3);
            e.Property(x => x.SourceType).HasMaxLength(30);
            e.Property(x => x.Reason).HasMaxLength(200);
            e.HasOne<Product>().WithMany().HasForeignKey(x => x.ProductId);
            e.HasIndex(x => new { x.ProductId, x.Id });
        });
        b.Entity<PurchaseOrder>(e =>
        {
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Total).HasPrecision(18, 2);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<Supplier>().WithMany().HasForeignKey(x => x.SupplierId);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Lines).WithOne().HasForeignKey(x => x.PurchaseOrderId);
            e.HasIndex(x => x.Status);
        });
        b.Entity<PurchaseOrderLine>(e =>
        {
            e.Property(x => x.Quantity).HasPrecision(18, 3);
            e.Property(x => x.UnitCost).HasPrecision(18, 2);
            e.Property(x => x.ReceivedQuantity).HasPrecision(18, 3);
            e.HasOne<Product>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
            e.ToTable(t => t.HasCheckConstraint("CK_PurchaseOrderLines_Received", "[ReceivedQuantity] >= 0 AND [ReceivedQuantity] <= [Quantity]"));
        });
        ConfigureParty<Supplier>(b);
        ConfigureParty<Customer>(b);
    }

    private static void ConfigureParty<T>(ModelBuilder b) where T : class, IParty
    {
        b.Entity<T>(e =>
        {
            e.Property(p => p.Title).HasMaxLength(200);
            e.Property(p => p.TaxNumber).HasMaxLength(11);
            e.HasIndex(p => p.TaxNumber).IsUnique();
            e.Property(p => p.Address).HasMaxLength(500);
            e.Property(p => p.Email).HasMaxLength(200);
        });
    }
}
