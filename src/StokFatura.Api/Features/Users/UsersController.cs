using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using StokFatura.Api.Common;
using StokFatura.Api.Data;

namespace StokFatura.Api.Features.Users;

[ApiController]
[Route("api/users")]
[Authorize(Roles = nameof(Role.Admin))]
public class UsersController(AppDbContext db, IPasswordHasher<User> hasher) : ControllerBase
{
    [HttpGet]
    public async Task<UserDto[]> List() =>
        (await db.Users.Include(u => u.Roles).OrderBy(u => u.Email).ToListAsync())
            .Select(UserDto.From).ToArray();

    [HttpPost]
    public async Task<ActionResult<UserDto>> Create(CreateUserRequest request)
    {
        var email = UserEmail.Normalize(request.Email);
        if (await db.Users.AnyAsync(u => u.Email == email))
        {
            throw new ConflictException("Email is already in use.");
        }

        var user = new User
        {
            Email = email,
            FullName = request.FullName.Trim(),
            Roles = request.Roles.Distinct().Select(r => new UserRole { Role = r }).ToList()
        };
        user.PasswordHash = hasher.HashPassword(user, request.Password);
        db.Users.Add(user);
        await db.SaveChangesAsync();

        return Created($"/api/users/{user.Id}", UserDto.From(user));
    }

    [HttpPost("{id:int}/deactivate")]
    public async Task<IActionResult> Deactivate(int id)
    {
        if (User.FindFirst("sub")?.Value == id.ToString())
        {
            throw new ConflictException("You cannot deactivate your own account.");
        }
        return await SetActive(id, false);
    }

    [HttpPost("{id:int}/activate")]
    public Task<IActionResult> Activate(int id) => SetActive(id, true);

    private async Task<IActionResult> SetActive(int id, bool active)
    {
        var user = await db.Users.FindAsync(id) ?? throw new NotFoundException($"User {id} was not found.");
        user.IsActive = active;
        await db.SaveChangesAsync();
        return NoContent();
    }
}
