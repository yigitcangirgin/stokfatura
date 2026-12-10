using StokFatura.Domain.Invoicing;

namespace StokFatura.UnitTests;

public class VatCalculatorTests
{
    [Theory]
    [InlineData(3, 45.50, 10, 20, 122.85, 24.57)]
    [InlineData(1, 0.125, 0, 10, 0.13, 0.01)]
    [InlineData(2, 10, 100, 20, 0, 0)]
    [InlineData(1, 99.99, 0, 1, 99.99, 1.00)]
    [InlineData(0.5, 3.33, 0, 20, 1.67, 0.33)]
    public void Line_rounds_net_then_vat(double quantity, double price, double discount, int rate, double net, double vat)
    {
        var line = VatCalculator.Line((decimal)quantity, (decimal)price, (decimal)discount, rate);

        Assert.Equal((decimal)net, line.Net);
        Assert.Equal((decimal)vat, line.Vat);
    }

    [Fact]
    public void Totals_break_down_by_rate()
    {
        var totals = VatCalculator.Totals(
        [
            (20, new LineAmounts(100m, 20m)),
            (10, new LineAmounts(50m, 5m)),
            (20, new LineAmounts(10.10m, 2.02m))
        ]);

        Assert.Equal(160.10m, totals.Net);
        Assert.Equal(27.02m, totals.Vat);
        Assert.Equal(187.12m, totals.Grand);
        Assert.Equal([new VatBreakdown(10, 50m, 5m), new VatBreakdown(20, 110.10m, 22.02m)], totals.ByRate);
    }
}
