using Microsoft.EntityFrameworkCore;

namespace StokFatura.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
}
