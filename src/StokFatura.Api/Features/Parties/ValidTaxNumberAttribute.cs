using System.ComponentModel.DataAnnotations;
using StokFatura.Domain;

namespace StokFatura.Api.Features.Parties;

public class ValidTaxNumberAttribute : ValidationAttribute
{
    public ValidTaxNumberAttribute() : base("Tax number must be a valid 10-digit VKN or 11-digit TCKN.")
    {
    }

    public override bool IsValid(object? value) => TaxNumbers.IsValid((value as string)?.Trim());
}
