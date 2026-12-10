using System.ComponentModel.DataAnnotations;

namespace StokFatura.Api.Features.Auth;

public record LoginRequest([Required] string Email, [Required] string Password);

public record LoginResponse(string AccessToken, DateTimeOffset ExpiresAt);
