using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace API.Migrations
{
    /// <inheritdoc />
    public partial class SeparateInvestmentIncrement : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "InvestmentIncrement",
                table: "InvestmentScenarios",
                type: "numeric",
                nullable: true);

            // Match the existing default EUR scenario names without changing their thresholds or returns.
            migrationBuilder.Sql("""
                UPDATE "InvestmentScenarios"
                SET "InvestmentIncrement" = CASE "Name"
                    WHEN 'Government Bonds' THEN 100
                    WHEN 'Global ETF' THEN 25
                END
                WHERE "Currency" = 'EUR'
                  AND "Name" IN ('Government Bonds', 'Global ETF');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "InvestmentIncrement",
                table: "InvestmentScenarios");
        }
    }
}
