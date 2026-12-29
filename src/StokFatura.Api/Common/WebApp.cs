namespace StokFatura.Api.Common;

/// <summary>Serves the built web app from wwwroot, with the headers its pages need.</summary>
public static class WebApp
{
    // The access token lives in sessionStorage, so no script from anywhere else may run on the page.
    private const string ContentSecurityPolicy =
        "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

    private static readonly StaticFileOptions Files = new()
    {
        OnPrepareResponse = context =>
        {
            var response = context.Context.Response;
            // Vite puts a content hash in the names under /assets, so those never change. Pages have to be
            // checked every time: an old index.html would ask for scripts that a new version removed.
            response.Headers.CacheControl = context.Context.Request.Path.StartsWithSegments("/assets")
                ? "public, max-age=31536000, immutable"
                : "no-cache";
            response.Headers.ContentSecurityPolicy = ContentSecurityPolicy;
        }
    };

    public static void UseWebApp(this WebApplication app)
    {
        app.Use((context, next) =>
        {
            context.Response.Headers.XContentTypeOptions = "nosniff";
            context.Response.Headers["Referrer-Policy"] = "same-origin";
            return next();
        });
        app.UseStaticFiles(Files);
    }

    public static void MapWebApp(this WebApplication app)
    {
        app.MapFallback("/api/{**path}", () => Results.Problem(statusCode: StatusCodes.Status404NotFound));
        app.MapFallbackToFile("index.html", Files);
    }
}
