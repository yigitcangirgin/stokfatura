using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using StokFatura.Api.Features.Invoicing;
using StokFatura.Api.Features.Parties;
using StokFatura.Api.Features.Products;
using StokFatura.Api.Features.Purchasing;
using StokFatura.Api.Features.Users;
using StokFatura.Domain.Purchasing;

namespace StokFatura.Api.Data.Seed;

public class DemoSeeder(
    AppDbContext db,
    PurchaseService purchases,
    InvoiceService invoices,
    SettableTimeProvider clock,
    IPasswordHasher<User> hasher,
    ILogger<DemoSeeder> logger)
{
    public const string DemoPassword = "Demo-Passw0rd!";
    private static readonly TimeSpan Tr = TimeSpan.FromHours(3);

    public static void UseSettableClock(IServiceCollection services)
    {
        services.RemoveAll<TimeProvider>();
        services.AddSingleton(new SettableTimeProvider(new DateTimeOffset(2026, 9, 1, 9, 0, 0, Tr)));
        services.AddSingleton<TimeProvider>(sp => sp.GetRequiredService<SettableTimeProvider>());
        services.AddScoped<DemoSeeder>();
    }

    public async Task<bool> SeedAsync()
    {
        if (await db.Products.AnyAsync())
        {
            logger.LogInformation("Database already has products; demo data was not added.");
            return false;
        }

        At(2026, 9, 1, 9);
        var users = await SeedUsersAsync();
        var products = await SeedProductsAsync();
        var suppliers = await SeedPartiesAsync<Supplier>(
            ("Anadolu Kırtasiye Toptan A.Ş.", "4829157365", "Organize Sanayi Bölgesi 3. Cad. No:12 Manisa"),
            ("Ege Kağıt San. ve Tic. Ltd. Şti.", "6172049585", "Kemalpaşa Yolu No:88 Bornova / İzmir"),
            ("Başkent Ofis Teknolojileri A.Ş.", "7359182404", "Ostim OSB 1203. Sok. No:5 Yenimahalle / Ankara"),
            ("Marmara Toner ve Sarf Malz. Ltd. Şti.", "2946710834", "İkitelli OSB Mah. No:41 Başakşehir / İstanbul"));
        var customers = await SeedPartiesAsync<Customer>(
            ("Yunusemre Muhasebe Bürosu Ltd. Şti.", "5193827461", "Laleli Mah. 5501 Sok. No:3 Yunusemre / Manisa"),
            ("Spil Eğitim Kurumları A.Ş.", "8462153905", "Uncubozköy Mah. Atatürk Bulvarı No:70 Şehzadeler / Manisa"),
            ("Kordon Hukuk Danışmanlık Ltd. Şti.", "3617905244", "Atatürk Cad. No:150 Alsancak / İzmir"),
            ("Elif Demir", "28461937550", "Güzelyurt Mah. 18. Sok. No:7 Yunusemre / Manisa"),
            ("Murat Kaya", "53917284650", "Mimar Sinan Mah. 2. Cad. No:22 Bornova / İzmir"),
            ("Zeynep Arslan", "71628359450", "Kızılay Mah. Gazi Mustafa Kemal Blv. No:9 Çankaya / Ankara"));

        await SeedPurchasesAsync(users, products, suppliers);
        await SeedInvoicesAsync(users, products, customers);
        logger.LogInformation("Demo data added. Users sign in with password {Password}.", DemoPassword);
        return true;
    }

    private void At(int year, int month, int day, int hour, int minute = 0) =>
        clock.Now = new DateTimeOffset(year, month, day, hour, minute, 0, Tr);

    private async Task<Dictionary<Role, int>> SeedUsersAsync()
    {
        var accounts = new (Role Role, string Email, string Name)[]
        {
            (Role.Purchasing, "satinalma@ornek-toptan.example", "Ayşe Yıldız"),
            (Role.Approver, "onay@ornek-toptan.example", "Hakan Öztürk"),
            (Role.Warehouse, "depo@ornek-toptan.example", "Emre Çelik"),
            (Role.Sales, "satis@ornek-toptan.example", "Selin Aydın"),
            (Role.Admin, "yonetici@ornek-toptan.example", "Deniz Arslan")
        };
        foreach (var (role, email, name) in accounts)
        {
            var user = new User { Email = email, FullName = name, Roles = [new UserRole { Role = role }] };
            user.PasswordHash = hasher.HashPassword(user, DemoPassword);
            db.Users.Add(user);
        }
        await db.SaveChangesAsync();
        return await db.Users.Include(u => u.Roles).Where(u => u.Email.EndsWith("@ornek-toptan.example"))
            .ToDictionaryAsync(u => u.Roles.Single().Role, u => u.Id);
    }

    private async Task<List<Product>> SeedProductsAsync()
    {
        var products = new List<Product>
        {
            New("KAG-A4-500", "A4 Fotokopi Kağıdı 80 gr (500 yaprak)", Unit.Box, 20, 145m, 40),
            New("KAG-A3-500", "A3 Fotokopi Kağıdı 80 gr (500 yaprak)", Unit.Box, 20, 290m, 10),
            New("KLM-TKN-MV", "Tükenmez Kalem Mavi", Unit.Piece, 20, 12.50m, 100),
            New("KLM-KRS-HB", "Kurşun Kalem HB", Unit.Piece, 20, 7.90m, 100),
            New("SLG-BYZ", "Beyaz Silgi", Unit.Piece, 20, 6.50m, 50),
            New("ZMB-24-6", "Zımba Makinesi 24/6", Unit.Piece, 20, 185m, 10),
            New("ZMB-TEL-24", "Zımba Teli 24/6 (1000'li)", Unit.Box, 20, 24.90m, 30),
            New("KLS-GNS", "Geniş Klasör Plastik", Unit.Piece, 20, 59.90m, 30),
            New("YPN-NOT-75", "Yapışkanlı Not Kağıdı 75x75", Unit.Piece, 20, 22.50m, 40),
            New("TNR-85A", "Uyumlu Toner 85A", Unit.Piece, 20, 640m, 5),
            New("HSP-12H", "Masaüstü Hesap Makinesi 12 Hane", Unit.Piece, 20, 320m, 25),
            New("KTP-MUH-01", "Kitap: Uygulamalı Ön Muhasebe", Unit.Piece, 10, 210m, 5),
            New("AJN-2027", "2027 Ajandası", Unit.Piece, 10, 175m, 10),
            New("DRG-OFS-12", "Ofis Yönetimi Dergisi (aylık)", Unit.Piece, 1, 85m, 0),
            New("ETK-A4-21", "A4 Etiket Kağıdı 21'li (100 yaprak)", Unit.Box, 20, 395m, 5)
        };
        db.Products.AddRange(products);
        db.StockBalances.AddRange(products.Select(p => new Features.Stock.StockBalance { Product = p }));
        await db.SaveChangesAsync();
        return products;

        static Product New(string sku, string name, Unit unit, int vat, decimal price, decimal critical) => new()
        {
            Sku = sku,
            Name = name,
            Unit = unit,
            VatRate = vat,
            SalesPrice = price,
            CriticalStockLevel = critical
        };
    }

    private async Task<List<T>> SeedPartiesAsync<T>(params (string Title, string TaxNumber, string Address)[] rows)
        where T : class, IParty, new()
    {
        var parties = rows.Select(r => new T { Title = r.Title, TaxNumber = r.TaxNumber, Address = r.Address }).ToList();
        db.Set<T>().AddRange(parties);
        await db.SaveChangesAsync();
        return parties;
    }

    private async Task SeedPurchasesAsync(Dictionary<Role, int> users, List<Product> products, List<Supplier> suppliers)
    {
        // (date, supplier, lines as (product index, quantity, unit cost), how far the order goes)
        var plans = new (DateOnly Date, int Supplier, (int P, decimal Q, decimal C)[] Lines, string Until)[]
        {
            (new(2026, 9, 2), 0, [(0, 400, 98m), (2, 1500, 6.20m), (3, 1200, 3.80m), (4, 600, 2.90m)], "received"),
            (new(2026, 9, 4), 1, [(1, 200, 205m), (8, 400, 11.40m), (14, 200, 270m)], "received"),
            (new(2026, 9, 9), 2, [(5, 150, 118m), (6, 300, 13.50m), (7, 250, 34m), (10, 150, 215m), (11, 150, 150m), (12, 150, 118m), (13, 150, 60m)], "received"),
            (new(2026, 9, 16), 3, [(9, 120, 455m)], "received"),
            (new(2026, 10, 20), 0, [(0, 300, 101m), (2, 1000, 6.40m)], "partial"),
            (new(2026, 11, 18), 3, [(9, 150, 460m)], "pending")
        };

        foreach (var plan in plans)
        {
            At(plan.Date.Year, plan.Date.Month, plan.Date.Day, 10);
            var request = new SavePurchaseOrderRequest(suppliers[plan.Supplier].Id,
                plan.Lines.Select(l => new PurchaseLineRequest(products[l.P].Id, l.Q, l.C)).ToArray());
            var order = await purchases.CreateAsync(request, users[Role.Purchasing]);
            order = await purchases.SubmitAsync(order.Id);
            if (plan.Until == "pending")
            {
                continue;
            }
            if (order.Status == PurchaseStatus.PendingApproval)
            {
                At(plan.Date.Year, plan.Date.Month, plan.Date.Day, 14);
                await purchases.DecideAsync(order.Id, true, users[Role.Approver]);
            }
            await purchases.MoveAsync(order.Id, PurchaseStatus.Ordered);

            var arrival = plan.Date.AddDays(3);
            At(arrival.Year, arrival.Month, arrival.Day, 11);
            var receipt = plan.Until == "partial"
                ? plan.Lines.Take(1).Select(l => new ReceiptLineRequest(products[l.P].Id, l.Q / 2))
                : plan.Lines.Select(l => new ReceiptLineRequest(products[l.P].Id, l.Q));
            await purchases.ReceiveAsync(order.Id, new ReceiptRequest(receipt.ToArray()), users[Role.Warehouse]);
        }
    }

    private async Task SeedInvoicesAsync(Dictionary<Role, int> users, List<Product> products, List<Customer> customers)
    {
        var random = new Random(2026);
        var day = new DateOnly(2026, 9, 7);
        for (var n = 1; n <= 25; n++)
        {
            At(day.Year, day.Month, day.Day, 9 + random.Next(8), random.Next(60));
            var customer = customers[random.Next(customers.Count)];
            var business = customer.TaxNumber.Length == 10;
            var lines = products
                .OrderBy(_ => random.Next())
                .Take(1 + random.Next(4))
                .Select(p => new InvoiceLineRequest(
                    p.Id,
                    business ? 5 + random.Next(40) : 1 + random.Next(4),
                    DiscountPercent: business && random.Next(3) == 0 ? 5m : 0m))
                .ToArray();
            var invoice = await invoices.CreateAsync(new CreateInvoiceRequest(customer.Id, lines), users[Role.Sales], maxDiscountPercent: 5m);

            if (n is 6 or 17)
            {
                clock.Now = clock.Now.AddHours(2);
                await invoices.CancelAsync(invoice.Id, users[Role.Sales]);
            }
            db.ChangeTracker.Clear();
            day = day.AddDays(n % 3 == 0 ? 4 : 3);
        }
    }
}
