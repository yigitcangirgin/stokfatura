using System.Net;
using System.Net.Http.Json;
using StokFatura.Api.Features.Auth;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

public class AuthTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task Login_with_valid_credentials_returns_token()
    {
        var res = await factory.CreateClient().PostAsJsonAsync("/api/auth/login",
            new { email = ApiFactory.AdminEmail, password = ApiFactory.AdminPassword });

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = await res.Content.ReadFromJsonAsync<LoginResponse>(ApiFactory.Json);
        Assert.False(string.IsNullOrEmpty(body!.AccessToken));
        Assert.True(body.ExpiresAt > DateTimeOffset.UtcNow);
    }

    [Fact]
    public async Task Login_returns_who_signed_in()
    {
        var admin = await factory.AdminClientAsync();
        (await admin.PostAsJsonAsync("/api/users", new
        {
            email = "two-hats@example.com",
            fullName = "Ayşe Yıldız",
            password = "Passw0rd!",
            roles = new[] { Role.Purchasing, Role.Approver }
        })).EnsureSuccessStatusCode();

        var res = await factory.CreateClient().PostAsJsonAsync("/api/auth/login",
            new { email = "two-hats@example.com", password = "Passw0rd!" });

        var body = await res.Content.ReadFromJsonAsync<LoginResponse>(ApiFactory.Json);
        Assert.True(body!.UserId > 0);
        Assert.Equal("Ayşe Yıldız", body.FullName);
        Assert.Equal([Role.Purchasing, Role.Approver], body.Roles);
    }

    [Fact]
    public async Task Login_with_wrong_password_returns_401()
    {
        var res = await factory.CreateClient().PostAsJsonAsync("/api/auth/login",
            new { email = ApiFactory.AdminEmail, password = "wrong-password" });

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Deactivated_user_cannot_login()
    {
        var admin = await factory.AdminClientAsync();
        var create = await admin.PostAsJsonAsync("/api/users",
            new { email = "leaver@example.com", fullName = "Leaver", password = "Passw0rd!", roles = new[] { Role.Sales } });
        var user = await create.Content.ReadFromJsonAsync<UserDto>(ApiFactory.Json);
        (await admin.PostAsync($"/api/users/{user!.Id}/deactivate", null)).EnsureSuccessStatusCode();

        var res = await factory.CreateClient().PostAsJsonAsync("/api/auth/login",
            new { email = "leaver@example.com", password = "Passw0rd!" });

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Token_of_deactivated_user_stops_working()
    {
        var admin = await factory.AdminClientAsync();
        var create = await admin.PostAsJsonAsync("/api/users",
            new { email = "token-holder@example.com", fullName = "Token Holder", password = "Passw0rd!", roles = new[] { Role.Purchasing } });
        var user = await create.Content.ReadFromJsonAsync<UserDto>(ApiFactory.Json);
        var holder = await factory.LoginAsync("token-holder@example.com", "Passw0rd!");
        Assert.Equal(HttpStatusCode.OK, (await holder.GetAsync("/api/products")).StatusCode);

        (await admin.PostAsync($"/api/users/{user!.Id}/deactivate", null)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Unauthorized, (await holder.GetAsync("/api/products")).StatusCode);
    }
}
