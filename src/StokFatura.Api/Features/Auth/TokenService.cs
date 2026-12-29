using System.Security.Claims;
using System.Text;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using StokFatura.Api.Features.Users;

namespace StokFatura.Api.Features.Auth;

public class TokenService(IOptions<JwtOptions> options, TimeProvider clock)
{
    public const string SessionVersionClaim = "ver";

    public (string Token, DateTimeOffset ExpiresAt) Create(User user)
    {
        var jwt = options.Value;
        var expiresAt = clock.GetUtcNow().Add(jwt.Lifetime);
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new(SessionVersionClaim, user.SessionVersion.ToString())
        };
        claims.AddRange(user.Roles.Select(r => new Claim("role", r.Role.ToString())));

        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = jwt.Issuer,
            Audience = jwt.Audience,
            Subject = new ClaimsIdentity(claims),
            Expires = expiresAt.UtcDateTime,
            SigningCredentials = new SigningCredentials(SigningKey(jwt.Key), SecurityAlgorithms.HmacSha256)
        });
        return (token, expiresAt);
    }

    public static SymmetricSecurityKey SigningKey(string key) => new(Encoding.UTF8.GetBytes(key));
}
