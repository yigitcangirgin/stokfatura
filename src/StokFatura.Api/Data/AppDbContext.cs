using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using StokFatura.Api.Common;
using StokFatura.Api.Features.Audit;
using StokFatura.Api.Features.Invoicing;
using StokFatura.Api.Features.Parties;
using StokFatura.Api.Features.Products;
using StokFatura.Api.Features.Purchasing;
using StokFatura.Api.Features.Stock;
using StokFatura.Api.Features.Users;

namespace StokFatura.Api.Data;

public class AppDbContext(
    DbContextOptions<AppDbContext> options,
    ICurrentUser? currentUser = null,
    TimeProvider? clock = null) : DbContext(options)
{
    private static readonly HashSet<Type> AuditedTypes =
        [
            typeof(Product), typeof(Supplier), typeof(Customer), typeof(PurchaseOrder), typeof(PurchaseOrderLine),
            typeof(Invoice), typeof(User)
        ];

    private static readonly HashSet<string> HiddenProperties =
        [nameof(User.PasswordHash), nameof(User.SessionVersion), nameof(PurchaseOrder.RowVersion)];

    private static readonly JsonSerializerOptions AuditJson = new() { Converters = { new JsonStringEnumConverter() } };

    public DbSet<User> Users => Set<User>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Supplier> Suppliers => Set<Supplier>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<StockBalance> StockBalances => Set<StockBalance>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();
    public DbSet<PurchaseOrder> PurchaseOrders => Set<PurchaseOrder>();
    public DbSet<Invoice> Invoices => Set<Invoice>();
    public DbSet<InvoiceSequence> InvoiceSequences => Set<InvoiceSequence>();
    public DbSet<IdempotencyKey> IdempotencyKeys => Set<IdempotencyKey>();
    public DbSet<AuditEntry> AuditEntries => Set<AuditEntry>();

    public void AddAudit(string entityType, object entityId, string action, Dictionary<string, object?> changes) =>
        AuditEntries.Add(NewAudit(entityType, entityId.ToString()!, action, changes));

    /// <summary>
    /// Makes the next save fail with 409 when the row is no longer the one the client saw. A client that sends no
    /// version is only protected against changes during its own request.
    /// </summary>
    public void ExpectVersion(object entity, byte[]? version)
    {
        if (version is not null)
        {
            Entry(entity).Property(nameof(PurchaseOrder.RowVersion)).OriginalValue = version;
        }
    }

    /// <summary>Ends the open sessions of the user. The audit log says that the password changed, not to what.</summary>
    public void SetPassword(User user, string hash)
    {
        user.PasswordHash = hash;
        user.SessionVersion++;
        AddAudit(nameof(User), user.Id, "Updated", new() { ["Password"] = "changed" });
    }

    public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        ChangeTracker.DetectChanges();
        var tracked = ChangeTracker.Entries()
            .Where(e => AuditedTypes.Contains(e.Entity.GetType())
                && e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .Select(e => (Entry: e, Action: e.State.ToString(), Changes: Describe(e)))
            .Where(x => x.Action != nameof(EntityState.Modified) || x.Changes.Count > 0)
            .ToList();
        if (tracked.Count == 0)
        {
            return await base.SaveChangesAsync(cancellationToken);
        }

        var ownTransaction = Database.CurrentTransaction is null
            ? await Database.BeginTransactionAsync(cancellationToken)
            : null;
        try
        {
            var result = await base.SaveChangesAsync(cancellationToken);
            foreach (var (entry, action, changes) in tracked)
            {
                if (action == nameof(EntityState.Added))
                {
                    // Before the save, generated keys and the references to them were only placeholders.
                    foreach (var key in entry.Properties.Where(p => p.Metadata.IsKey() || p.Metadata.IsForeignKey()))
                    {
                        changes[key.Metadata.Name] = new { old = (object?)null, @new = key.CurrentValue };
                    }
                }
                var id = string.Join(",", entry.Metadata.FindPrimaryKey()!.Properties.Select(p => entry.Property(p.Name).CurrentValue));
                AuditEntries.Add(NewAudit(entry.Metadata.ClrType.Name, id, action switch
                {
                    nameof(EntityState.Added) => "Created",
                    nameof(EntityState.Modified) => "Updated",
                    _ => action
                }, changes));
            }
            await base.SaveChangesAsync(cancellationToken);
            if (ownTransaction is not null)
            {
                await ownTransaction.CommitAsync(cancellationToken);
            }
            return result;
        }
        finally
        {
            if (ownTransaction is not null)
            {
                await ownTransaction.DisposeAsync();
            }
        }
    }

    private AuditEntry NewAudit(string entityType, string entityId, string action, Dictionary<string, object?> changes) => new()
    {
        EntityType = entityType,
        EntityId = entityId,
        Action = action,
        Changes = JsonSerializer.Serialize(changes, AuditJson),
        UserId = currentUser?.UserId,
        Timestamp = (clock ?? TimeProvider.System).GetUtcNow()
    };

    private static Dictionary<string, object?> Describe(EntityEntry entry)
    {
        var changes = new Dictionary<string, object?>();
        foreach (var property in entry.Properties)
        {
            if (HiddenProperties.Contains(property.Metadata.Name))
            {
                continue;
            }
            switch (entry.State)
            {
                case EntityState.Added:
                    changes[property.Metadata.Name] = new { old = (object?)null, @new = property.CurrentValue };
                    break;
                case EntityState.Deleted:
                    changes[property.Metadata.Name] = new { old = property.OriginalValue, @new = (object?)null };
                    break;
                case EntityState.Modified when property.IsModified && !Equals(property.OriginalValue, property.CurrentValue):
                    changes[property.Metadata.Name] = new { old = property.OriginalValue, @new = property.CurrentValue };
                    break;
            }
        }
        if (entry.Entity is PurchaseOrderLine line && entry.State == EntityState.Modified && changes.Count > 0)
        {
            changes[nameof(PurchaseOrderLine.PurchaseOrderId)] = line.PurchaseOrderId;
        }
        return changes;
    }

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<User>(e =>
        {
            e.Property(u => u.Email).HasMaxLength(200);
            e.HasIndex(u => u.Email).IsUnique();
            e.Property(u => u.FullName).HasMaxLength(100);
            // Two changes at once must not both write the same next version.
            e.Property(u => u.SessionVersion).IsConcurrencyToken();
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
            e.Property(p => p.RowVersion).IsRowVersion();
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
        b.Entity<Invoice>(e =>
        {
            e.Property(x => x.Number).HasMaxLength(16);
            e.HasIndex(x => x.Number).IsUnique();
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.NetTotal).HasPrecision(18, 2);
            e.Property(x => x.VatTotal).HasPrecision(18, 2);
            e.Property(x => x.GrandTotal).HasPrecision(18, 2);
            e.Property(x => x.CustomerTitle).HasMaxLength(200);
            e.Property(x => x.CustomerTaxNumber).HasMaxLength(11);
            e.Property(x => x.CustomerAddress).HasMaxLength(500);
            e.HasOne<Customer>().WithMany().HasForeignKey(x => x.CustomerId);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedByUserId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Lines).WithOne().HasForeignKey(x => x.InvoiceId);
            e.HasIndex(x => x.IssuedAt);
        });
        b.Entity<InvoiceLine>(e =>
        {
            e.Property(x => x.Description).HasMaxLength(200);
            e.Property(x => x.Unit).HasConversion<string>().HasMaxLength(10);
            e.Property(x => x.Quantity).HasPrecision(18, 3);
            e.Property(x => x.UnitPrice).HasPrecision(18, 2);
            e.Property(x => x.DiscountPercent).HasPrecision(5, 2);
            e.Property(x => x.NetAmount).HasPrecision(18, 2);
            e.Property(x => x.VatAmount).HasPrecision(18, 2);
            e.HasOne<Product>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<AuditEntry>(e =>
        {
            e.Property(x => x.EntityType).HasMaxLength(40);
            e.Property(x => x.EntityId).HasMaxLength(40);
            e.Property(x => x.Action).HasMaxLength(10);
            e.HasIndex(x => new { x.EntityType, x.EntityId });
            e.HasIndex(x => x.Timestamp);
        });
        b.Entity<IdempotencyKey>(e =>
        {
            e.HasKey(x => new { x.UserId, x.Key });
            e.Property(x => x.Key).HasMaxLength(100);
            e.Property(x => x.RequestHash).HasMaxLength(64);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId);
        });
        b.Entity<InvoiceSequence>(e =>
        {
            e.HasKey(x => x.Year);
            e.Property(x => x.Year).ValueGeneratedNever();
        });
        ConfigureParty<Supplier>(b);
        ConfigureParty<Customer>(b);
    }

    private static void ConfigureParty<T>(ModelBuilder b) where T : class, IParty
    {
        b.Entity<T>(e =>
        {
            e.Property(x => x.RowVersion).IsRowVersion();
            e.Property(p => p.Title).HasMaxLength(200);
            e.Property(p => p.TaxNumber).HasMaxLength(11);
            e.HasIndex(p => p.TaxNumber).IsUnique();
            e.Property(p => p.Address).HasMaxLength(500);
            e.Property(p => p.Email).HasMaxLength(200);
        });
    }
}
