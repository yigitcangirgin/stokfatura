using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Data;
using StokFatura.Api.Features.Users;

namespace StokFatura.Api.Features.Auth;

[ApiController]
[Route("api/auth")]
public class AuthController(AppDbContext db, IPasswordHasher<User> hasher, TokenService tokens) : ControllerBase
{
    // Checked when there is no such user, so that the response time does not tell which emails exist.
    private static readonly string NobodysHash = new PasswordHasher<User>().HashPassword(new User(), Guid.NewGuid().ToString());

    [HttpPost("login")]
    [EnableRateLimiting(nameof(LoginLimit))]
    public async Task<ActionResult<LoginResponse>> Login(LoginRequest request)
    {
        var email = UserEmail.Normalize(request.Email);
        var user = await db.Users.Include(u => u.Roles).SingleOrDefaultAsync(u => u.Email == email);
        var check = hasher.VerifyHashedPassword(user ?? new User(), user?.PasswordHash ?? NobodysHash, request.Password);
        if (user is null || !user.IsActive || check == PasswordVerificationResult.Failed)
        {
            return Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Invalid email or password.");
        }

        var (token, expiresAt) = tokens.Create(user);
        return new LoginResponse(token, expiresAt, user.Id, user.FullName, user.Roles.Select(r => r.Role).Order().ToArray());
    }
}
