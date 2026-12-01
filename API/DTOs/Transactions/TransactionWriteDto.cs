using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using API.Enums;

namespace API.DTOs.Transactions;

public abstract class TransactionWriteDto
{
    [Required(ErrorMessage = "Enter a transaction amount.")]
    [JsonConverter(typeof(TransactionAmountConverter))]
    public decimal? Amount { get; set; }

    [ApplicationCurrency]
    public string? Currency { get; set; } = ApplicationCurrency.Code;

    [Required(ErrorMessage = "Select a transaction type.")]
    [JsonConverter(typeof(TransactionNameConverter<TransactionType>))]
    public TransactionType? Type { get; set; }

    [Required(ErrorMessage = "Select a category.")]
    [JsonConverter(typeof(TransactionNameConverter<GamblingCategory>))]
    public GamblingCategory? Category { get; set; }

    [Required(ErrorMessage = "Select a transaction date.")]
    [JsonConverter(typeof(TransactionDateConverter))]
    public DateOnly? TransactionDate { get; set; }

    [Required(ErrorMessage = "Enter a valid IANA time zone.")]
    public string TimeZone { get; set; } = "UTC";

    [StringLength(500, ErrorMessage = "Enter a note of 500 characters or fewer.")]
    public string? Note { get; set; }

    public string? GetNormalizedNote() => string.IsNullOrWhiteSpace(Note) ? null : Note.Trim();
}
