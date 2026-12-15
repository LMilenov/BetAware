using System.Net;
using System.Net.Http.Json;
using API.Data;
using API.Entities.FinancialGoals;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;

namespace API.Tests;

public sealed partial class FinancialGoalsTests
{
    [InvestmentAllocationTests.PostgresFact]
    public async Task ConcurrentDuplicateAndConflictingCreationsSerialize()
    {
        await using var app = await StartAsync();
        var user = await CreateUser(app, "duplicates");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var connection = db.Database.GetConnectionString()!;
        var key = Guid.NewGuid();

        var results = await Compete(connection, user.Id,
            () => Send(client, HttpMethod.Post, Root, Goal(key), null),
            () => Send(client, HttpMethod.Post, Root, Goal(key), null));
        using var created = results[0];
        using var replayed = results[1];
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        Assert.Equal(HttpStatusCode.OK, replayed.StatusCode);
        Assert.Equal(S(await Json(created), "id"), S(await Json(replayed), "id"));
        var url = created.Headers.Location!.PathAndQuery;
        Assert.Equal(1, await db.FinancialGoals.CountAsync());

        var conflictKey = Guid.NewGuid();
        results = await Compete(connection, user.Id,
            () => Send(client, HttpMethod.Post, Root, Goal(conflictKey), null),
            () => Send(client, HttpMethod.Post, Root, Goal(conflictKey, "2000.00"), null));
        using var winning = results[0];
        using var conflict = results[1];
        Assert.Equal(HttpStatusCode.Created, winning.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);

        var contributionKey = Guid.NewGuid();
        results = await Compete(connection, user.Id,
            () => Send(client, HttpMethod.Post, url + "/contributions", Contribution(contributionKey), null, "1"),
            () => Send(client, HttpMethod.Post, url + "/contributions", Contribution(contributionKey), null, "1"));
        using var deposit = results[0];
        using var depositReplay = results[1];
        Assert.Equal(HttpStatusCode.Created, deposit.StatusCode);
        Assert.Equal(HttpStatusCode.OK, depositReplay.StatusCode);
        var goal = (await Json(depositReplay)).GetProperty("goal");
        Assert.Equal("20.00", S(goal, "savedAmount"));
        Assert.Equal("2", S(goal, "version"));
        Assert.Equal(1, await db.GoalContributions.CountAsync());

        var conflictingContribution = Guid.NewGuid();
        results = await Compete(connection, user.Id,
            () => Send(client, HttpMethod.Post, url + "/contributions", Contribution(conflictingContribution), null, "2"),
            () => Send(client, HttpMethod.Post, url + "/contributions", Contribution(conflictingContribution, "21.00"), null, "2"));
        using var anotherDeposit = results[0];
        using var conflictingReplay = results[1];
        Assert.Equal(HttpStatusCode.Created, anotherDeposit.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, conflictingReplay.StatusCode);
        Assert.Equal("request_id_conflict", S(await Json(conflictingReplay), "code"));
        Assert.Equal(2, await db.GoalContributions.CountAsync());
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task CapsAndVersionsAreEnforcedUnderCompetingRequests()
    {
        await using var app = await StartAsync();
        var user = await CreateUser(app, "limits");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        for (var index = 0; index < 24; index++)
            db.FinancialGoals.Add(new FinancialGoal
            {
                Id = Guid.NewGuid(), UserId = user.Id, RequestId = Guid.NewGuid(), Name = "Fixture", Category = "Other",
                TargetAmount = 1000000m, CreatedAtUtc = Now
            });
        await db.SaveChangesAsync();
        var connection = db.Database.GetConnectionString()!;

        var results = await Compete(connection, user.Id,
            () => Send(client, HttpMethod.Post, Root, Goal(Guid.NewGuid(), "1000000.00"), null),
            () => Send(client, HttpMethod.Post, Root, Goal(Guid.NewGuid()), null));
        using var created = results[0];
        using var capped = results[1];
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        Assert.Equal("goal_limit", S(await Json(capped), "code"));
        Assert.Equal(25, await db.FinancialGoals.CountAsync());
        var url = created.Headers.Location!.PathAndQuery;
        var id = (await Json(created)).GetProperty("id").GetGuid();

        for (var index = 0; index < 498; index++)
            db.GoalContributions.Add(new GoalContribution
            {
                Id = Guid.NewGuid(), GoalId = id, RequestId = Guid.NewGuid(), Amount = 100000m,
                ContributionDate = new DateOnly(2028, 2, 29), CreatedAtUtc = Now
            });
        db.GoalContributions.Add(new GoalContribution
        {
            Id = Guid.NewGuid(), GoalId = id, RequestId = Guid.NewGuid(), DeletedAtUtc = Now
        });
        await db.SaveChangesAsync();

        results = await Compete(connection, user.Id,
            () => Send(client, HttpMethod.Post, url + "/contributions", Contribution(Guid.NewGuid(), "100000.00"), null, "1"),
            () => Send(client, HttpMethod.Post, url + "/contributions", Contribution(Guid.NewGuid(), "100000.00"), null, "1"));
        using var lastSlot = results[0];
        using var stale = results[1];
        Assert.Equal(HttpStatusCode.Created, lastSlot.StatusCode);
        Assert.Equal(HttpStatusCode.PreconditionFailed, stale.StatusCode);
        Assert.Equal("49900000.00", S((await Json(lastSlot)).GetProperty("goal"), "savedAmount"));
        using var beyond = await Send(client, HttpMethod.Post, url + "/contributions", Contribution(Guid.NewGuid()), 409, "2");
        Assert.Equal("contribution_limit", S(await Json(beyond), "code"));
        Assert.Equal(500, await db.GoalContributions.CountAsync(entry => entry.GoalId == id));

        results = await Compete(connection, user.Id,
            () => Send(client, HttpMethod.Put, url, GoalEdit("2.00", "First"), null, "2"),
            () => Send(client, HttpMethod.Put, url, GoalEdit("3.00", "Second"), null, "2"));
        using var updated = results[0];
        using var conflictingEdit = results[1];
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        Assert.Equal("3", S(await Json(updated), "version"));
        Assert.Equal(HttpStatusCode.PreconditionFailed, conflictingEdit.StatusCode);
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task ConcurrentCorrectionGoalDeletionAndAccountDeletionPreserveOwnership()
    {
        await using var app = await StartAsync();
        var user = await CreateUser(app, "deletions");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var connection = db.Database.GetConnectionString()!;
        using var created = await Send(client, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
        var url = created.Headers.Location!.PathAndQuery;
        using var added = await Send(client, HttpMethod.Post, url + "/contributions", Contribution(Guid.NewGuid()), 201, "1");
        var entryUrl = added.Headers.Location!.PathAndQuery;

        var results = await Compete(connection, user.Id,
            () => Send(client, HttpMethod.Put, entryUrl, ContributionEdit("30.00"), null, "2"),
            () => Send(client, HttpMethod.Delete, entryUrl, null, null, "2"));
        using var corrected = results[0];
        using var staleDelete = results[1];
        Assert.Equal(HttpStatusCode.OK, corrected.StatusCode);
        Assert.Equal(HttpStatusCode.PreconditionFailed, staleDelete.StatusCode);

        results = await Compete(connection, user.Id,
            () => Send(client, HttpMethod.Delete, url, null, null, "3"),
            () => Send(client, HttpMethod.Put, entryUrl, ContributionEdit("40.00"), null, "3"));
        using var deleted = results[0];
        using var missing = results[1];
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Empty(await db.GoalContributions.AsNoTracking().ToListAsync());

        using var next = await Send(client, HttpMethod.Post, Root, Goal(Guid.NewGuid()), 201);
        var nextUrl = next.Headers.Location!.PathAndQuery;
        using var deposit = await Send(client, HttpMethod.Post, nextUrl + "/contributions", Contribution(Guid.NewGuid()), 201, "1");
        await using var blocker = new NpgsqlConnection(connection);
        await blocker.OpenAsync();
        await using var transaction = await blocker.BeginTransactionAsync();
        // Leave the account delete uncommitted so the HTTP JWT check sees the prior snapshot.
        await using (var delete = new NpgsqlCommand("""DELETE FROM "AspNetUsers" WHERE "Id" = $1""", blocker, transaction))
        {
            delete.Parameters.AddWithValue(user.Id);
            Assert.Equal(1, await delete.ExecuteNonQueryAsync());
        }
        var pending = Send(client, HttpMethod.Post, nextUrl + "/contributions", Contribution(Guid.NewGuid()), null, "2");
        await WaitForBlockedWrites(connection, 1);
        await transaction.CommitAsync();
        using var rejected = await pending;
        Assert.Equal(HttpStatusCode.Unauthorized, rejected.StatusCode);
        Assert.False(await db.FinancialGoals.AnyAsync());
        Assert.False(await db.GoalContributions.AnyAsync());
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task LockTimeoutReturnsSafeBusyResponseWithoutWriting()
    {
        await using var app = await StartAsync();
        var user = await CreateUser(app, "busy");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var blocker = new NpgsqlConnection(db.Database.GetConnectionString());
        await blocker.OpenAsync();
        await using var transaction = await blocker.BeginTransactionAsync();
        await LockOwner(blocker, transaction, user.Id);

        var write = Send(client, HttpMethod.Post, Root, Goal(Guid.NewGuid()), null);
        await WaitForBlockedWrites(blocker.ConnectionString, 1);
        using var busy = await write.WaitAsync(TimeSpan.FromSeconds(7));
        Assert.Equal(HttpStatusCode.ServiceUnavailable, busy.StatusCode);
        Assert.Equal("write_busy", S(await Json(busy), "code"));
        await transaction.RollbackAsync();
        Assert.False(await db.FinancialGoals.AnyAsync());
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task CanceledWaitingWriteLeavesNoGoal()
    {
        await using var app = await StartAsync();
        var user = await CreateUser(app, "cancellation");
        using var client = await TransactionValidationTests.SignInAsync(app, user);
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var connection = db.Database.GetConnectionString()!;
        await using var blocker = new NpgsqlConnection(connection);
        await blocker.OpenAsync();
        await using var transaction = await blocker.BeginTransactionAsync();
        await LockOwner(blocker, transaction, user.Id);

        using var cancellation = new CancellationTokenSource();
        var creation = client.PostAsJsonAsync(Root, Goal(Guid.NewGuid()), cancellation.Token);
        await WaitForBlockedWrites(connection, 1);
        cancellation.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () => await creation);
        await transaction.RollbackAsync();
        Assert.False(await db.FinancialGoals.AnyAsync());
    }

    private static async Task<HttpResponseMessage[]> Compete(string connection, string owner,
        Func<Task<HttpResponseMessage>> first, Func<Task<HttpResponseMessage>> second)
    {
        await using var blocker = new NpgsqlConnection(connection);
        await blocker.OpenAsync();
        await using var transaction = await blocker.BeginTransactionAsync();
        await LockOwner(blocker, transaction, owner);
        var pendingFirst = first();
        await WaitForBlockedWrites(connection, 1);
        var pendingSecond = second();
        await WaitForBlockedWrites(connection, 2);
        await transaction.CommitAsync();
        return await Task.WhenAll(pendingFirst, pendingSecond);
    }

    private static async Task LockOwner(NpgsqlConnection connection, NpgsqlTransaction transaction, string owner)
    {
        await using var command = new NpgsqlCommand(
            """SELECT "Id" FROM "AspNetUsers" WHERE "Id" = $1 FOR UPDATE""", connection, transaction);
        command.Parameters.AddWithValue(owner);
        Assert.Equal(owner, await command.ExecuteScalarAsync());
    }

    private static async Task WaitForBlockedWrites(string connection, int count)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromMilliseconds(1500));
        await using var observer = new NpgsqlConnection(connection);
        await observer.OpenAsync(deadline.Token);
        const string query = """
            SELECT count(*) FROM pg_stat_activity
            WHERE datname = current_database() AND pid <> pg_backend_pid()
              AND wait_event_type = 'Lock' AND query LIKE '%FOR NO KEY UPDATE%'
            """;
        while (true)
        {
            await using var command = new NpgsqlCommand(query, observer);
            if ((long)(await command.ExecuteScalarAsync(deadline.Token))! >= count)
                return;
            await Task.Delay(10, deadline.Token);
        }
    }
}
