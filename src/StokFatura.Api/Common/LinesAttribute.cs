using System.Collections;
using System.ComponentModel.DataAnnotations;

namespace StokFatura.Api.Common;

/// <summary>At least one line, and none of them null: JSON allows that even where the type does not.</summary>
public class LinesAttribute() : ValidationAttribute("{0} needs at least one line and no empty ones.")
{
    public override bool IsValid(object? value) =>
        value is IEnumerable lines && lines.Cast<object?>().ToList() is { Count: > 0 } items && !items.Contains(null);
}
