using System.ComponentModel.DataAnnotations;

namespace StokFatura.Api.Common;

public class DecimalRangeAttribute : RangeAttribute
{
    public DecimalRangeAttribute(string minimum, string maximum) : base(typeof(decimal), minimum, maximum)
    {
        ParseLimitsInInvariantCulture = true;
        ConvertValueInInvariantCulture = true;
    }
}
