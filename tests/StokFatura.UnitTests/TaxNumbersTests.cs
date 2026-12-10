using StokFatura.Domain;

namespace StokFatura.UnitTests;

public class TaxNumbersTests
{
    [Theory]
    [InlineData("1234567890", true)]
    [InlineData("1111111114", true)]
    [InlineData("1234567891", false)]
    [InlineData("10000000146", true)]
    [InlineData("10000000147", false)]
    [InlineData("01234567890", false)]
    [InlineData("12345 67890", false)]
    [InlineData("12345678a0", false)]
    [InlineData("123456789", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void IsValid_checks_vkn_and_tckn(string? value, bool expected)
        => Assert.Equal(expected, TaxNumbers.IsValid(value));
}
