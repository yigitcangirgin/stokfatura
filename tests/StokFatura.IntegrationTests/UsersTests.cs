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
}
