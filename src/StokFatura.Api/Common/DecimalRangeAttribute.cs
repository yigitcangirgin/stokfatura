using System.ComponentModel.DataAnnotations;

namespace StokFatura.Api.Common;

/// <summary>
/// Refuses more decimals than the database stores. Rounding them later would let a balance drift away
/// from the sum of its movements, or an amount from its quantity and price.
/// </summary>
public class DecimalRangeAttribute : RangeAttribute
{
    private readonly int _decimals;

    public DecimalRangeAttribute(string minimum, string maximum, int decimals) : base(typeof(decimal), minimum, maximum)
    {
        ParseLimitsInInvariantCulture = true;
        ConvertValueInInvariantCulture = true;
        _decimals = decimals;
        ErrorMessage = $"{{0}} must be between {{1}} and {{2}} with at most {decimals} decimals.";
    }

    public override bool IsValid(object? value) =>
        base.IsValid(value) && (value is not decimal number || decimal.Round(number, _decimals) == number);
}
