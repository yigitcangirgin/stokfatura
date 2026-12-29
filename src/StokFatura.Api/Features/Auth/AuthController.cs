using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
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

        return SignIn(user);
    }

    /// <summary>Ends every other session of the user; the answer holds a new token for this one.</summary>
    [HttpPost("password")]
    [Authorize]
    [EnableRateLimiting(nameof(LoginLimit))]
    public async Task<LoginResponse> ChangePassword(ChangePasswordRequest request)
    {
        var id = User.GetUserId();
        var user = await db.Users.Include(u => u.Roles).SingleAsync(u => u.Id == id);
        if (hasher.VerifyHashedPassword(user, user.PasswordHash, request.CurrentPassword) == PasswordVerificationResult.Failed)
        {
            throw new UnprocessableException("The current password is wrong.");
        }
        db.SetPassword(user, hasher.HashPassword(user, request.NewPassword));
        await db.SaveChangesAsync();
        return SignIn(user);
    }

    private LoginResponse SignIn(User user)
    {
        var (token, expiresAt) = tokens.Create(user);
        return new LoginResponse(token, expiresAt, user.Id, user.FullName, user.Roles.Select(r => r.Role).Order().ToArray());
    }
}
