using System.Data;
using System.Globalization;
using API.Data;
using API.DTOs.FinancialGoals;
using API.Entities.FinancialGoals;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Primitives;
using Npgsql;

namespace API.Services;

public sealed class FinancialGoalsService(AppDbContext db)
{
    internal const int MaximumGoals = 25;
    internal const int MaximumContributions = 500;

    private sealed record GoalRow(FinancialGoal Goal, decimal Saved);

    private IQueryable<GoalRow> Goals(string owner, Guid? id = null)
    {
        var owned = db.FinancialGoals.AsNoTracking().Where(goal => goal.UserId == owner);
        if (id is { } goalId)
            owned = owned.Where(goal => goal.Id == goalId);
        var sums = db.GoalContributions.Where(entry => entry.DeletedAtUtc == null && entry.Goal.UserId == owner)
            .GroupBy(entry => entry.GoalId)
            .Select(entries => new { GoalId = entries.Key, Saved = entries.Sum(entry => entry.Amount) });
        return from goal in owned
               join sum in sums on goal.Id equals sum.GoalId into matches
               from sum in matches.DefaultIfEmpty()
               orderby goal.CreatedAtUtc descending, goal.Id descending
               select new GoalRow(goal, sum.Saved ?? 0m);
    }

    private IQueryable<GoalContribution> ActiveEntries(string owner, Guid goalId) =>
        db.GoalContributions.AsNoTracking().Where(entry =>
            entry.GoalId == goalId && entry.Goal.UserId == owner && entry.DeletedAtUtc == null);

    internal async Task<FinancialGoalListDto> ListAsync(string owner, DateOnly today, CancellationToken ct)
    {
        var rows = await Goals(owner).Take(MaximumGoals).ToListAsync(ct);
        return new(rows.Select(row => Present(row.Goal, row.Saved, today))
            .OrderBy(goal => goal.Status == "Completed").ToArray());
    }

    internal async Task<FinancialGoalDto> GetAsync(string owner, Guid id, DateOnly today, CancellationToken ct)
    {
        var row = await Goals(owner, id).SingleOrDefaultAsync(ct)
            ?? throw GoalApiException.Missing();
        return Present(row.Goal, row.Saved, today);
    }

    internal async Task<GoalDashboardSummaryDto> SummaryAsync(string owner, DateOnly today, CancellationToken ct)
    {
        var goals = (await ListAsync(owner, today, ct)).Items;
        var unfinished = goals.Where(goal => goal.Status != "Completed").ToArray();
        // Keep the database's descending creation/UUID order for ties.
        var featured = unfinished.Where(goal => goal.TargetDate >= today)
            .OrderBy(goal => goal.TargetDate).FirstOrDefault() ?? unfinished.FirstOrDefault();
        return new(unfinished.Length, unfinished.Count(goal => goal.Status == "Overdue"),
            goals.Count - unfinished.Length, today, featured);
    }

    internal async Task<GoalContributionDto> GetContributionAsync(string owner, Guid goalId, Guid id, CancellationToken ct)
    {
        var entry = await ActiveEntries(owner, goalId).SingleOrDefaultAsync(entry => entry.Id == id, ct)
            ?? throw GoalApiException.Missing();
        return Present(entry);
    }

    internal async Task<GoalContributionPageDto> HistoryAsync(string owner, Guid goalId, int pageSize, string? cursor,
        CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var version = await db.FinancialGoals.AsNoTracking()
            .Where(goal => goal.Id == goalId && goal.UserId == owner)
            .Select(goal => (long?)goal.Version).SingleOrDefaultAsync(ct) ?? throw GoalApiException.Missing();
        var scope = FinancialGoalHistoryCursor.CreateScope(owner, goalId, pageSize);
        var query = ActiveEntries(owner, goalId);
        if (cursor is not null)
        {
            var key = FinancialGoalHistoryCursor.Decode(cursor, scope)
                ?? throw new GoalApiException(400, "invalid_cursor", "Enter a valid contribution history cursor.");
            if (key.Version != version)
                throw new GoalApiException(409, "history_changed", "Contribution history changed. Reload the first page.");

            query = db.GoalContributions.FromSql($"""
                SELECT entry.* FROM "GoalContributions" AS entry
                JOIN "FinancialGoals" AS goal ON goal."Id" = entry."GoalId"
                WHERE entry."GoalId" = {goalId} AND goal."UserId" = {owner}
                  AND entry."DeletedAtUtc" IS NULL
                  AND (entry."ContributionDate", entry."Id") < ({key.Day}, {key.Id})
                """).AsNoTracking();
        }
        var entries = await query.OrderByDescending(entry => entry.ContributionDate).ThenByDescending(entry => entry.Id)
            .Take(pageSize + 1).ToListAsync(ct);
        await transaction.CommitAsync(ct);

        string? next = null;
        if (entries.Count > pageSize)
        {
            var last = entries[pageSize - 1];
            next = new FinancialGoalHistoryCursor(1, version, scope, last.ContributionDate!.Value, last.Id).Encode();
        }
        return new(entries.Take(pageSize).Select(Present).ToArray(), next, FinancialGoalHistoryCursor.FormatVersion(version));
    }

    internal Task<(FinancialGoalDto Value, bool Created)> CreateAsync(string owner, CreateFinancialGoalDto input,
        DateOnly today, DateTimeOffset now, CancellationToken ct) => WriteAsync(owner, async () =>
    {
        var requestId = Guid.Parse(input.RequestId!);
        var definition = GoalDefinition.From(input);
        var existing = await db.FinancialGoals.SingleOrDefaultAsync(goal => goal.UserId == owner && goal.RequestId == requestId, ct);
        if (existing is not null)
        {
            if (existing.UpdatedAtUtc is not null || !definition.Matches(existing))
                throw GoalApiException.ReplayConflict();
            return (await CurrentAsync(existing, today, ct), false);
        }
        if (await db.FinancialGoals.CountAsync(goal => goal.UserId == owner, ct) >= MaximumGoals)
            throw new GoalApiException(409, "goal_limit", "The account has reached the goal limit.");

        var goal = new FinancialGoal { Id = Guid.NewGuid(), UserId = owner, RequestId = requestId, CreatedAtUtc = now };
        definition.Apply(goal);
        db.FinancialGoals.Add(goal);
        await db.SaveChangesAsync(ct);
        return (Present(goal, 0m, today), true);
    }, ct, retryUnique: true);

    internal Task<FinancialGoalDto> UpdateAsync(string owner, Guid id, UpdateFinancialGoalDto input,
        StringValues token, DateOnly today, DateTimeOffset now, CancellationToken ct) => WriteAsync(owner, async () =>
    {
        var goal = await LockGoalAsync(owner, id, ct);
        Match(goal, ReadVersion(token));
        var definition = GoalDefinition.From(input);
        if (!definition.Matches(goal))
        {
            definition.Apply(goal);
            goal.UpdatedAtUtc = Later(now, goal.UpdatedAtUtc ?? goal.CreatedAtUtc);
            Advance(goal);
            await db.SaveChangesAsync(ct);
        }
        return await CurrentAsync(goal, today, ct);
    }, ct);

    internal Task<bool> DeleteAsync(string owner, Guid id, StringValues token, CancellationToken ct) =>
        WriteAsync(owner, async () =>
        {
            var goal = await LockGoalAsync(owner, id, ct);
            Match(goal, ReadVersion(token));
            db.FinancialGoals.Remove(goal);
            await db.SaveChangesAsync(ct);
            return true;
        }, ct);

    internal Task<(GoalContributionMutationDto Value, bool Created)> CreateContributionAsync(string owner, Guid goalId,
        CreateGoalContributionDto input, StringValues token, DateOnly today, DateTimeOffset now, CancellationToken ct) =>
        WriteAsync(owner, async () =>
        {
            var goal = await LockGoalAsync(owner, goalId, ct);
            var expected = ReadVersion(token);
            var definition = ContributionDefinition.From(input);
            var requestId = Guid.Parse(input.RequestId!);
            var existing = await db.GoalContributions.SingleOrDefaultAsync(entry =>
                entry.GoalId == goal.Id && entry.RequestId == requestId, ct);
            if (existing is not null)
            {
                if (existing.DeletedAtUtc is not null || existing.UpdatedAtUtc is not null || !definition.Matches(existing))
                    throw GoalApiException.ReplayConflict();
                return (new GoalContributionMutationDto(await CurrentAsync(goal, today, ct), Present(existing)), false);
            }

            Match(goal, expected);
            definition.CheckCalendar(today);
            if (await db.GoalContributions.CountAsync(entry => entry.GoalId == goal.Id, ct) >= MaximumContributions)
                throw new GoalApiException(409, "contribution_limit", "This goal has reached its lifetime contribution limit.");

            var entry = new GoalContribution { Id = Guid.NewGuid(), GoalId = goal.Id, RequestId = requestId, CreatedAtUtc = now };
            definition.Apply(entry);
            db.GoalContributions.Add(entry);
            Advance(goal);
            await db.SaveChangesAsync(ct);
            return (new GoalContributionMutationDto(await CurrentAsync(goal, today, ct), Present(entry)), true);
        }, ct, retryUnique: true);

    internal Task<GoalContributionMutationDto> UpdateContributionAsync(string owner, Guid goalId, Guid id,
        UpdateGoalContributionDto input, StringValues token, DateOnly today, DateTimeOffset now, CancellationToken ct) =>
        WriteAsync(owner, async () =>
        {
            var goal = await LockGoalAsync(owner, goalId, ct);
            var entry = await FindActiveAsync(goal.Id, id, ct);
            Match(goal, ReadVersion(token));
            var definition = ContributionDefinition.From(input);
            definition.CheckCalendar(today);
            if (!definition.Matches(entry))
            {
                definition.Apply(entry);
                entry.UpdatedAtUtc = Later(now, entry.UpdatedAtUtc ?? entry.CreatedAtUtc!.Value);
                Advance(goal);
                await db.SaveChangesAsync(ct);
            }
            return new GoalContributionMutationDto(await CurrentAsync(goal, today, ct), Present(entry));
        }, ct);

    internal Task<FinancialGoalDto> DeleteContributionAsync(string owner, Guid goalId, Guid id, StringValues token,
        DateOnly today, DateTimeOffset now, CancellationToken ct) => WriteAsync(owner, async () =>
    {
        var goal = await LockGoalAsync(owner, goalId, ct);
        var entry = await FindActiveAsync(goal.Id, id, ct);
        Match(goal, ReadVersion(token));
        entry.Remove(Later(now, entry.UpdatedAtUtc ?? entry.CreatedAtUtc!.Value));
        Advance(goal);
        await db.SaveChangesAsync(ct);
        return await CurrentAsync(goal, today, ct);
    }, ct);

    private async Task<T> WriteAsync<T>(string owner, Func<Task<T>> write, CancellationToken ct, bool retryUnique = false)
    {
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
            await db.Database.ExecuteSqlRawAsync("SET LOCAL lock_timeout = '2s'; SET LOCAL statement_timeout = '5s';", ct);
            var locked = await db.Database.SqlQuery<string>($"""
                SELECT "Id" AS "Value" FROM "AspNetUsers" WHERE "Id" = {owner} FOR NO KEY UPDATE
                """).ToListAsync(ct);
            if (locked.Count == 0)
                throw new GoalApiException(401, "invalid_session", "Authentication is required.");

            var result = await write();
            await transaction.CommitAsync(ct);
            return result;
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new GoalApiException(412, "version_conflict", "The goal changed. Reload it before continuing.");
        }
        catch (DbUpdateException error) when (retryUnique && error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: "UX_FinancialGoals_UserId_RequestId" or "UX_GoalContributions_GoalId_RequestId"
        })
        {
            // The first transaction has been disposed and rolled back before re-reading the winning row.
            db.ChangeTracker.Clear();
            return await WriteAsync(owner, write, ct);
        }
        catch (Exception error) when (!ct.IsCancellationRequested && IsWriteBusy(error))
        {
            throw new GoalApiException(503, "write_busy", "This goal could not be updated right now. Try again.");
        }
    }

    private static bool IsWriteBusy(Exception error) =>
        (error as PostgresException ?? error.InnerException as PostgresException)?.SqlState is
            PostgresErrorCodes.LockNotAvailable or PostgresErrorCodes.QueryCanceled or PostgresErrorCodes.DeadlockDetected;

    private async Task<FinancialGoal> LockGoalAsync(string owner, Guid id, CancellationToken ct)
    {
        var locked = await db.FinancialGoals.FromSql($"""
            SELECT * FROM "FinancialGoals" WHERE "Id" = {id} AND "UserId" = {owner} FOR NO KEY UPDATE
            """).ToListAsync(ct);
        return locked.SingleOrDefault() ?? throw GoalApiException.Missing();
    }

    private async Task<GoalContribution> FindActiveAsync(Guid goal, Guid id, CancellationToken ct) =>
        await db.GoalContributions.SingleOrDefaultAsync(entry => entry.GoalId == goal && entry.Id == id &&
            entry.DeletedAtUtc == null, ct) ?? throw GoalApiException.Missing();

    private async Task<FinancialGoalDto> CurrentAsync(FinancialGoal goal, DateOnly today, CancellationToken ct)
    {
        var saved = await db.GoalContributions.Where(entry => entry.GoalId == goal.Id && entry.DeletedAtUtc == null)
            .SumAsync(entry => entry.Amount, ct) ?? 0m;
        return Present(goal, saved, today);
    }

    private static long ReadVersion(StringValues token)
    {
        if (token.Count == 0)
            throw new GoalApiException(428, "precondition_required", "Send the current goal version in If-Match.");
        if (token.Count != 1 || token[0] is not { Length: >= 3 and <= 21 } value ||
            value[0] != '"' || value[^1] != '"' || value[1] == '0' ||
            !long.TryParse(value.AsSpan(1, value.Length - 2), NumberStyles.None, CultureInfo.InvariantCulture, out var version) ||
            version <= 0 || !value.AsSpan(1, value.Length - 2).SequenceEqual(FinancialGoalHistoryCursor.FormatVersion(version)))
            throw new GoalApiException(400, "invalid_precondition", "Send one strong goal version in If-Match.");
        return version;
    }

    private static void Match(FinancialGoal goal, long expected)
    {
        if (goal.Version != expected)
            throw new GoalApiException(412, "version_conflict", "The goal changed. Reload it before continuing.");
    }

    private static void Advance(FinancialGoal goal)
    {
        if (goal.Version == long.MaxValue)
            throw new GoalApiException(409, "version_limit", "This goal cannot accept further changes.");
        goal.Version++;
    }

    private static DateTimeOffset Later(DateTimeOffset first, DateTimeOffset second) => first >= second ? first : second;

    private static FinancialGoalDto Present(FinancialGoal goal, decimal saved, DateOnly today)
    {
        var progress = GoalProgress.Calculate(goal.TargetAmount, saved, goal.TargetDate, today);
        return new(goal.Id, goal.Name, goal.Description, goal.Category, GoalProgress.Money(goal.TargetAmount),
            goal.TargetDate, ApplicationCurrency.Code, GoalProgress.Money(progress.Saved), GoalProgress.Money(progress.Remaining),
            GoalProgress.Money(progress.Percent), progress.RequiredMonthlySavings is { } monthly ? GoalProgress.Money(monthly) : null,
            progress.DaysRemaining, progress.Status, today, goal.CreatedAtUtc, goal.UpdatedAtUtc,
            FinancialGoalHistoryCursor.FormatVersion(goal.Version));
    }

    private static GoalContributionDto Present(GoalContribution entry) =>
        new(entry.Id, entry.GoalId, GoalProgress.Money(entry.Amount!.Value), ApplicationCurrency.Code,
            entry.ContributionDate!.Value, entry.Note, entry.CreatedAtUtc!.Value, entry.UpdatedAtUtc);

    private sealed record GoalDefinition(string Name, string? Description, string Category, decimal Target, DateOnly? Date)
    {
        internal static GoalDefinition From(UpdateFinancialGoalDto input) =>
            new(GoalInput.Text(input.Name)!, GoalInput.Text(input.Description), input.Category!,
                GoalInput.Money(input.TargetAmount!), input.TargetDate is { } date ? GoalInput.Date(date) : null);

        internal bool Matches(FinancialGoal goal) =>
            goal.Name == Name && goal.Description == Description && goal.Category == Category &&
            goal.TargetAmount == Target && goal.TargetDate == Date;

        internal void Apply(FinancialGoal goal)
        {
            goal.Name = Name;
            goal.Description = Description;
            goal.Category = Category;
            goal.TargetAmount = Target;
            goal.TargetDate = Date;
        }
    }

    private sealed record ContributionDefinition(decimal Amount, DateOnly Date, string? Note)
    {
        internal static ContributionDefinition From(UpdateGoalContributionDto input) =>
            new(GoalInput.Money(input.Amount!), GoalInput.Date(input.ContributionDate!), GoalInput.Text(input.Note));

        internal void CheckCalendar(DateOnly today)
        {
            if (Date > today)
                throw new GoalApiException(400, "invalid_contribution_date", "Contribution date cannot be in the future.", "contributionDate");
        }

        internal bool Matches(GoalContribution entry) =>
            entry.Amount == Amount && entry.ContributionDate == Date && entry.Note == Note;

        internal void Apply(GoalContribution entry)
        {
            entry.Amount = Amount;
            entry.ContributionDate = Date;
            entry.Note = Note;
        }
    }
}

internal sealed class GoalApiException(int status, string code, string title, string? field = null) : Exception(title)
{
    internal int Status { get; } = status;
    internal string Code { get; } = code;
    internal string? Field { get; } = field;

    internal static GoalApiException Missing() => new(404, "resource_not_found", "The requested resource was not found.");
    internal static GoalApiException ReplayConflict() => new(409, "request_id_conflict", "This request ID has already been used.");
}
