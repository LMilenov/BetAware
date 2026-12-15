using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace API.Migrations
{
    /// <inheritdoc />
    public partial class AddFinancialGoals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "FinancialGoals",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<string>(type: "text", nullable: false),
                    RequestId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Description = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    Category = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    TargetAmount = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    TargetDate = table.Column<DateOnly>(type: "date", nullable: true),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    Version = table.Column<long>(type: "bigint", nullable: false, defaultValue: 1L)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FinancialGoals", x => x.Id);
                    table.CheckConstraint("CK_FinancialGoals_Amount", " \"TargetAmount\" BETWEEN 0.01 AND 1000000.00 ");
                    table.CheckConstraint("CK_FinancialGoals_Category", " \"Category\" IN ('Vehicle', 'Home', 'EmergencyFund', 'Travel', 'Education', 'Technology', 'Other') ");
                    table.CheckConstraint("CK_FinancialGoals_Date", " \"TargetDate\" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31' ");
                    table.CheckConstraint("CK_FinancialGoals_Ids", " \"Id\" <> '00000000-0000-0000-0000-000000000000' AND \"RequestId\" <> '00000000-0000-0000-0000-000000000000' ");
                    table.CheckConstraint("CK_FinancialGoals_Name", "length(\"Name\") > 0 AND\n\"Name\" = btrim(\"Name\", U&'\\0009\\000A\\000B\\000C\\000D\\0020\\0085\\00A0\\1680\\2000\\2001\\2002\\2003\\2004\\2005\\2006\\2007\\2008\\2009\\200A\\2028\\2029\\202F\\205F\\3000')");
                    table.CheckConstraint("CK_FinancialGoals_Timestamps", "isfinite(\"CreatedAtUtc\") AND\n(\"UpdatedAtUtc\" IS NULL OR (isfinite(\"UpdatedAtUtc\") AND \"UpdatedAtUtc\" >= \"CreatedAtUtc\"))");
                    table.CheckConstraint("CK_FinancialGoals_Version", " \"Version\" >= 1 ");
                    table.ForeignKey(
                        name: "FK_FinancialGoals_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "GoalContributions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    GoalId = table.Column<Guid>(type: "uuid", nullable: false),
                    RequestId = table.Column<Guid>(type: "uuid", nullable: false),
                    Amount = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: true),
                    ContributionDate = table.Column<DateOnly>(type: "date", nullable: true),
                    Note = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    DeletedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GoalContributions", x => x.Id);
                    table.CheckConstraint("CK_GoalContributions_Ids", " \"Id\" <> '00000000-0000-0000-0000-000000000000' AND \"RequestId\" <> '00000000-0000-0000-0000-000000000000' ");
                    table.CheckConstraint("CK_GoalContributions_State", "(\"DeletedAtUtc\" IS NULL AND \"Amount\" IS NOT NULL AND \"Amount\" BETWEEN 0.01 AND 100000.00\n AND \"ContributionDate\" IS NOT NULL AND \"ContributionDate\" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'\n AND \"CreatedAtUtc\" IS NOT NULL AND isfinite(\"CreatedAtUtc\")\n AND (\"UpdatedAtUtc\" IS NULL OR (isfinite(\"UpdatedAtUtc\") AND \"UpdatedAtUtc\" >= \"CreatedAtUtc\")))\nOR\n(\"DeletedAtUtc\" IS NOT NULL AND isfinite(\"DeletedAtUtc\") AND \"Amount\" IS NULL\n AND \"ContributionDate\" IS NULL AND \"Note\" IS NULL AND \"CreatedAtUtc\" IS NULL AND \"UpdatedAtUtc\" IS NULL)");
                    table.ForeignKey(
                        name: "FK_GoalContributions_FinancialGoals_GoalId",
                        column: x => x.GoalId,
                        principalTable: "FinancialGoals",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "UX_FinancialGoals_UserId_RequestId",
                table: "FinancialGoals",
                columns: new[] { "UserId", "RequestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_GoalContributions_ActiveHistory",
                table: "GoalContributions",
                columns: new[] { "GoalId", "ContributionDate", "Id" },
                descending: new[] { false, true, true },
                filter: " \"DeletedAtUtc\" IS NULL ");

            migrationBuilder.CreateIndex(
                name: "UX_GoalContributions_GoalId_RequestId",
                table: "GoalContributions",
                columns: new[] { "GoalId", "RequestId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "GoalContributions");

            migrationBuilder.DropTable(
                name: "FinancialGoals");
        }
    }
}
