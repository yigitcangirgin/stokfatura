using System.Text;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using StokFatura.Api.Common;
using StokFatura.Api.Data;
using StokFatura.Api.Data.Seed;
using StokFatura.Api.Features.Auth;
using StokFatura.Api.Features.Invoicing;
using StokFatura.Api.Features.Purchasing;
using StokFatura.Api.Features.Stock;
using StokFatura.Api.Features.Users;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDbContext<AppDbContext>(o =>
    o.UseSqlServer(builder.Configuration.GetConnectionString("Default")));
builder.Services.AddHostedService<DatabaseInitializer>();
builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddOpenApi(o => o.AddDocumentTransformer<BearerSecurityTransformer>());
builder.Services.AddHealthChecks().AddCheck<DatabaseHealthCheck>("database");
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy<string, LoginLimit>(nameof(LoginLimit));
});

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddScoped<TokenService>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();
builder.Services.AddScoped<StockService>();
builder.Services.AddScoped<PurchaseService>();
builder.Services.AddScoped<InvoiceService>();
builder.Services.Configure<CompanyOptions>(builder.Configuration.GetSection("Company"));
QuestPDF.Settings.License = QuestPDF.Infrastructure.LicenseType.Community;
builder.Services.Configure<PurchasingOptions>(builder.Configuration.GetSection("Purchasing"));

builder.Services.AddOptions<InvoicingOptions>().Bind(builder.Configuration.GetSection("Invoicing"))
    .Validate(o => o.MaxSalesDiscountPercent is >= 0 and <= 100, "Invoicing:MaxSalesDiscountPercent must be from 0 to 100.")
    .ValidateOnStart();

builder.Services.AddOptions<JwtOptions>().Bind(builder.Configuration.GetSection("Jwt"))
    .Validate(o => Encoding.UTF8.GetByteCount(o.Key) >= 32, "Jwt:Key must be at least 32 bytes long.")
    .ValidateOnStart();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();
builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<IOptions<JwtOptions>>((o, jwtOptions) =>
    {
        var jwt = jwtOptions.Value;
        o.MapInboundClaims = false;
        o.TokenValidationParameters = new TokenValidationParameters
        {
            ValidIssuer = jwt.Issuer,
            ValidAudience = jwt.Audience,
            IssuerSigningKey = TokenService.SigningKey(jwt.Key),
            RoleClaimType = "role",
            NameClaimType = "sub"
        };
        o.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
                var active = int.TryParse(context.Principal?.FindFirst("sub")?.Value, out var userId)
                    && int.TryParse(context.Principal.FindFirst(TokenService.SessionVersionClaim)?.Value, out var version)
                    && await db.Users.AnyAsync(u => u.Id == userId && u.IsActive && u.SessionVersion == version);
                if (!active)
                {
                    context.Fail("The session has ended.");
                }
            }
        };
    });
builder.Services.AddAuthorization();

var seeding = args.Contains("seed");
if (seeding)
{
    DemoSeeder.UseSettableClock(builder.Services);
}

var app = builder.Build();

if (seeding)
{
    await new DatabaseInitializer(app.Services, app.Configuration).StartAsync(CancellationToken.None);
    using var scope = app.Services.CreateScope();
    await scope.ServiceProvider.GetRequiredService<DemoSeeder>().SeedAsync();
    return;
}

app.UseExceptionHandler();
app.UseStatusCodePages();
if (!app.Environment.IsDevelopment())
{
    // Only sent over HTTPS, and never for localhost.
    app.UseHsts();
}

app.MapOpenApi();
if (app.Environment.IsDevelopment())
{
    app.UseSwaggerUI(o => o.SwaggerEndpoint("/openapi/v1.json", "StokFatura"));
}

app.UseWebApp();

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHealthChecks("/health");
app.MapWebApp();

app.Run();

public partial class Program;
