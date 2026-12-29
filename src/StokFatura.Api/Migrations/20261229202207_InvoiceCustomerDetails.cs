using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace StokFatura.Api.Migrations
{
    /// <inheritdoc />
    public partial class InvoiceCustomerDetails : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CustomerAddress",
                table: "Invoices",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "CustomerTaxNumber",
                table: "Invoices",
                type: "nvarchar(11)",
                maxLength: 11,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "CustomerTitle",
                table: "Invoices",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: false,
                defaultValue: "");

            // Older invoices never stored these. The customer as it is now is the best there is.
            migrationBuilder.Sql("""
                UPDATE i SET CustomerTitle = c.Title, CustomerTaxNumber = c.TaxNumber, CustomerAddress = c.Address
                FROM Invoices i JOIN Customers c ON c.Id = i.CustomerId
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CustomerAddress",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "CustomerTaxNumber",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "CustomerTitle",
                table: "Invoices");
        }
    }
}
