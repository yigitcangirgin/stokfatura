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
        var body = await res.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.False(string.IsNullOrEmpty(body!.AccessToken));
        Assert.True(body.ExpiresAt > DateTimeOffset.UtcNow);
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
}
