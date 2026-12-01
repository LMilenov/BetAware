using System.ComponentModel.DataAnnotations;
using API.Services;

namespace API.DTOs.Transactions;

public sealed class TransactionDateQuery : IValidatableObject
{
    [DisplayFormat(ConvertEmptyStringToNull = false)]
    public string? StartDate { get; set; }

    [DisplayFormat(ConvertEmptyStringToNull = false)]
    public string? EndDate { get; set; }

    internal DateOnly? Start => Parse(StartDate);
    internal DateOnly? End => Parse(EndDate);

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        var start = Start;
        var end = End;

        if (StartDate is not null && start is null)
        {
            yield return new ValidationResult("Enter a supported start date in YYYY-MM-DD format.", [nameof(StartDate)]);
        }
        if (EndDate is not null && end is null)
        {
            yield return new ValidationResult("Enter a supported end date in YYYY-MM-DD format.", [nameof(EndDate)]);
        }
        if (start > end)
        {
            yield return new ValidationResult("The end date must be on or after the start date.", [nameof(EndDate)]);
        }
    }

    private static DateOnly? Parse(string? date) =>
        TransactionCalendar.TryParseDay(date.AsSpan(), out var day) ? day : null;
}
