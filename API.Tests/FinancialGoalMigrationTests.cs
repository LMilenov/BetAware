using System.Security.Cryptography;
using API.Data;
using API.Entities;
using API.Entities.Alternatives;
using API.Entities.FinancialGoals;
using API.Entities.Investments;
using API.Enums;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Xunit;

namespace API.Tests;

public sealed class FinancialGoalMigrationTests
{
    private const string Previous = "20261207102058_PersistAccountProtectionKeys";
    private static readonly DateTimeOffset Now = new(2028, 3, 1, 0, 0, 0, TimeSpan.Zero);

    [InvestmentAllocationTests.PostgresFact]
    public async Task FreshMigrationCreatesOnlyTheExpectedGoalsSchema()
    {
        await using var db = CreateDatabase();
        Assert.False(db.Database.HasPendingModelChanges());
        await db.Database.MigrateAsync();
        var migrations = (await db.Database.GetAppliedMigrationsAsync()).ToArray();
        Assert.Equal(6, migrations.Length);
        Assert.Equal(Previous, migrations[^2]);
        Assert.EndsWith("_AddFinancialGoals", migrations[^1]);

        var columns = await db.Database.SqlQuery<string>($"""
            SELECT table_name || '.' || column_name || ':' || data_type || ':' || is_nullable ||
                   CASE WHEN numeric_precision IS NULL OR data_type <> 'numeric' THEN ''
                        ELSE ':' || numeric_precision::text || ':' || numeric_scale::text END AS "Value"
            FROM information_schema.columns WHERE table_schema = 'public'
              AND table_name IN ('FinancialGoals', 'GoalContributions')
            ORDER BY table_name, ordinal_position
            """).ToListAsync();
        Assert.Equal(new[]
        {
            "FinancialGoals.Id:uuid:NO", "FinancialGoals.UserId:text:NO", "FinancialGoals.RequestId:uuid:NO",
            "FinancialGoals.Name:character varying:NO", "FinancialGoals.Description:character varying:YES",
            "FinancialGoals.Category:character varying:NO", "FinancialGoals.TargetAmount:numeric:NO:12:2",
            "FinancialGoals.TargetDate:date:YES", "FinancialGoals.CreatedAtUtc:timestamp with time zone:NO",
            "FinancialGoals.UpdatedAtUtc:timestamp with time zone:YES", "FinancialGoals.Version:bigint:NO",
            "GoalContributions.Id:uuid:NO", "GoalContributions.GoalId:uuid:NO", "GoalContributions.RequestId:uuid:NO",
            "GoalContributions.Amount:numeric:YES:12:2", "GoalContributions.ContributionDate:date:YES",
            "GoalContributions.Note:character varying:YES", "GoalContributions.CreatedAtUtc:timestamp with time zone:YES",
            "GoalContributions.UpdatedAtUtc:timestamp with time zone:YES", "GoalContributions.DeletedAtUtc:timestamp with time zone:YES"
        }, columns);

        var indexes = await db.Database.SqlQuery<string>($"""
            SELECT indexdef AS "Value" FROM pg_indexes WHERE schemaname = 'public'
              AND tablename IN ('FinancialGoals', 'GoalContributions')
            """).ToListAsync();
        Assert.Equal(5, indexes.Count);
        Assert.Contains(indexes, definition => definition.Contains("""("UserId", "RequestId")""") &&
            definition.Contains("CREATE UNIQUE INDEX"));
        Assert.Contains(indexes, definition => definition.Contains("""("GoalId", "RequestId")""") &&
            definition.Contains("CREATE UNIQUE INDEX"));
        Assert.Contains(indexes, definition => definition.Contains("""("GoalId", "ContributionDate" DESC, "Id" DESC) WHERE ("DeletedAtUtc" IS NULL)"""));

        var foreignKeys = await db.Database.SqlQuery<string>($"""
            SELECT conname || ':' || confdeltype::text AS "Value" FROM pg_constraint
            WHERE conname IN ('FK_FinancialGoals_AspNetUsers_UserId', 'FK_GoalContributions_FinancialGoals_GoalId')
            """).ToListAsync();
        Assert.Equal(new[] { "FK_FinancialGoals_AspNetUsers_UserId:c", "FK_GoalContributions_FinancialGoals_GoalId:c" },
            foreignKeys.Order(StringComparer.Ordinal));
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task UpgradeDownAndReapplyPreserveAllExistingDataAndSchema()
    {
        await using var db = CreateDatabase();
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(Previous);
        Assert.Equal(5, (await db.Database.GetAppliedMigrationsAsync()).Count());

        var user = new AppUser { UserName = "synthetic", NormalizedUserName = "SYNTHETIC", SecurityStamp = "synthetic-stamp" };
        var fixturePassword = Convert.ToHexString(RandomNumberGenerator.GetBytes(18));
        var hasher = new PasswordHasher<AppUser>();
        user.PasswordHash = hasher.HashPassword(user, fixturePassword);
        db.Users.Add(user);
        db.GamblingTransactions.Add(new GamblingTransaction
        {
            UserId = user.Id, Amount = 12.34m, TransactionDate = Now.UtcDateTime,
            CreatedAt = Now.UtcDateTime, Type = TransactionType.Loss, Category = GamblingCategory.Casino
        });
        db.Alternatives.Add(new Alternative { Name = "Synthetic alternative", Category = "Test", Price = 23.45m });
        db.InvestmentScenarios.Add(new InvestmentScenario
        {
            Name = "Synthetic investment", MinimumAmount = 34.56m, InvestmentIncrement = 34.56m, AnnualReturnRate = 3.25m
        });
        using var aes = Aes.Create();
        var encrypted = aes.EncryptCbc("Synthetic key payload"u8, aes.IV);
        db.AccountProtectionKeys.Add(new AccountProtectionKey
        {
            Xml = $"<key><encryptedSecret>{Convert.ToBase64String(encrypted)}</encryptedSecret></key>"
        });
        await db.SaveChangesAsync();
        var originalSchema = await ExistingColumns(db);
        var originalData = await ExistingData(db);

        await migrator.MigrateAsync();
        Assert.Equal(6, (await db.Database.GetAppliedMigrationsAsync()).Count());
        Assert.Equal(originalSchema, await ExistingColumns(db));
        Assert.Equal(originalData, await ExistingData(db));
        var existing = await db.Users.AsNoTracking().SingleAsync();
        Assert.Equal(PasswordVerificationResult.Success, hasher.VerifyHashedPassword(existing, existing.PasswordHash!, fixturePassword));

        var goal = NewGoal(user.Id);
        db.FinancialGoals.Add(goal);
        db.GoalContributions.Add(NewContribution(goal.Id));
        await db.SaveChangesAsync();

        await migrator.MigrateAsync(Previous);
        db.ChangeTracker.Clear();
        Assert.Equal(5, (await db.Database.GetAppliedMigrationsAsync()).Count());
        Assert.True(await db.Database.SqlQuery<bool>($"""
            SELECT to_regclass('public."FinancialGoals"') IS NULL
               AND to_regclass('public."GoalContributions"') IS NULL AS "Value"
            """).SingleAsync());
        Assert.Equal(originalSchema, await ExistingColumns(db));
        Assert.Equal(originalData, await ExistingData(db));

        await migrator.MigrateAsync();
        Assert.Equal(6, (await db.Database.GetAppliedMigrationsAsync()).Count());
        Assert.Equal(originalSchema, await ExistingColumns(db));
        Assert.Equal(originalData, await ExistingData(db));
        Assert.Empty(await db.FinancialGoals.ToListAsync());
        Assert.Empty(await db.GoalContributions.ToListAsync());
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task PostgreSqlRejectsInvalidRowsAndCascadesActiveAndDeletedContributions()
    {
        await using var db = CreateDatabase();
        await db.Database.MigrateAsync();
        var user = new AppUser { UserName = "constraints-synthetic" };
        db.Users.Add(user);
        await db.SaveChangesAsync();

        var goal = NewGoal(user.Id);
        db.FinancialGoals.Add(goal);
        await db.SaveChangesAsync();

        foreach (var column in new[] { "Amount", "ContributionDate", "CreatedAtUtc" })
        {
            var entry = NewContribution(goal.Id);
            switch (column)
            {
                case "Amount": entry.Amount = null; break;
                case "ContributionDate": entry.ContributionDate = null; break;
                case "CreatedAtUtc": entry.CreatedAtUtc = null; break;
            }
            await Rejected(db, entry, PostgresErrorCodes.CheckViolation, "CK_GoalContributions_State");
        }

        var negative = NewContribution(goal.Id);
        negative.Amount = -0.01m;
        await Rejected(db, negative, PostgresErrorCodes.CheckViolation, "CK_GoalContributions_State");
        var improperDelete = NewContribution(goal.Id);
        improperDelete.DeletedAtUtc = Now;
        await Rejected(db, improperDelete, PostgresErrorCodes.CheckViolation, "CK_GoalContributions_State");
        await Rejected(db, NewContribution(Guid.NewGuid()), PostgresErrorCodes.ForeignKeyViolation,
            "FK_GoalContributions_FinancialGoals_GoalId");
        var badGoal = NewGoal(user.Id);
        badGoal.Name = " bad ";
        await Rejected(db, badGoal, PostgresErrorCodes.CheckViolation, "CK_FinancialGoals_Name");
        var duplicateGoal = NewGoal(user.Id);
        duplicateGoal.RequestId = goal.RequestId;
        await Rejected(db, duplicateGoal, PostgresErrorCodes.UniqueViolation, "UX_FinancialGoals_UserId_RequestId");

        var active = NewContribution(goal.Id);
        db.GoalContributions.Add(active);
        var marker = NewContribution(goal.Id);
        marker.Remove(Now);
        db.GoalContributions.Add(marker);
        await db.SaveChangesAsync();
        var duplicate = NewContribution(goal.Id);
        duplicate.RequestId = marker.RequestId;
        await Rejected(db, duplicate, PostgresErrorCodes.UniqueViolation, "UX_GoalContributions_GoalId_RequestId");
        await db.Users.Where(row => row.Id == user.Id).ExecuteDeleteAsync();
        Assert.Empty(await db.FinancialGoals.ToListAsync());
        Assert.Empty(await db.GoalContributions.ToListAsync());
    }

    private static async Task Rejected(AppDbContext db, object entry, string state, string constraint)
    {
        db.Add(entry);
        var error = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
        var postgres = Assert.IsType<PostgresException>(error.InnerException);
        Assert.Equal(state, postgres.SqlState);
        Assert.Equal(constraint, postgres.ConstraintName);
        db.ChangeTracker.Clear();
    }

    private static AppDbContext CreateDatabase() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(FinancialGoalsTests.Connection("goalmigration")).Options);

    private static FinancialGoal NewGoal(string owner) => new()
    {
        Id = Guid.NewGuid(), UserId = owner, RequestId = Guid.NewGuid(), Name = "Synthetic goal",
        Category = "Other", TargetAmount = 100.00m, CreatedAtUtc = Now
    };

    private static GoalContribution NewContribution(Guid goal) => new()
    {
        Id = Guid.NewGuid(), GoalId = goal, RequestId = Guid.NewGuid(), Amount = 50.00m,
        ContributionDate = new DateOnly(2028, 2, 29), CreatedAtUtc = Now
    };

    private static Task<List<string>> ExistingColumns(AppDbContext db) => db.Database.SqlQuery<string>($"""
        SELECT table_name || ':' || column_name || ':' || udt_name || ':' || is_nullable ||
               ':' || COALESCE(column_default, '') AS "Value" FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name NOT IN ('FinancialGoals', 'GoalContributions')
        ORDER BY table_name, ordinal_position
        """).ToListAsync();

    private static Task<List<string>> ExistingData(AppDbContext db) => db.Database.SqlQuery<string>($"""
        SELECT to_jsonb(row)::text AS "Value" FROM "AspNetUsers" row
        UNION ALL SELECT to_jsonb(row)::text FROM "GamblingTransactions" row
        UNION ALL SELECT to_jsonb(row)::text FROM "Alternatives" row
        UNION ALL SELECT to_jsonb(row)::text FROM "InvestmentScenarios" row
        UNION ALL SELECT to_jsonb(row)::text FROM "AccountProtectionKeys" row
        ORDER BY "Value"
        """).ToListAsync();
}
