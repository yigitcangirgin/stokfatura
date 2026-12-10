using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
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
            return Problem(statusCode: StatusCodes.Status409Conflict, title: "Email is already in use.");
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
        var user = await db.Users.FindAsync(id);
        if (user is null)
        {
            return NotFound();
        }
        user.IsActive = false;
        await db.SaveChangesAsync();
        return NoContent();
    }
}
