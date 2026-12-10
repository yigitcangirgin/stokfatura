namespace StokFatura.Domain.Invoicing;

public record LineAmounts(decimal Net, decimal Vat);

public record VatBreakdown(int Rate, decimal Base, decimal Vat);

public record InvoiceTotals(decimal Net, decimal Vat, decimal Grand, IReadOnlyList<VatBreakdown> ByRate);

public static class VatCalculator
{
    public static LineAmounts Line(decimal quantity, decimal unitPrice, decimal discountPercent, int vatRate)
    {
        var net = Round(quantity * unitPrice * (1 - discountPercent / 100m));
        return new LineAmounts(net, Round(net * vatRate / 100m));
    }

    public static InvoiceTotals Totals(IEnumerable<(int Rate, LineAmounts Amounts)> lines)
    {
        var byRate = lines
            .GroupBy(l => l.Rate)
            .OrderBy(g => g.Key)
            .Select(g => new VatBreakdown(g.Key, g.Sum(l => l.Amounts.Net), g.Sum(l => l.Amounts.Vat)))
            .ToList();
        var net = byRate.Sum(r => r.Base);
        var vat = byRate.Sum(r => r.Vat);
        return new InvoiceTotals(net, vat, net + vat, byRate);
    }

    private static decimal Round(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);
}
