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
