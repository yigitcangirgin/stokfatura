using System.ComponentModel.DataAnnotations;

namespace StokFatura.Api.Features.Parties;

public record SavePartyRequest(
    [Required, MaxLength(200)] string Title,
    [Required, ValidTaxNumber] string TaxNumber,
    [Required, MaxLength(500)] string Address,
    [EmailAddress, MaxLength(200)] string? Email,
    byte[]? Version = null);

public record PartyDto(int Id, string Title, string TaxNumber, string Address, string? Email, bool IsActive, byte[] Version)
{
    public static PartyDto From(IParty p) => new(p.Id, p.Title, p.TaxNumber, p.Address, p.Email, p.IsActive, p.RowVersion);
}
