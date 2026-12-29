using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace StokFatura.Api.Features.Auth;

/// <summary>Slows down password guessing: 20 login attempts per minute from one address.</summary>
public class LoginLimit : IRateLimiterPolicy<string>
{
    public Func<OnRejectedContext, CancellationToken, ValueTask>? OnRejected => null;

    public RateLimitPartition<string> GetPartition(HttpContext context) =>
        // Only requests made inside the process, as in tests, have no address.
        context.Connection.RemoteIpAddress is not { } address
            ? RateLimitPartition.GetNoLimiter("in-process")
            : RateLimitPartition.GetFixedWindowLimiter(address.ToString(), _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 20,
                Window = TimeSpan.FromMinutes(1)
            });
}
