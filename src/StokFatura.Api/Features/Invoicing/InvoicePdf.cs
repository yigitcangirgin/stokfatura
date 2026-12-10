using System.Globalization;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using StokFatura.Api.Features.Parties;
using StokFatura.Domain.Invoicing;

namespace StokFatura.Api.Features.Invoicing;

public static class InvoicePdf
{
    private static readonly CultureInfo Tr = CultureInfo.GetCultureInfo("tr-TR");

    public static byte[] Render(Invoice invoice, Customer customer, CompanyOptions company)
    {
        var totals = VatCalculator.Totals(invoice.Lines.Select(l => (l.VatRate, new LineAmounts(l.NetAmount, l.VatAmount))));
        return Document.Create(doc => doc.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.Margin(36);
            page.DefaultTextStyle(t => t.FontSize(9));

            page.Header().Row(row =>
            {
                row.RelativeItem().Column(col =>
                {
                    col.Item().Text(company.Title).Bold().FontSize(12);
                    col.Item().Text(company.Address);
                    col.Item().Text($"VKN: {company.TaxNumber}");
                });
                row.ConstantItem(200).AlignRight().Column(col =>
                {
                    col.Item().Text("e-Arşiv Fatura (örnek)").Bold().FontSize(14);
                    col.Item().Text($"Fatura No: {invoice.Number}");
                    col.Item().Text($"Tarih: {invoice.IssuedAt.ToString("dd.MM.yyyy HH:mm", Tr)}");
                    if (invoice.Status == InvoiceStatus.Cancelled)
                    {
                        col.Item().Text("İPTAL").Bold().FontSize(16).FontColor(Colors.Red.Medium);
                    }
                });
            });

            page.Content().PaddingVertical(16).Column(col =>
            {
                col.Spacing(12);
                col.Item().Border(1).BorderColor(Colors.Grey.Lighten1).Padding(8).Column(c =>
                {
                    c.Item().Text("Sayın").SemiBold();
                    c.Item().Text(customer.Title);
                    c.Item().Text(customer.Address);
                    c.Item().Text($"{(customer.TaxNumber.Length == 11 ? "TCKN" : "VKN")}: {customer.TaxNumber}");
                });

                col.Item().Table(table =>
                {
                    table.ColumnsDefinition(c =>
                    {
                        c.ConstantColumn(24);
                        c.RelativeColumn(4);
                        c.RelativeColumn(1.2f);
                        c.RelativeColumn(1.5f);
                        c.RelativeColumn(1);
                        c.RelativeColumn(1);
                        c.RelativeColumn(1.6f);
                    });
                    table.Header(h =>
                    {
                        foreach (var (title, numeric) in new[]
                        {
                            ("#", false), ("Açıklama", false), ("Miktar", true), ("Birim Fiyat", true),
                            ("İsk. %", true), ("KDV %", true), ("Tutar", true)
                        })
                        {
                            var cell = h.Cell().Background(Colors.Grey.Lighten3).Padding(4);
                            (numeric ? cell.AlignRight() : cell).Text(title).SemiBold();
                        }
                    });
                    var index = 1;
                    foreach (var line in invoice.Lines)
                    {
                        table.Cell().Padding(4).Text(index++.ToString(Tr));
                        table.Cell().Padding(4).Text(line.Description);
                        table.Cell().Padding(4).AlignRight().Text(line.Quantity.ToString("0.###", Tr));
                        table.Cell().Padding(4).AlignRight().Text(Money(line.UnitPrice));
                        table.Cell().Padding(4).AlignRight().Text(line.DiscountPercent.ToString("0.##", Tr));
                        table.Cell().Padding(4).AlignRight().Text(line.VatRate.ToString(Tr));
                        table.Cell().Padding(4).AlignRight().Text(Money(line.NetAmount));
                    }
                });

                col.Item().AlignRight().Width(240).Column(t =>
                {
                    t.Item().Row(r => { r.RelativeItem().Text("Mal/Hizmet Toplamı"); r.AutoItem().Text(Money(totals.Net)); });
                    foreach (var rate in totals.ByRate)
                    {
                        t.Item().Row(r =>
                        {
                            r.RelativeItem().Text($"KDV %{rate.Rate} (matrah {Money(rate.Base)})");
                            r.AutoItem().Text(Money(rate.Vat));
                        });
                    }
                    t.Item().PaddingTop(4).Row(r =>
                    {
                        r.RelativeItem().Text("Ödenecek Tutar").Bold();
                        r.AutoItem().Text(Money(totals.Grand)).Bold();
                    });
                });
            });

            page.Footer().AlignCenter().Text("Bu belge örnek amaçlıdır, GİB'e gönderilmez.").FontSize(7).FontColor(Colors.Grey.Medium);
        })).GeneratePdf();
    }

    private static string Money(decimal value) => value.ToString("N2", Tr) + " TL";
}
