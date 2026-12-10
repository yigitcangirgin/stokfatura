using System.Globalization;
using System.Xml.Linq;
using StokFatura.Api.Features.Parties;
using StokFatura.Api.Features.Products;
using StokFatura.Domain.Invoicing;

namespace StokFatura.Api.Features.Invoicing;

public static class UblWriter
{
    private static readonly XNamespace Ns = "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2";
    private static readonly XNamespace Cac = "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2";
    private static readonly XNamespace Cbc = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";

    public static XDocument Write(Invoice invoice, Customer customer, CompanyOptions company)
    {
        var totals = VatCalculator.Totals(invoice.Lines.Select(l => (l.VatRate, new LineAmounts(l.NetAmount, l.VatAmount))));
        return new XDocument(
            new XDeclaration("1.0", "utf-8", null),
            new XElement(Ns + "Invoice",
                new XAttribute(XNamespace.Xmlns + "cac", Cac),
                new XAttribute(XNamespace.Xmlns + "cbc", Cbc),
                new XElement(Cbc + "UBLVersionID", "2.1"),
                new XElement(Cbc + "CustomizationID", "TR1.2"),
                new XElement(Cbc + "ProfileID", "TEMELFATURA"),
                new XElement(Cbc + "ID", invoice.Number),
                new XElement(Cbc + "CopyIndicator", "false"),
                new XElement(Cbc + "IssueDate", invoice.IssuedAt.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)),
                new XElement(Cbc + "IssueTime", invoice.IssuedAt.ToString("HH:mm:ss", CultureInfo.InvariantCulture)),
                new XElement(Cbc + "InvoiceTypeCode", "SATIS"),
                new XElement(Cbc + "DocumentCurrencyCode", "TRY"),
                new XElement(Cbc + "LineCountNumeric", invoice.Lines.Count),
                new XElement(Cac + "AccountingSupplierParty", Party(company.Title, company.TaxNumber, company.Address)),
                new XElement(Cac + "AccountingCustomerParty", Party(customer.Title, customer.TaxNumber, customer.Address)),
                new XElement(Cac + "TaxTotal",
                    Amount("TaxAmount", totals.Vat),
                    totals.ByRate.Select(r => TaxSubtotal(r.Base, r.Vat, r.Rate))),
                new XElement(Cac + "LegalMonetaryTotal",
                    Amount("LineExtensionAmount", totals.Net),
                    Amount("TaxExclusiveAmount", totals.Net),
                    Amount("TaxInclusiveAmount", totals.Grand),
                    Amount("PayableAmount", totals.Grand)),
                invoice.Lines.Select((line, i) => Line(line, i + 1))));
    }

    private static XElement Party(string title, string taxNumber, string address) =>
        new(Cac + "Party",
            new XElement(Cac + "PartyIdentification",
                new XElement(Cbc + "ID", new XAttribute("schemeID", taxNumber.Length == 11 ? "TCKN" : "VKN"), taxNumber)),
            new XElement(Cac + "PartyName", new XElement(Cbc + "Name", title)),
            new XElement(Cac + "PostalAddress",
                new XElement(Cbc + "StreetName", address),
                new XElement(Cac + "Country", new XElement(Cbc + "Name", "Türkiye"))));

    private static XElement Line(InvoiceLine line, int index)
    {
        var gross = Math.Round(line.Quantity * line.UnitPrice, 2, MidpointRounding.AwayFromZero);
        return new XElement(Cac + "InvoiceLine",
            new XElement(Cbc + "ID", index),
            new XElement(Cbc + "InvoicedQuantity", new XAttribute("unitCode", UnitCode(line.Unit)), Number(line.Quantity, "0.###")),
            Amount("LineExtensionAmount", line.NetAmount),
            line.DiscountPercent > 0
                ? new XElement(Cac + "AllowanceCharge",
                    new XElement(Cbc + "ChargeIndicator", "false"),
                    new XElement(Cbc + "MultiplierFactorNumeric", Number(line.DiscountPercent / 100m, "0.####")),
                    Amount("Amount", gross - line.NetAmount),
                    Amount("BaseAmount", gross))
                : null,
            new XElement(Cac + "TaxTotal",
                Amount("TaxAmount", line.VatAmount),
                TaxSubtotal(line.NetAmount, line.VatAmount, line.VatRate)),
            new XElement(Cac + "Item", new XElement(Cbc + "Name", line.Description)),
            new XElement(Cac + "Price", Amount("PriceAmount", line.UnitPrice)));
    }

    private static XElement TaxSubtotal(decimal taxable, decimal tax, int rate) =>
        new(Cac + "TaxSubtotal",
            Amount("TaxableAmount", taxable),
            Amount("TaxAmount", tax),
            new XElement(Cbc + "Percent", rate),
            new XElement(Cac + "TaxCategory",
                new XElement(Cac + "TaxScheme",
                    new XElement(Cbc + "Name", "KDV"),
                    new XElement(Cbc + "TaxTypeCode", "0015"))));

    private static XElement Amount(string name, decimal value) =>
        new(Cbc + name, new XAttribute("currencyID", "TRY"), Number(value, "0.00"));

    private static string Number(decimal value, string format) => value.ToString(format, CultureInfo.InvariantCulture);

    private static string UnitCode(Unit unit) => unit switch
    {
        Unit.Kg => "KGM",
        Unit.Box => "BX",
        _ => "C62"
    };
}
