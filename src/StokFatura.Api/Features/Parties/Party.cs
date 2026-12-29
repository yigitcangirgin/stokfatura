namespace StokFatura.Api.Features.Parties;

public interface IParty
{
    int Id { get; set; }
    string Title { get; set; }
    string TaxNumber { get; set; }
    string Address { get; set; }
    string? Email { get; set; }
    bool IsActive { get; set; }
    byte[] RowVersion { get; set; }
}

public class Supplier : IParty
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
    public string TaxNumber { get; set; } = "";
    public string Address { get; set; } = "";
    public string? Email { get; set; }
    public bool IsActive { get; set; } = true;
    public byte[] RowVersion { get; set; } = [];
}

public class Customer : IParty
{
    public int Id { get; set; }
    public string Title { get; set; } = "";
    public string TaxNumber { get; set; } = "";
    public string Address { get; set; } = "";
    public string? Email { get; set; }
    public bool IsActive { get; set; } = true;
    public byte[] RowVersion { get; set; } = [];
}
