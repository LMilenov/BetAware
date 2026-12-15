using API.Entities.FinancialGoals;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace API.Data.Configurations;

internal sealed class GoalContributionConfiguration : IEntityTypeConfiguration<GoalContribution>
{
    public void Configure(EntityTypeBuilder<GoalContribution> builder)
    {
        builder.ToTable("GoalContributions", table =>
        {
            table.HasCheckConstraint("CK_GoalContributions_Ids",
                """ "Id" <> '00000000-0000-0000-0000-000000000000' AND "RequestId" <> '00000000-0000-0000-0000-000000000000' """);
            table.HasCheckConstraint("CK_GoalContributions_State", """
                ("DeletedAtUtc" IS NULL AND "Amount" IS NOT NULL AND "Amount" BETWEEN 0.01 AND 100000.00
                 AND "ContributionDate" IS NOT NULL AND "ContributionDate" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'
                 AND "CreatedAtUtc" IS NOT NULL AND isfinite("CreatedAtUtc")
                 AND ("UpdatedAtUtc" IS NULL OR (isfinite("UpdatedAtUtc") AND "UpdatedAtUtc" >= "CreatedAtUtc")))
                OR
                ("DeletedAtUtc" IS NOT NULL AND isfinite("DeletedAtUtc") AND "Amount" IS NULL
                 AND "ContributionDate" IS NULL AND "Note" IS NULL AND "CreatedAtUtc" IS NULL AND "UpdatedAtUtc" IS NULL)
                """);
        });

        builder.HasKey(contribution => contribution.Id);
        builder.Property(contribution => contribution.Id).ValueGeneratedNever();
        builder.Property(contribution => contribution.Amount).HasPrecision(12, 2);
        builder.Property(contribution => contribution.Note).HasMaxLength(120);
        builder.HasOne(contribution => contribution.Goal).WithMany(goal => goal.Contributions)
            .HasForeignKey(contribution => contribution.GoalId).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(contribution => new { contribution.GoalId, contribution.RequestId }).IsUnique()
            .HasDatabaseName("UX_GoalContributions_GoalId_RequestId");
        builder.HasIndex(contribution => new { contribution.GoalId, contribution.ContributionDate, contribution.Id })
            .IsDescending(false, true, true).HasFilter(""" "DeletedAtUtc" IS NULL """)
            .HasDatabaseName("IX_GoalContributions_ActiveHistory");
    }
}
