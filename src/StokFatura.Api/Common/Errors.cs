namespace StokFatura.Api.Common;

public class NotFoundException(string message) : Exception(message);

/// <param name="code">Set when a client has to tell this conflict apart from others; see <see cref="ErrorCodes"/>.</param>
public class ConflictException(string message, string? code = null) : Exception(message)
{
    public string? Code { get; } = code;
}

/// <summary>Part of the API contract. Messages may be reworded, these may not.</summary>
public static class ErrorCodes
{
    public const string InsufficientStock = "insufficient_stock";
    public const string RequestInProgress = "request_in_progress";
    public const string DiscountLimit = "discount_limit";
}

public class ForbiddenException(string message) : Exception(message);

public class UnprocessableException(string message) : Exception(message);
