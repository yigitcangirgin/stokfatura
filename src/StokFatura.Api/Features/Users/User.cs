namespace StokFatura.Api.Features.Users;

public class User
{
    public int Id { get; set; }
    public string Email { get; set; } = "";
    public string FullName { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public bool IsActive { get; set; } = true;
    public List<UserRole> Roles { get; set; } = [];
}

public static class UserEmail
{
    public static string Normalize(string email) => email.Trim().ToLowerInvariant();
}

public class UserRole
{
    public int UserId { get; set; }
    public Role Role { get; set; }
}
