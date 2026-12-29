using System.Net;
using System.Net.Http.Json;
using StokFatura.Api.Features.Parties;
using StokFatura.Api.Features.Users;

namespace StokFatura.IntegrationTests;

public class PartiesTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static object NewParty(string taxNumber, string title = "Ege Kırtasiye Ltd. Şti.") => new
    {
        title,
        taxNumber,
        address = "Atatürk Cad. No:12 Manisa",
        email = "satis@example.com"
    };

    [Fact]
    public async Task Create_supplier_with_valid_vkn()
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);

        var res = await client.PostAsJsonAsync("/api/suppliers", NewParty("1234567890"));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var dto = await res.Content.ReadFromJsonAsync<PartyDto>(ApiFactory.Json);
        Assert.Equal("1234567890", dto!.TaxNumber);
        Assert.True(dto.IsActive);
    }

    [Fact]
    public async Task Create_customer_with_valid_tckn_trims_it()
    {
        var client = await factory.ClientAsAsync(Role.Sales);

        var res = await client.PostAsJsonAsync("/api/customers", NewParty(" 10000000146 ", "Ahmet Demir"));

        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var dto = await res.Content.ReadFromJsonAsync<PartyDto>(ApiFactory.Json);
        Assert.Equal("10000000146", dto!.TaxNumber);
    }

    [Theory]
    [InlineData("1234567891")]
    [InlineData("12345 67890")]
    [InlineData("12345678a0")]
    public async Task Invalid_tax_number_returns_400(string taxNumber)
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);
        var res = await client.PostAsJsonAsync("/api/suppliers", NewParty(taxNumber));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Duplicate_tax_number_returns_409()
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);
        (await client.PostAsJsonAsync("/api/suppliers", NewParty("1111111114"))).EnsureSuccessStatusCode();

        var res = await client.PostAsJsonAsync("/api/suppliers", NewParty("1111111114", "Başka Firma"));

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
    }

    [Fact]
    public async Task Purchasing_cannot_create_customer()
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);
        var res = await client.PostAsJsonAsync("/api/customers", NewParty("9876543217"));
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Sales_cannot_create_supplier()
    {
        var client = await factory.ClientAsAsync(Role.Sales);
        var res = await client.PostAsJsonAsync("/api/suppliers", NewParty("9876543217"));
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Wrong_role_gets_403_before_validation()
    {
        var client = await factory.ClientAsAsync(Role.Sales);
        var res = await client.PostAsJsonAsync("/api/suppliers", new { title = "" });
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Fact]
    public async Task Wrong_role_cannot_update_or_deactivate_supplier()
    {
        var purchasing = await factory.ClientAsAsync(Role.Purchasing);
        var created = await (await purchasing.PostAsJsonAsync("/api/suppliers", NewParty("3333333339", "Korunan Firma")))
            .Content.ReadFromJsonAsync<PartyDto>(ApiFactory.Json);
        var sales = await factory.ClientAsAsync(Role.Sales);

        var put = await sales.PutAsJsonAsync($"/api/suppliers/{created!.Id}", NewParty("3333333339", "Ele Geçirilmiş"));
        var deactivate = await sales.PostAsync($"/api/suppliers/{created.Id}/deactivate", null);

        Assert.Equal(HttpStatusCode.Forbidden, put.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, deactivate.StatusCode);
    }

    [Theory]
    [InlineData("customers", Role.Sales)]
    [InlineData("suppliers", Role.Purchasing)]
    public async Task Only_the_roles_that_work_with_them_can_read_tax_and_identity_numbers(string path, Role allowed)
    {
        var admin = await factory.AdminClientAsync();
        var party = await TestData.CreatePartyAsync(admin, $"/api/{path}", TestData.NewVkn(), "Gizli Firma");

        foreach (var role in Enum.GetValues<Role>())
        {
            var client = await factory.ClientAsAsync(role);
            var expected = role == Role.Admin || role == allowed ? HttpStatusCode.OK : HttpStatusCode.Forbidden;

            Assert.Equal(expected, (await client.GetAsync($"/api/{path}")).StatusCode);
            Assert.Equal(expected, (await client.GetAsync($"/api/{path}/{party.Id}")).StatusCode);
        }
    }

    [Fact]
    public async Task Update_and_deactivate_supplier()
    {
        var client = await factory.ClientAsAsync(Role.Purchasing);
        var created = await (await client.PostAsJsonAsync("/api/suppliers", NewParty("2222222224", "Güncellenecek Firma")))
            .Content.ReadFromJsonAsync<PartyDto>(ApiFactory.Json);

        var put = await client.PutAsJsonAsync($"/api/suppliers/{created!.Id}", NewParty("2222222224", "Yeni Unvan A.Ş."));
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync($"/api/suppliers/{created.Id}/deactivate", null)).StatusCode);

        var got = await client.GetFromJsonAsync<PartyDto>($"/api/suppliers/{created.Id}", ApiFactory.Json);
        Assert.Equal("Yeni Unvan A.Ş.", got!.Title);
        Assert.False(got.IsActive);

        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync($"/api/suppliers/{created.Id}/activate", null)).StatusCode);
        var reactivated = await client.GetFromJsonAsync<PartyDto>($"/api/suppliers/{created.Id}", ApiFactory.Json);
        Assert.True(reactivated!.IsActive);
    }
}
