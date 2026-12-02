namespace API.DTOs.Transactions;

public sealed record TransactionPageDto(
    IReadOnlyList<TransactionDto> Items, int PageSize, string? PreviousCursor, string? NextCursor);
