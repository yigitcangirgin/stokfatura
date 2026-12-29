namespace StokFatura.Api.Common;

public static class Money
{
    /// <summary>The largest amount a decimal(18,2) column holds.</summary>
    private const decimal Largest = 9_999_999_999_999_999.99m;

    public static void EnsureStorable(decimal total)
    {
        if (total > Largest)
        {
            throw new UnprocessableException("The total amount is too large.");
        }
    }
}
