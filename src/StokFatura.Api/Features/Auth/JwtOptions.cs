namespace StokFatura.Api.Features.Auth;

public class JwtOptions
{
    public string Issuer { get; set; } = "";
    public string Audience { get; set; } = "";
    public string Key { get; set; } = "";
    public TimeSpan Lifetime { get; set; } = TimeSpan.FromHours(8);
}
