using System.Net;
using Microsoft.AspNetCore.Hosting;

namespace StokFatura.IntegrationTests;

public sealed class WebAppTests : IClassFixture<ApiFactory>, IDisposable
{
    private readonly DirectoryInfo _webRoot = Directory.CreateTempSubdirectory("restockline-web");
    private readonly HttpClient _client;

    public WebAppTests(ApiFactory factory)
    {
        File.WriteAllText(Path.Combine(_webRoot.FullName, "index.html"), "<title>Restockline</title>");
        File.WriteAllText(Path.Combine(_webRoot.CreateSubdirectory("assets").FullName, "index-abc123.js"), "");
        _client = factory.WithWebHostBuilder(b => b.UseWebRoot(_webRoot.FullName)).CreateClient();
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/stok")]
    [InlineData("/fatura/12")]
    public async Task Screens_open_the_web_app(string path)
    {
        var res = await _client.GetAsync(path);

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Contains("Restockline", await res.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/stok")]
    public async Task Pages_are_checked_for_a_new_version_and_only_run_own_scripts(string path)
    {
        var res = await _client.GetAsync(path);

        Assert.True(res.Headers.CacheControl?.NoCache);
        var policy = Assert.Single(res.Headers.GetValues("Content-Security-Policy"));
        Assert.Contains("default-src 'self'", policy);
        Assert.Contains("frame-ancestors 'none'", policy);
        Assert.Equal("nosniff", Assert.Single(res.Headers.GetValues("X-Content-Type-Options")));
    }

    [Fact]
    public async Task Files_with_a_hash_in_their_name_are_kept_by_the_browser()
    {
        var res = await _client.GetAsync("/assets/index-abc123.js");

        Assert.Equal(TimeSpan.FromDays(365), res.Headers.CacheControl?.MaxAge);
    }

    [Theory]
    [InlineData("/api/missing")]
    [InlineData("/api/invoices/abc")]
    public async Task Unknown_api_paths_stay_json_404(string path)
    {
        var res = await _client.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
        Assert.Equal("application/problem+json", res.Content.Headers.ContentType?.MediaType);
    }

    public void Dispose() => _webRoot.Delete(recursive: true);
}
