using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Text;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace API.DTOs.FinancialGoals;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class UpdateFinancialGoalDto : IValidatableObject
{
    public string? Name { get; init; }
    public string? Description { get; init; }
    public string? Category { get; init; }
    public string? TargetAmount { get; init; }
    public string? TargetDate { get; init; }

    public virtual IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (!GoalInput.ValidText(Name, 80, required: true))
            yield return new("Enter a name of 1–80 characters.", [nameof(Name)]);
        if (!GoalInput.ValidText(Description, 500))
            yield return new("Enter a description of at most 500 characters.", [nameof(Description)]);
        if (Category is not ("Vehicle" or "Home" or "EmergencyFund" or "Travel" or "Education" or "Technology" or "Other"))
            yield return new("Select a supported goal category.", [nameof(Category)]);
        if (!GoalInput.ValidMoney(TargetAmount, 1000000m))
            yield return new("Enter a target amount from 0.01 to 1000000.00 with exactly two decimal places.", [nameof(TargetAmount)]);
        if (TargetDate is not null && !GoalInput.ValidDate(TargetDate))
            yield return new("Enter a supported calendar date.", [nameof(TargetDate)]);
    }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CreateFinancialGoalDto : UpdateFinancialGoalDto
{
    public string? RequestId { get; init; }

    public override IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        foreach (var error in base.Validate(validationContext))
            yield return error;
        if (!GoalInput.ValidRequestId(RequestId))
            yield return new("Enter a non-zero UUID request ID.", [nameof(RequestId)]);
    }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public class UpdateGoalContributionDto : IValidatableObject
{
    public string? Amount { get; init; }
    public string? ContributionDate { get; init; }
    public string? Note { get; init; }

    public virtual IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (!GoalInput.ValidMoney(Amount, 100000m))
            yield return new("Enter a contribution from 0.01 to 100000.00 with exactly two decimal places.", [nameof(Amount)]);
        if (!GoalInput.ValidDate(ContributionDate))
            yield return new("Enter a supported calendar date.", [nameof(ContributionDate)]);
        if (!GoalInput.ValidText(Note, 120))
            yield return new("Enter a note of at most 120 characters.", [nameof(Note)]);
    }
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class CreateGoalContributionDto : UpdateGoalContributionDto
{
    public string? RequestId { get; init; }

    public override IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        foreach (var error in base.Validate(validationContext))
            yield return error;
        if (!GoalInput.ValidRequestId(RequestId))
            yield return new("Enter a non-zero UUID request ID.", [nameof(RequestId)]);
    }
}

public sealed record FinancialGoalDto(Guid Id, string Name, string? Description, string Category,
    string TargetAmount, DateOnly? TargetDate, string Currency, string SavedAmount, string RemainingAmount,
    string ProgressPercent, string? RequiredMonthlySavings, int? DaysRemaining, string Status, DateOnly AsOfDate,
    DateTimeOffset CreatedAtUtc, DateTimeOffset? UpdatedAtUtc, string Version);

public sealed record FinancialGoalListDto(IReadOnlyList<FinancialGoalDto> Items);

public sealed record GoalContributionDto(Guid Id, Guid GoalId, string Amount, string Currency,
    DateOnly ContributionDate, string? Note, DateTimeOffset CreatedAtUtc, DateTimeOffset? UpdatedAtUtc);

public sealed record GoalContributionPageDto(IReadOnlyList<GoalContributionDto> Items, string? NextCursor,
    string GoalVersion);

public sealed record GoalContributionMutationDto(FinancialGoalDto Goal, GoalContributionDto Contribution);

public sealed record GoalDashboardSummaryDto(int ActiveCount, int OverdueCount, int CompletedCount,
    DateOnly AsOfDate, FinancialGoalDto? FeaturedGoal);

internal static partial class GoalInput
{
    [GeneratedRegex(@"\A(?:0|[1-9][0-9]{0,6})\.[0-9]{2}\z", RegexOptions.CultureInvariant)]
    private static partial Regex MoneyPattern();

    internal static decimal Money(string value) => decimal.Parse(value, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture);
    internal static DateOnly Date(string value) => DateOnly.ParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture);

    internal static bool ValidMoney(string? value, decimal maximum) =>
        value is { Length: >= 4 and <= 10 } && MoneyPattern().IsMatch(value) &&
        Money(value) is var amount && amount >= 0.01m && amount <= maximum;

    internal static bool ValidDate(string? value) =>
        DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) &&
        date.Year is >= 2000 and <= 2100;

    internal static bool ValidRequestId(string? value) =>
        value?.Length == 36 && Guid.TryParseExact(value, "D", out var id) && id != Guid.Empty;

    internal static string? Text(string? value) => value?.Trim() is { Length: > 0 } text ? text : null;

    internal static bool ValidText(string? value, int maximum, bool required = false)
    {
        if (value?.Contains('\0') == true)
            return false;
        if (Text(value) is not { } text)
            return !required;

        var remaining = text.AsSpan();
        var count = 0;
        while (!remaining.IsEmpty)
        {
            if (Rune.DecodeFromUtf16(remaining, out _, out var consumed) != System.Buffers.OperationStatus.Done ||
                ++count > maximum)
                return false;
            remaining = remaining[consumed..];
        }
        return true;
    }
}
