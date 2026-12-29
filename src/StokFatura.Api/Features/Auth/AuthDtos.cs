using System.ComponentModel.DataAnnotations;
using StokFatura.Api.Features.Users;

namespace StokFatura.Api.Features.Auth;

public record LoginRequest([Required] string Email, [Required] string Password);

public record ChangePasswordRequest(
    [Required] string CurrentPassword,
    [Required, MinLength(8), MaxLength(100)] string NewPassword);

public record LoginResponse(string AccessToken, DateTimeOffset ExpiresAt, int UserId, string FullName, Role[] Roles);
