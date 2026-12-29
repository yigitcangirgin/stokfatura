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

    [HttpPut("{id:int}")]
    public async Task<UserDto> Update(int id, UpdateUserRequest request)
    {
        var user = await Find(id);
        var before = user.Roles.Select(r => r.Role).Order().ToArray();
        var after = request.Roles.Distinct().Order().ToArray();
        user.FullName = request.FullName.Trim();
        if (!before.SequenceEqual(after))
        {
            if (User.GetUserId() == id)
            {
                throw new ConflictException("You cannot change your own roles.");
            }
            user.Roles.RemoveAll(r => !after.Contains(r.Role));
            user.Roles.AddRange(after.Except(before).Select(r => new UserRole { Role = r }));
            // The old token still names the old roles.
            user.SessionVersion++;
            db.AddAudit(nameof(User), id, "Updated", new() { ["Roles"] = new { old = before, @new = after } });
        }
        await SaveKeepingAnAdminAsync();
        return UserDto.From(user);
    }

    [HttpPost("{id:int}/password")]
    public async Task<IActionResult> ResetPassword(int id, ResetPasswordRequest request)
    {
        if (User.GetUserId() == id)
        {
            throw new ConflictException("Change your own password with your current one.");
        }
        var user = await Find(id);
        db.SetPassword(user, hasher.HashPassword(user, request.Password));
        await db.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("{id:int}/deactivate")]
    public async Task<IActionResult> Deactivate(int id)
    {
        if (User.GetUserId() == id)
        {
            throw new ConflictException("You cannot deactivate your own account.");
        }
        return await SetActive(id, false);
    }

    [HttpPost("{id:int}/activate")]
    public Task<IActionResult> Activate(int id) => SetActive(id, true);

    private async Task<IActionResult> SetActive(int id, bool active)
    {
        var user = await Find(id);
        user.IsActive = active;
        if (!active)
        {
            // Otherwise a token from before would work again once the account is opened.
            user.SessionVersion++;
        }
        await SaveKeepingAnAdminAsync();
        return NoContent();
    }

    /// <summary>
    /// Nobody can remove their own rights, but two administrators could remove each other's at the same moment.
    /// The lock makes the second one wait, and then see that nobody else is left.
    /// </summary>
    private async Task SaveKeepingAnAdminAsync()
    {
        await using var tx = await db.Database.BeginTransactionAsync();
        await db.Database.ExecuteSqlAsync(
            $"EXEC sp_getapplock @Resource = 'administrators', @LockMode = 'Exclusive', @LockOwner = 'Transaction'");
        await db.SaveChangesAsync();
        if (!await db.Users.AnyAsync(u => u.IsActive && u.Roles.Any(r => r.Role == Role.Admin)))
        {
            throw new ConflictException("At least one active administrator is required.", ErrorCodes.LastAdmin);
        }
        await tx.CommitAsync();
    }

    private async Task<User> Find(int id) =>
        await db.Users.Include(u => u.Roles).SingleOrDefaultAsync(u => u.Id == id)
            ?? throw new NotFoundException($"User {id} was not found.");
}
