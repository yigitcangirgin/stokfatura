using System.Net;
using System.Net.Http.Json;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

public class UsersTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static object NewUser(string email, string password = "Passw0rd!")
        => new { email, fullName = "Ayşe Yılmaz", password, roles = new[] { Role.Purchasing } };

    [Fact]
    public async Task Creating_user_without_token_returns_401()
    {
        var res = await factory.CreateClient().PostAsJsonAsync("/api/users", NewUser("anon@example.com"));
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Non_admin_cannot_create_user()
    {
        var sales = await factory.ClientAsAsync(Role.Sales);
        var res = await sales.PostAsJsonAsync("/api/users", NewUser("x@example.com"));
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Duplicate_email_returns_409()
    {
        var admin = await factory.AdminClientAsync();
        (await admin.PostAsJsonAsync("/api/users", NewUser("Ali@Example.com"))).EnsureSuccessStatusCode();

        var res = await admin.PostAsJsonAsync("/api/users", NewUser("ali@example.com"));

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Password_shorter_than_8_returns_400()
    {
        var admin = await factory.AdminClientAsync();
        var res = await admin.PostAsJsonAsync("/api/users", NewUser("short@example.com", "Ab1!"));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Admin_lists_users_without_password_hash()
    {
        var admin = await factory.AdminClientAsync();
        var json = await admin.GetStringAsync("/api/users");
        Assert.Contains(ApiFactory.AdminEmail, json);
        Assert.DoesNotContain("password", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Admin_cannot_deactivate_self()
    {
        var admin = await factory.AdminClientAsync();
        var users = await admin.GetFromJsonAsync<UserDto[]>("/api/users", ApiFactory.Json);
        var me = users!.Single(x => x.Email == ApiFactory.AdminEmail);

        var res = await admin.PostAsync($"/api/users/{me.Id}/deactivate", null);

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Reactivated_user_can_login_again()
    {
        var admin = await factory.AdminClientAsync();
        var created = await (await admin.PostAsJsonAsync("/api/users", NewUser("returning@example.com")))
            .Content.ReadFromJsonAsync<UserDto>(ApiFactory.Json);
        (await admin.PostAsync($"/api/users/{created!.Id}/deactivate", null)).EnsureSuccessStatusCode();

        var res = await admin.PostAsync($"/api/users/{created.Id}/activate", null);

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        await factory.LoginAsync("returning@example.com", "Passw0rd!");
    }

    [Fact]
    public async Task Changing_roles_ends_the_session_and_is_audited()
    {
        var admin = await factory.AdminClientAsync();
        var user = await CreateAsync(admin, "promoted@example.com");
        var session = await factory.LoginAsync("promoted@example.com", "Passw0rd!");

        var res = await admin.PutAsJsonAsync($"/api/users/{user.Id}", new { fullName = "Ayşe Kaya", roles = new[] { Role.Sales, Role.Warehouse } });

        var updated = await res.Content.ReadFromJsonAsync<UserDto>(ApiFactory.Json);
        Assert.Equal("Ayşe Kaya", updated!.FullName);
        Assert.Equal([Role.Warehouse, Role.Sales], updated.Roles);
        Assert.Equal(HttpStatusCode.Unauthorized, (await session.GetAsync("/api/products")).StatusCode);
        var again = await factory.LoginAsync("promoted@example.com", "Passw0rd!");
        Assert.Equal(HttpStatusCode.OK, (await again.GetAsync("/api/products")).StatusCode);
        var audit = await admin.GetStringAsync($"/api/audit?entityType=User&entityId={user.Id}");
        Assert.Contains("Purchasing", audit);
        Assert.Contains("Warehouse", audit);
    }

    [Fact]
    public async Task Changing_only_the_name_keeps_the_session()
    {
        var admin = await factory.AdminClientAsync();
        var user = await CreateAsync(admin, "renamed@example.com");
        var session = await factory.LoginAsync("renamed@example.com", "Passw0rd!");

        (await admin.PutAsJsonAsync($"/api/users/{user.Id}", new { fullName = "Yeni Ad", roles = user.Roles })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.OK, (await session.GetAsync("/api/products")).StatusCode);
    }

    [Fact]
    public async Task Admin_cannot_change_own_roles_or_reset_own_password()
    {
        var admin = await factory.AdminClientAsync();
        var me = (await admin.GetFromJsonAsync<UserDto[]>("/api/users", ApiFactory.Json))!.Single(u => u.Email == ApiFactory.AdminEmail);

        var roles = await admin.PutAsJsonAsync($"/api/users/{me.Id}", new { me.FullName, roles = new[] { Role.Sales } });
        var password = await admin.PostAsJsonAsync($"/api/users/{me.Id}/password", new { password = "Another-Passw0rd" });

        Assert.Equal(HttpStatusCode.Conflict, roles.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, password.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync("/api/users")).StatusCode);
    }

    [Fact]
    public async Task A_reset_password_ends_the_session_and_replaces_the_old_one()
    {
        var admin = await factory.AdminClientAsync();
        var user = await CreateAsync(admin, "forgot@example.com");
        var session = await factory.LoginAsync("forgot@example.com", "Passw0rd!");

        (await admin.PostAsJsonAsync($"/api/users/{user.Id}/password", new { password = "Fresh-Passw0rd" })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Unauthorized, (await session.GetAsync("/api/products")).StatusCode);
        await factory.LoginAsync("forgot@example.com", "Fresh-Passw0rd");
        var old = await factory.CreateClient().PostAsJsonAsync("/api/auth/login", new { email = "forgot@example.com", password = "Passw0rd!" });
        Assert.Equal(HttpStatusCode.Unauthorized, old.StatusCode);
        var audit = await admin.GetStringAsync($"/api/audit?entityType=User&entityId={user.Id}");
        Assert.Contains("changed", audit);
        Assert.DoesNotContain("Fresh-Passw0rd", audit);
    }

    [Theory]
    [InlineData("PUT", "/api/users/1")]
    [InlineData("POST", "/api/users/1/password")]
    public async Task Only_admins_edit_users(string method, string path)
    {
        var client = await factory.ClientAsAsync(Role.Purchasing, Role.Approver, Role.Sales, Role.Warehouse);
        var res = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), path)
        {
            Content = JsonContent.Create(new { fullName = "X", roles = new[] { "Admin" }, password = "Passw0rd!" })
        });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    private static async Task<UserDto> CreateAsync(HttpClient admin, string email)
    {
        var res = await admin.PostAsJsonAsync("/api/users", NewUser(email));
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<UserDto>(ApiFactory.Json))!;
    }
}
