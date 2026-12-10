using System.Security.Claims;

namespace StokFatura.Api.Common;

public static class ClaimsPrincipalExtensions
{
    public static int GetUserId(this ClaimsPrincipal user) =>
        int.Parse(user.FindFirst("sub")?.Value ?? throw new InvalidOperationException("Missing sub claim."));
}
