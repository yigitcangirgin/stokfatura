using System.Net;
using System.Net.Http.Json;
using System.Xml.Linq;
using StokFatura.Api.Common;
using StokFatura.Api.Features.Invoicing;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

public class InvoiceDocumentsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static readonly XNamespace Cbc = "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2";
    private static readonly XNamespace Cac = "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2";

    [Fact]
    public async Task Ubl_contains_number_totals_and_lines()
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreatePartyAsync(admin, "/api/customers", "10000000146", "Ayşe Yılmaz");
        var paper = await TestData.CreateProductAsync(admin, price: 45.50m, vatRate: 20);
        var book = await TestData.CreateProductAsync(admin, price: 100m, vatRate: 10);
        await TestData.AdjustStockAsync(admin, paper.Id, 10m);
        await TestData.AdjustStockAsync(admin, book.Id, 10m);
        var sales = await factory.ClientAsAsync(Role.Sales);
        var res = await sales.PostAsJsonAsync("/api/invoices", new
        {
            customerId = customer.Id,
            lines = new object[]
            {
                new { productId = paper.Id, quantity = 3m, discountPercent = 10m },
                new { productId = book.Id, quantity = 1m }
            }
        });
        var invoice = await res.Content.ReadFromJsonAsync<StokFatura.Api.Features.Invoicing.InvoiceDto>(ApiFactory.Json);

        var xmlResponse = await sales.GetAsync($"/api/invoices/{invoice!.Id}/ubl");

        Assert.Equal("application/xml", xmlResponse.Content.Headers.ContentType?.MediaType);
        var doc = XDocument.Parse(await xmlResponse.Content.ReadAsStringAsync());
        var root = doc.Root!;
        Assert.Equal("Invoice", root.Name.LocalName);
        Assert.Equal(invoice.Number, root.Element(Cbc + "ID")!.Value);
        Assert.Equal("TEMELFATURA", root.Element(Cbc + "ProfileID")!.Value);
        Assert.Equal("SATIS", root.Element(Cbc + "InvoiceTypeCode")!.Value);
        Assert.Equal(2, root.Elements(Cac + "InvoiceLine").Count());
        var customerId = root.Element(Cac + "AccountingCustomerParty")!.Descendants(Cbc + "ID").First();
        Assert.Equal("TCKN", customerId.Attribute("schemeID")!.Value);
        Assert.Equal("10000000146", customerId.Value);
        var totals = root.Element(Cac + "LegalMonetaryTotal")!;
        Assert.Equal("222.85", totals.Element(Cbc + "TaxExclusiveAmount")!.Value);
        Assert.Equal("257.42", totals.Element(Cbc + "PayableAmount")!.Value);
        Assert.Equal("TRY", totals.Element(Cbc + "PayableAmount")!.Attribute("currencyID")!.Value);
        Assert.Equal(2, root.Element(Cac + "TaxTotal")!.Elements(Cac + "TaxSubtotal").Count());
    }

    [Theory]
    [InlineData("ubl")]
    [InlineData("pdf")]
    public async Task Only_sales_and_administrators_can_download_documents_with_the_tax_number(string document)
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreateCustomerAsync(admin, "Gizli Firma");
        var product = await TestData.CreateProductAsync(admin);
        await TestData.AdjustStockAsync(admin, product.Id, 5m);
        var invoice = await InvoicesTests.IssueAsync(admin, customer.Id, product.Id, 1m);

        foreach (var role in Enum.GetValues<Role>())
        {
            var client = await factory.ClientAsAsync(role);
            var expected = role is Role.Admin or Role.Sales ? HttpStatusCode.OK : HttpStatusCode.Forbidden;

            Assert.Equal(expected, (await client.GetAsync($"/api/invoices/{invoice.Id}/{document}")).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/invoices/{invoice.Id}")).StatusCode);
        }
    }

    [Fact]
    public async Task Pdf_returns_pdf_bytes()
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreateCustomerAsync(admin, "Şirin Kırtasiye Ltd. Şti.");
        var product = await TestData.CreateProductAsync(admin);
        await TestData.AdjustStockAsync(admin, product.Id, 5m);
        var invoice = await InvoicesTests.IssueAsync(admin, customer.Id, product.Id, 2m);

        var res = await admin.GetAsync($"/api/invoices/{invoice.Id}/pdf");

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("application/pdf", res.Content.Headers.ContentType?.MediaType);
        var bytes = await res.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(bytes, 0, 4));
    }

    [Theory]
    [InlineData("ubl")]
    [InlineData("pdf")]
    public async Task Documents_for_unknown_invoice_return_404(string kind)
    {
        var admin = await factory.AdminClientAsync();
        var res = await admin.GetAsync($"/api/invoices/999999/{kind}");
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Fact]
    public async Task An_issued_invoice_keeps_the_customer_details_of_its_day()
    {
        var admin = await factory.AdminClientAsync();
        var customer = await TestData.CreateCustomerAsync(admin, "Eski Unvan Ltd. Şti.");
        var product = await TestData.CreateProductAsync(admin);
        await TestData.AdjustStockAsync(admin, product.Id, 5m);
        var invoice = await InvoicesTests.IssueAsync(admin, customer.Id, product.Id, 1m);
        var before = await admin.GetStringAsync($"/api/invoices/{invoice.Id}/ubl");

        (await admin.PutAsJsonAsync($"/api/customers/{customer.Id}",
            new { title = "Yeni Unvan A.Ş.", taxNumber = "28461937550", address = "Yeni Adres" })).EnsureSuccessStatusCode();

        Assert.Contains("Eski Unvan Ltd. Şti.", before);
        Assert.Equal(before, await admin.GetStringAsync($"/api/invoices/{invoice.Id}/ubl"));
        var read = await admin.GetFromJsonAsync<InvoiceDto>($"/api/invoices/{invoice.Id}", ApiFactory.Json);
        Assert.Equal("Eski Unvan Ltd. Şti.", read!.CustomerTitle);
        var list = await admin.GetFromJsonAsync<PagedResult<InvoiceDto>>($"/api/invoices?customerId={customer.Id}", ApiFactory.Json);
        Assert.Equal("Eski Unvan Ltd. Şti.", Assert.Single(list!.Items).CustomerTitle);
        (await admin.GetAsync($"/api/invoices/{invoice.Id}/pdf")).EnsureSuccessStatusCode();
    }
}
