using API.Enums;
using API.Services;

namespace API.DTOs.Transactions;

public class TransactionDto
{
    public int Id { get; set; }
    public decimal Amount { get; set; }
    public string Currency => ApplicationCurrency.Code;
    public TransactionType Type { get; set; }
    public GamblingCategory Category { get; set; }
    public DateTime TransactionDate { get; set; }
    public DateOnly? TransactionDay => TransactionCalendar.GetStoredDay(TransactionDate);
    public string? Note { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}