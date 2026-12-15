using API.Entities;
using API.Entities.FinancialGoals;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace API.Data.Configurations;

internal sealed class FinancialGoalConfiguration : IEntityTypeConfiguration<FinancialGoal>
{
    public void Configure(EntityTypeBuilder<FinancialGoal> builder)
    {
        builder.ToTable("FinancialGoals", table =>
        {
            table.HasCheckConstraint("CK_FinancialGoals_Ids",
                """ "Id" <> '00000000-0000-0000-0000-000000000000' AND "RequestId" <> '00000000-0000-0000-0000-000000000000' """);
            table.HasCheckConstraint("CK_FinancialGoals_Name", """
                length("Name") > 0 AND
                "Name" = btrim("Name", U&'\0009\000A\000B\000C\000D\0020\0085\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000')
                """);
            table.HasCheckConstraint("CK_FinancialGoals_Category",
                """ "Category" IN ('Vehicle', 'Home', 'EmergencyFund', 'Travel', 'Education', 'Technology', 'Other') """);
            table.HasCheckConstraint("CK_FinancialGoals_Amount", """ "TargetAmount" BETWEEN 0.01 AND 1000000.00 """);
            table.HasCheckConstraint("CK_FinancialGoals_Date",
                """ "TargetDate" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31' """);
            table.HasCheckConstraint("CK_FinancialGoals_Version", """ "Version" >= 1 """);
            table.HasCheckConstraint("CK_FinancialGoals_Timestamps", """
                isfinite("CreatedAtUtc") AND
                ("UpdatedAtUtc" IS NULL OR (isfinite("UpdatedAtUtc") AND "UpdatedAtUtc" >= "CreatedAtUtc"))
                """);
        });

        builder.HasKey(goal => goal.Id);
        builder.Property(goal => goal.Id).ValueGeneratedNever();
        builder.Property(goal => goal.Name).HasMaxLength(80);
        builder.Property(goal => goal.Description).HasMaxLength(500);
        builder.Property(goal => goal.Category).HasMaxLength(24);
        builder.Property(goal => goal.TargetAmount).HasPrecision(12, 2);
        builder.Property(goal => goal.Version).HasDefaultValue(1L).IsConcurrencyToken();
        builder.HasOne<AppUser>().WithMany().HasForeignKey(goal => goal.UserId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(goal => new { goal.UserId, goal.RequestId }).IsUnique()
            .HasDatabaseName("UX_FinancialGoals_UserId_RequestId");
    }
}
