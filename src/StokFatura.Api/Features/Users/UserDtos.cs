using System.ComponentModel.DataAnnotations;

namespace StokFatura.Api.Features.Users;

public record CreateUserRequest(
    [Required, EmailAddress, MaxLength(200)] string Email,
    [Required, MaxLength(100)] string FullName,
    [Required, MinLength(8), MaxLength(100)] string Password,
    [Required, MinLength(1)] Role[] Roles);

public record UpdateUserRequest(
    [Required, MaxLength(100)] string FullName,
    [Required, MinLength(1)] Role[] Roles);

public record ResetPasswordRequest([Required, MinLength(8), MaxLength(100)] string Password);

public record UserDto(int Id, string Email, string FullName, bool IsActive, Role[] Roles)
{
    public static UserDto From(User u) =>
        new(u.Id, u.Email, u.FullName, u.IsActive, u.Roles.Select(r => r.Role).Order().ToArray());
}
